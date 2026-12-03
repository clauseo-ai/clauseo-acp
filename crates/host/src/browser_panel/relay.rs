//! One launch's browser panel relay (decision record 0065): a loopback listener, its token (the
//! relay keeps only its SHA-256), and the session's guard connected to it.
//!
//! A connection's first message, a JSON one of at most [`MAX_HELLO_BYTES`] whole within
//! [`HELLO_WAIT`] (a deadline on the host's clock), must be `{"hello":1,"token":"<64 hex>"}`
//! with the launch's token. The first such connection becomes the session's guard and is
//! answered `{"ok":1,"resume":"<64 hex>"}`: a fresh secret each answer, of which the relay keeps
//! only the SHA-256. From then on a hello must carry one of the last two `resume` secrets too
//! (the one before stays good, so a guard whose answer was lost is never locked out), so a guard
//! that reconnects takes its own place back and nothing else that read the token can take it.
//! Anything else is closed unanswered. Then each of the guard's messages (`wire.rs`) goes to the
//! hub: its state (`{"state": {...}}`) and its frames. The window's asks reach the guard through the hub, by a
//! writer thread per connection that ends when the hub lets go of it.
//!
//! [`PanelRelay::end`] (the launch ending) revokes the token, closes the connection and takes the
//! launch's panel out of the hub; dropping the relay ends it too. Nothing here is logged but
//! the step: never a token, a state or a frame. Threads: one accept thread, one reader and one
//! writer per connection, at most [`MAX_HANDSHAKES`] connections in their hello at once.

use std::io::{self, Write as _};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use clauseo_connectors::{Secret, new_relay_token};
use clauseo_protocol::ThreadId;
use serde_json::{Value, json};
use sha2::{Digest as _, Sha256};

use futures::channel::oneshot;
use futures::future::{Either, select};

use super::hub::PanelHub;
use super::wire::{self, Message};
use crate::clock::Clock;

/// How long a connection has for its hello.
pub(crate) const HELLO_WAIT: Duration = Duration::from_secs(2);
/// How long one write to the guard may block before the connection is closed.
const WRITE_WAIT: Duration = Duration::from_secs(3);
/// How many connections may be in their hello at once; more are closed unread.
const MAX_HANDSHAKES: usize = 8;
/// The most bytes of a hello.
const MAX_HELLO_BYTES: usize = 1024;

struct Inner {
    hub: Arc<PanelHub>,
    thread: ThreadId,
    launch: u64,
    /// The token's SHA-256, until the relay ends.
    token: Mutex<Option<[u8; 32]>>,
    /// The last two resume secrets' SHA-256 (the newest first), once a guard has connected.
    resume: Mutex<Option<[[u8; 32]; 2]>>,
    clock: Arc<dyn Clock>,
    /// The connected guard's stream and its number.
    current: Mutex<Option<(usize, TcpStream)>>,
    connections: AtomicUsize,
    handshakes: AtomicUsize,
    ended: AtomicBool,
}

impl Inner {
    fn lock_current(&self) -> MutexGuard<'_, Option<(usize, TcpStream)>> {
        self.current.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// One launch's relay.
pub(crate) struct PanelRelay {
    addr: SocketAddr,
    inner: Arc<Inner>,
}

impl std::fmt::Debug for PanelRelay {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PanelRelay")
            .field("addr", &self.addr)
            .finish_non_exhaustive()
    }
}

/// Opens the relay for `thread`'s launch `launch` on `listener`: the relay and its token.
pub(crate) fn open(
    (thread, launch): (ThreadId, u64),
    listener: TcpListener,
    hub: Arc<PanelHub>,
    clock: Arc<dyn Clock>,
) -> io::Result<(PanelRelay, Secret)> {
    let addr = listener.local_addr()?;
    let token = new_relay_token();
    let inner = Arc::new(Inner {
        hub,
        thread,
        launch,
        token: Mutex::new(Some(Sha256::digest(token.expose().as_bytes()).into())),
        resume: Mutex::new(None),
        clock,
        current: Mutex::new(None),
        connections: AtomicUsize::new(0),
        handshakes: AtomicUsize::new(0),
        ended: AtomicBool::new(false),
    });
    {
        let inner = Arc::clone(&inner);
        // Never joined: the end wakes it and it returns.
        drop(thread::spawn(move || accept(&inner, &listener)));
    }
    Ok((PanelRelay { addr, inner }, token))
}

impl PanelRelay {
    /// The relay's port, for `CLAUSEO_PANEL=127.0.0.1:<port>`.
    pub(crate) fn port(&self) -> u16 {
        self.addr.port()
    }

    /// Revokes the token, closes the guard's connection and takes the panel out of the hub.
    pub(crate) fn end(&self) {
        if self.inner.ended.swap(true, Ordering::SeqCst) {
            return;
        }
        *self
            .inner
            .token
            .lock()
            .unwrap_or_else(PoisonError::into_inner) = None;
        // Under the connection's lock, which a hello that passed takes before it joins the hub,
        // so none joins after this.
        let mut current = self.inner.lock_current();
        if let Some((_, stream)) = current.take() {
            drop(stream.shutdown(Shutdown::Both));
        }
        self.inner.hub.ended(self.inner.thread, self.inner.launch);
        drop(current);
        // Wakes the accept loop, which then sees the end.
        drop(TcpStream::connect(self.addr));
    }
}

impl Drop for PanelRelay {
    fn drop(&mut self) {
        self.end();
    }
}

fn accept(inner: &Arc<Inner>, listener: &TcpListener) {
    for stream in listener.incoming() {
        if inner.ended.load(Ordering::SeqCst) {
            return;
        }
        let Ok(stream) = stream else { continue };
        if inner.handshakes.fetch_add(1, Ordering::SeqCst) >= MAX_HANDSHAKES {
            inner.handshakes.fetch_sub(1, Ordering::SeqCst);
            drop(stream.shutdown(Shutdown::Both));
            continue;
        }
        let inner = Arc::clone(inner);
        drop(thread::spawn(move || serve(&inner, stream)));
    }
}

/// One connection: its hello, then the guard's messages until it ends.
fn serve(inner: &Inner, mut stream: TcpStream) {
    let hello = hello(inner, &mut stream);
    inner.handshakes.fetch_sub(1, Ordering::SeqCst);
    if !hello {
        drop(stream.shutdown(Shutdown::Both));
        return;
    }
    let (Ok(mut writer), Ok(current)) = (stream.try_clone(), stream.try_clone()) else {
        return;
    };
    let number = inner.connections.fetch_add(1, Ordering::SeqCst);
    let (to_guard, outbox) = mpsc::channel::<Vec<u8>>();
    {
        let mut slot = inner.lock_current();
        if inner.ended.load(Ordering::SeqCst) {
            drop(stream.shutdown(Shutdown::Both));
            return;
        }
        if let Some((_, old)) = slot.replace((number, current)) {
            drop(old.shutdown(Shutdown::Both));
        }
        inner.hub.connected(inner.thread, inner.launch, to_guard);
    }
    // Never joined: it ends when the hub drops its sender or a write fails.
    drop(thread::spawn(move || {
        for bytes in outbox {
            if wire::send(&mut writer, &bytes).is_err() {
                drop(writer.shutdown(Shutdown::Both));
                return;
            }
        }
    }));
    loop {
        match wire::read(&mut stream) {
            Ok(Message::Json(message)) => {
                if let Some(state) = message.get("state") {
                    inner.hub.set_state(inner.thread, inner.launch, state);
                }
            }
            Ok(Message::Frame(meta, jpeg)) => {
                inner.hub.set_frame(inner.thread, inner.launch, &meta, jpeg);
            }
            Err(_) => break,
        }
    }
    let mut current = inner.lock_current();
    if current.as_ref().is_some_and(|(n, _)| *n == number) {
        *current = None;
        drop(current);
        inner.hub.disconnected(inner.thread, inner.launch);
    }
}

/// Reads and answers the hello (the module header): true when it carried the launch's token
/// and, once a guard has connected, the last resume secret. A hello not whole within
/// [`HELLO_WAIT`] on the host's clock has its connection shut.
fn hello(inner: &Inner, stream: &mut TcpStream) -> bool {
    let ready =
        stream.set_write_timeout(Some(WRITE_WAIT)).is_ok() && stream.set_nodelay(true).is_ok();
    let Ok(watched) = stream.try_clone() else {
        return false;
    };
    if !ready {
        return false;
    }
    let (done, finished) = oneshot::channel::<()>();
    let timer = inner.clock.after(HELLO_WAIT);
    let watching = thread::Builder::new()
        .name("clauseo-panel-hello".to_owned())
        .spawn(move || {
            if let Either::Left(((), _)) = futures::executor::block_on(select(timer, finished)) {
                drop(watched.shutdown(Shutdown::Both));
            }
        });
    if watching.is_err() {
        return false;
    }
    let Ok(hello) = wire::read_json(stream, MAX_HELLO_BYTES) else {
        return false;
    };
    let digest = |key: &str| -> [u8; 32] {
        let text = hello.get(key).and_then(Value::as_str).unwrap_or_default();
        Sha256::digest(text.as_bytes()).into()
    };
    let known = *inner.token.lock().unwrap_or_else(PoisonError::into_inner);
    let mut resume = inner.resume.lock().unwrap_or_else(PoisonError::into_inner);
    let token_ok = hello.get("hello") == Some(&json!(1)) && known == Some(digest("token"));
    let given_resume = digest("resume");
    let resume_ok = resume.is_none_or(|last| last.contains(&given_resume));
    if !token_ok || !resume_ok {
        return false;
    }
    let fresh = new_relay_token();
    let newest: [u8; 32] = Sha256::digest(fresh.expose().as_bytes()).into();
    // The one this hello used stays good beside the new one, in case this answer is lost.
    let kept = if resume.is_some() {
        given_resume
    } else {
        newest
    };
    *resume = Some([newest, kept]);
    drop(resume);
    let answer = wire::json(&json!({"ok": 1, "resume": fresh.expose()}));
    let answered = stream.write_all(&answer).is_ok();
    // The watch may have given up already: nothing to tell it then.
    let _gone = done.send(());
    answered
}

#[cfg(test)]
#[path = "relay_tests.rs"]
mod tests;
