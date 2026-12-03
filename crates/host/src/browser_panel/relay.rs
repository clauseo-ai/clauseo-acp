//! One launch's browser panel relay (decision record 0065): a loopback listener, its token (the
//! relay keeps only its SHA-256), and the session's guard connected to it.
//!
//! A connection's first message, within [`HELLO_WAIT`], must be `{"hello":1,"token":"<64
//! hex>"}` with the launch's token; it is answered `{"ok":1}` and becomes the session's guard,
//! replacing an earlier connection of the launch (a guard that reconnects). Anything else is
//! closed unanswered. Then each of the guard's messages (`wire.rs`) goes to the hub: its state
//! (`{"state": {...}}`) and its frames. The window's asks reach the guard through the hub, by a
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

use super::hub::PanelHub;
use super::wire::{self, Message};

/// How long a connection has for its hello.
pub(crate) const HELLO_WAIT: Duration = Duration::from_secs(2);
/// How long one write to the guard may block before the connection is closed.
const WRITE_WAIT: Duration = Duration::from_secs(3);
/// How many connections may be in their hello at once; more are closed unread.
const MAX_HANDSHAKES: usize = 8;

struct Inner {
    hub: Arc<PanelHub>,
    thread: ThreadId,
    launch: u64,
    /// The token's SHA-256, until the relay ends.
    token: Mutex<Option<[u8; 32]>>,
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
    thread: ThreadId,
    launch: u64,
    listener: TcpListener,
    hub: Arc<PanelHub>,
) -> io::Result<(PanelRelay, Secret)> {
    let addr = listener.local_addr()?;
    let token = new_relay_token();
    let inner = Arc::new(Inner {
        hub,
        thread,
        launch,
        token: Mutex::new(Some(Sha256::digest(token.expose().as_bytes()).into())),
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
        if let Some((_, stream)) = self.inner.lock_current().take() {
            drop(stream.shutdown(Shutdown::Both));
        }
        self.inner.hub.ended(self.inner.thread, self.inner.launch);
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
    if let Some((_, old)) = inner.lock_current().replace((number, current)) {
        drop(old.shutdown(Shutdown::Both));
    }
    let (to_guard, outbox) = mpsc::channel::<Vec<u8>>();
    // Never joined: it ends when the hub drops its sender or a write fails.
    drop(thread::spawn(move || {
        for bytes in outbox {
            if wire::send(&mut writer, &bytes).is_err() {
                drop(writer.shutdown(Shutdown::Both));
                return;
            }
        }
    }));
    inner.hub.connected(inner.thread, inner.launch, to_guard);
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

/// Reads and answers the hello: true when it carried the launch's token.
fn hello(inner: &Inner, stream: &mut TcpStream) -> bool {
    let ready = stream.set_read_timeout(Some(HELLO_WAIT)).is_ok()
        && stream.set_write_timeout(Some(WRITE_WAIT)).is_ok()
        && stream.set_nodelay(true).is_ok();
    if !ready {
        return false;
    }
    let Ok(Message::Json(hello)) = wire::read(stream) else {
        return false;
    };
    let token = hello
        .get("token")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let given: [u8; 32] = Sha256::digest(token.as_bytes()).into();
    let known = *inner.token.lock().unwrap_or_else(PoisonError::into_inner);
    let matches = hello.get("hello") == Some(&json!(1)) && known.is_some_and(|k| k == given);
    if !matches {
        return false;
    }
    let answered = stream.write_all(&wire::json(&json!({"ok": 1}))).is_ok();
    answered && stream.set_read_timeout(None).is_ok()
}

#[cfg(test)]
#[path = "relay_tests.rs"]
mod tests;
