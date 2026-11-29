//! One launch's view relay: a loopback listener, its token (the relay keeps only its SHA-256),
//! the accept loop and one thread per connection. A connection opens with the case-law relay's
//! hello, `{"clauseo_relay":1,"token":"<64 hex>","connector":"views"}`, and the same answers:
//! `bad_token` for anything before the token passes, then `unsupported_version`,
//! `wrong_connector`, `busy` or `closed`. Past it, each JSON-RPC line is answered by `mcp.rs`;
//! a `show_view` call reads its page (`page.rs`) on a thread of its own, waits for the launch's
//! one check at a time, and goes to the host thread through the sink, which answers it when the
//! check and the commit are done.
//!
//! [`ViewRelay::end`] revokes the token and drops the check under way; dropping the relay
//! stops the listener. Threads: one accept thread, one per connection, one per pending
//! handshake's deadline, one per `show_view` call.

use std::collections::BTreeMap;
use std::fmt;
use std::io::{self, BufReader, Write as _};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::JoinHandle;
use std::time::Duration;

use clauseo_connectors::{Secret, new_relay_token};
use clauseo_store::BlobIn;
use futures::channel::oneshot;
use futures::future::{self, AbortHandle, AbortRegistration, Either};
use serde::Deserialize;
use serde_json::{Number, Value};
use sha2::{Digest as _, Sha256};
use tracing::Dispatch;

use super::{ViewCheckReport, answer, mcp, page};
use crate::clock::Clock;
use crate::config::SessionKey;
use crate::connectors::{
    HANDSHAKE_TIMEOUT, Line, MAX_CONNECTIONS_PER_TOKEN, MAX_HELLO_BYTES, MAX_LINE_BYTES,
    MAX_PENDING_HANDSHAKES, read_line, texts,
};

/// The connector name the hello must give.
const CONNECTOR: &str = clauseo_profile::servers::VIEWS;
/// Room kept under the sidecar's line cap for the JSON-RPC around a result.
const LINE_ROOM: usize = 1024;

/// A `show_view` call for the host thread: the page, read and hashed, and where to answer.
pub(crate) struct ShowCall {
    /// The launch it came from.
    pub(crate) session: SessionKey,
    /// The view's name.
    pub(crate) name: String,
    /// Its title.
    pub(crate) title: String,
    /// The page, for the check.
    pub(crate) html: Arc<str>,
    /// The page, for the store.
    pub(crate) blob: BlobIn,
    /// Aborts the check when the launch ends.
    pub(crate) cancel: AbortRegistration,
    /// The answer.
    pub(crate) reply: oneshot::Sender<ShowAnswer>,
}

/// How the host thread answers a [`ShowCall`].
pub(crate) enum ShowAnswer {
    /// Committed and shown.
    Shown(answer::Shown),
    /// The check stopped it (`Hung` or `Refused`): nothing was committed.
    Stopped(ViewCheckReport),
    /// Not shown, for this reason.
    Refused(&'static str),
}

/// Where the relay hands its calls: the host binds it to its actor.
pub(crate) type ShowSink = Box<dyn Fn(ShowCall) + Send + Sync>;

/// Every view relay a host opened and its address, for a host test to reach a session's relay
/// (the agent's entry holds the port, which the test cannot read).
#[cfg(feature = "test-support")]
#[derive(Debug, Clone, Default)]
pub struct ViewRelayTap(Arc<Mutex<Vec<(SessionKey, SocketAddr)>>>);

#[cfg(feature = "test-support")]
impl ViewRelayTap {
    /// Every relay opened so far, in order.
    pub fn opened(&self) -> Vec<(SessionKey, SocketAddr)> {
        lock(&self.0).clone()
    }

    pub(crate) fn push(&self, session: SessionKey, addr: SocketAddr) {
        lock(&self.0).push((session, addr));
    }
}

/// One launch's relay. Dropping it stops the listener.
pub(crate) struct ViewRelay {
    shared: Arc<Shared>,
    addr: SocketAddr,
    accept: Option<JoinHandle<()>>,
}

impl fmt::Debug for ViewRelay {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ViewRelay")
            .field("session", &self.shared.key)
            .field("addr", &self.addr)
            .finish_non_exhaustive()
    }
}

struct Shared {
    key: SessionKey,
    /// The session's work folder, where every page is.
    work: PathBuf,
    clock: Arc<dyn Clock>,
    sink: ShowSink,
    gate: Mutex<Gate>,
    conns: Mutex<Conns>,
    /// Held across a call's wait for the host: one check at a time per launch.
    check: Mutex<()>,
    /// The check under way, aborted by [`ViewRelay::end`].
    cancel: Mutex<Option<AbortHandle>>,
    dispatch: Dispatch,
}

/// The token's digest and whether the relay still takes calls, under one lock.
struct Gate {
    /// `None` once the token is revoked.
    digest: Option<[u8; 32]>,
    stopped: bool,
}

#[derive(Default)]
struct Conns {
    pending: usize,
    open: usize,
    next: u64,
    /// Each connection's socket, so `end` can shut it down, and whether it is past its hello.
    live: BTreeMap<u64, (TcpStream, bool)>,
}

/// Starts `key`'s relay on `listener` (bound on loopback; any other address is
/// `InvalidInput`), for pages under `work`, and mints its token, which goes to the token file
/// and nowhere else.
pub(crate) fn open(
    key: SessionKey,
    listener: TcpListener,
    work: PathBuf,
    clock: Arc<dyn Clock>,
    sink: ShowSink,
) -> io::Result<(ViewRelay, Secret)> {
    let addr = listener.local_addr()?;
    if !addr.ip().is_loopback() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "the view relay listens on loopback only",
        ));
    }
    let token = new_relay_token();
    let shared = Arc::new(Shared {
        key,
        work,
        clock,
        sink,
        gate: Mutex::new(Gate {
            digest: Some(digest(token.expose().as_bytes())),
            stopped: false,
        }),
        conns: Mutex::new(Conns::default()),
        check: Mutex::new(()),
        cancel: Mutex::new(None),
        dispatch: tracing::dispatcher::get_default(Dispatch::clone),
    });
    let accepting = Arc::clone(&shared);
    let accept = std::thread::Builder::new()
        .name("clauseo-view-relay".to_owned())
        .spawn(move || {
            let dispatch = accepting.dispatch.clone();
            tracing::dispatcher::with_default(&dispatch, || accept_loop(&accepting, &listener));
        })?;
    let relay = ViewRelay {
        shared,
        addr,
        accept: Some(accept),
    };
    Ok((relay, token))
}

impl ViewRelay {
    /// The listener's port, for `CLAUSEO_RELAY=127.0.0.1:<port>`.
    pub(crate) fn port(&self) -> u16 {
        self.addr.port()
    }

    /// The listener's address.
    #[cfg(feature = "test-support")]
    pub(crate) fn addr(&self) -> SocketAddr {
        self.addr
    }

    /// The session is ending: the token is revoked before this returns, the check under way is
    /// dropped, and every connection is shut down.
    pub(crate) fn end(&self) {
        self.shared.close(false);
    }
}

impl Drop for ViewRelay {
    fn drop(&mut self) {
        self.shared.close(true);
        // Wakes the accept loop, which sees `stopped` and drops the listener.
        let woke = TcpStream::connect_timeout(&self.addr, Duration::from_secs(1));
        if let (Ok(_wake), Some(accept)) = (woke, self.accept.take())
            && accept.join().is_err()
        {
            tracing::warn!("view relay: the accept thread panicked");
        }
    }
}

impl Shared {
    fn close(&self, stop: bool) {
        {
            let mut gate = lock(&self.gate);
            gate.digest = None;
            gate.stopped |= stop;
        }
        if let Some(check) = lock(&self.cancel).take() {
            check.abort();
        }
        for (stream, _) in lock(&self.conns).live.values() {
            hang_up(stream);
        }
    }

    fn stopped(&self) -> bool {
        lock(&self.gate).stopped
    }

    fn is_open(&self) -> bool {
        lock(&self.gate).digest.is_some()
    }

    /// Registers a new connection waiting on its hello; `None` past
    /// [`MAX_PENDING_HANDSHAKES`].
    fn admit(&self, stream: &TcpStream) -> Option<u64> {
        let mut conns = lock(&self.conns);
        if conns.pending >= MAX_PENDING_HANDSHAKES {
            return None;
        }
        let clone = stream.try_clone().ok()?;
        let id = conns.next;
        conns.next = conns.next.wrapping_add(1);
        conns.pending = conns.pending.saturating_add(1);
        conns.live.insert(id, (clone, false));
        Some(id)
    }

    /// Moves connection `id` past its hello, or the code it is refused with.
    fn promote(&self, id: u64) -> Result<(), &'static str> {
        let mut conns = lock(&self.conns);
        if conns.open >= MAX_CONNECTIONS_PER_TOKEN {
            return Err(texts::BUSY);
        }
        let Some((_, past)) = conns.live.get_mut(&id) else {
            return Err(texts::CLOSED);
        };
        *past = true;
        conns.pending = conns.pending.saturating_sub(1);
        conns.open = conns.open.saturating_add(1);
        Ok(())
    }

    fn forget(&self, id: u64) {
        let mut conns = lock(&self.conns);
        if let Some((_, past)) = conns.live.remove(&id) {
            if past {
                conns.open = conns.open.saturating_sub(1);
            } else {
                conns.pending = conns.pending.saturating_sub(1);
            }
        }
    }
}

fn accept_loop(shared: &Arc<Shared>, listener: &TcpListener) {
    loop {
        let accepted = listener.accept();
        if shared.stopped() {
            break;
        }
        let Ok((stream, _)) = accepted else {
            // A failed accept (out of descriptors) waits a moment on the host's clock.
            futures::executor::block_on(shared.clock.after(Duration::from_millis(50)));
            continue;
        };
        let Some(id) = shared.admit(&stream) else {
            continue;
        };
        let serving = Arc::clone(shared);
        let started = std::thread::Builder::new()
            .name("clauseo-view-conn".to_owned())
            .spawn(move || {
                let dispatch = serving.dispatch.clone();
                tracing::dispatcher::with_default(&dispatch, || {
                    serve(&serving, id, stream);
                    serving.forget(id);
                });
            });
        if started.is_err() {
            shared.forget(id);
            tracing::warn!(session = %shared.key.id(), "view relay: no thread for a connection");
        }
    }
}

/// One connection: its hello, then its lines until it closes.
fn serve(shared: &Arc<Shared>, id: u64, stream: TcpStream) {
    let Ok(read_half) = stream.try_clone() else {
        return;
    };
    let writer = Arc::new(Mutex::new(stream));
    let mut reader = BufReader::new(read_half);
    let (done, watching) = oneshot::channel::<()>();
    if let Ok(socket) = lock(&writer).try_clone() {
        watch_hello(shared, socket, watching);
    }
    let hello = read_line(&mut reader, MAX_HELLO_BYTES);
    drop(done);
    let Line::Text(hello) = hello else {
        return;
    };
    match check_hello(shared, &hello).and_then(|()| shared.promote(id)) {
        Ok(()) => write_line(&writer, &texts::hello_ok()),
        Err(code) => {
            write_line(&writer, &texts::hello_refused(code));
            tracing::warn!(session = %shared.key.id(), code, "view relay: connection refused");
            return;
        }
    }
    loop {
        match read_line(&mut reader, MAX_LINE_BYTES) {
            Line::End => return,
            Line::TooLong => {
                let text = "Line too long for Clauseo's views server.";
                write_line(&writer, &texts::rpc_error(&Value::Null, -32600, text));
                return;
            }
            Line::Text(line) => match mcp::read(&line) {
                mcp::Line::Quiet => {}
                mcp::Line::Answer(answer) => write_line(&writer, &answer),
                mcp::Line::Show { id, path, title } => {
                    let (shared, writer) = (Arc::clone(shared), Arc::clone(&writer));
                    let spawned = std::thread::Builder::new()
                        .name("clauseo-view-show".to_owned())
                        .spawn(move || {
                            let result = show(&shared, &path, title);
                            write_line(&writer, &mcp::result(&id, &result));
                        });
                    if spawned.is_err() {
                        tracing::warn!("view relay: no thread for a show_view call");
                    }
                }
            },
        }
    }
}

/// Hangs `socket` up when its hello has not come within [`HANDSHAKE_TIMEOUT`] on the host's
/// clock; `done` dropping first ends the watch.
fn watch_hello(shared: &Shared, socket: TcpStream, done: oneshot::Receiver<()>) {
    let timer = shared.clock.after(HANDSHAKE_TIMEOUT);
    let watched = std::thread::Builder::new()
        .name("clauseo-view-deadline".to_owned())
        .spawn(move || {
            if let Either::Left(((), _)) = futures::executor::block_on(future::select(timer, done))
            {
                hang_up(&socket);
            }
        });
    if watched.is_err() {
        tracing::warn!("view relay: no deadline thread for a hello");
    }
}

/// A hello: exactly these keys, each once. The token borrows from the line.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Hello<'a> {
    #[serde(rename = "clauseo_relay")]
    version: Number,
    token: &'a str,
    connector: &'a str,
}

/// Checks a hello: any fault before the token passes is `bad_token`, then the version, then
/// the connector's name.
fn check_hello(shared: &Shared, line: &[u8]) -> Result<(), &'static str> {
    let hello = serde_json::from_slice::<Hello<'_>>(line).map_err(|_bad| texts::BAD_TOKEN)?;
    let is_token = hello.token.len() == 64
        && hello
            .token
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte));
    if !is_token {
        return Err(texts::BAD_TOKEN);
    }
    let presented = digest(hello.token.as_bytes());
    let matches = lock(&shared.gate)
        .digest
        .as_ref()
        .is_some_and(|ours| same_digest(ours, &presented));
    if !matches {
        return Err(texts::BAD_TOKEN);
    }
    if hello.version.as_u64() != Some(1) {
        return Err(texts::UNSUPPORTED_VERSION);
    }
    if hello.connector != CONNECTOR {
        return Err(texts::WRONG_CONNECTOR);
    }
    Ok(())
}

/// A `show_view` call: its page read, then the host's answer, as the call's MCP result.
fn show(shared: &Shared, path: &str, title: String) -> Value {
    let page = match page::read(&shared.work, path) {
        Ok(page) => page,
        Err(why) => return answer::refused(why),
    };
    let html: Arc<str> = Arc::from(page.html.as_str());
    let blob = BlobIn::new(page.html.into_bytes());
    // One check at a time: a second call waits here for the first's answer.
    let _turn = lock(&shared.check);
    if !shared.is_open() {
        return answer::refused(answer::ENDED);
    }
    let (handle, cancel) = AbortHandle::new_pair();
    *lock(&shared.cancel) = Some(handle);
    let (reply, answered) = oneshot::channel();
    (shared.sink)(ShowCall {
        session: shared.key,
        name: page.name,
        title,
        html,
        blob,
        cancel,
        reply,
    });
    let answered = futures::executor::block_on(answered);
    lock(&shared.cancel).take();
    match answered {
        Ok(ShowAnswer::Shown(shown)) => {
            answer::shown(&shown, MAX_LINE_BYTES.saturating_sub(LINE_ROOM))
        }
        Ok(ShowAnswer::Stopped(report)) => answer::stopped(&report),
        Ok(ShowAnswer::Refused(why)) => answer::refused(why),
        Err(oneshot::Canceled) => answer::refused(answer::ENDED),
    }
}

/// Writes `line` and a newline, whole; a connection that is gone is left to its reader.
fn write_line(writer: &Mutex<TcpStream>, line: &[u8]) {
    let mut stream = lock(writer);
    if stream
        .write_all(line)
        .and_then(|()| stream.write_all(b"\n"))
        .is_err()
    {
        // The peer went; its reader ends at the next read.
    }
}

fn hang_up(stream: &TcpStream) {
    if stream.shutdown(Shutdown::Both).is_err() {
        // Already gone.
    }
}

fn digest(bytes: &[u8]) -> [u8; 32] {
    Sha256::digest(bytes).into()
}

/// Compares two digests in constant time.
fn same_digest(left: &[u8; 32], right: &[u8; 32]) -> bool {
    let diff = left
        .iter()
        .zip(right)
        .fold(0u8, |diff, (a, b)| diff | (a ^ b));
    std::hint::black_box(diff) == 0
}

/// A poisoned lock is still usable: each guarded value is whole between statements.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests;
