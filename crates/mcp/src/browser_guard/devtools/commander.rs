//! The guard's own commands from any thread ([`Commander`]), and the sink of the messages on the
//! guard's own sessions ([`SessionSink`], the browser panel's, decision record 0065).

use std::io;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Weak};
use std::time::Duration;

use serde_json::{Map, Value};

use super::seam::{self, CdpLink};
use super::{Core, PipeLink, Reply, lock};

/// Takes every message on the guard's own sessions (`routes.rs`); runs on the relay's reader
/// thread, outside every lock of the relay's, so it may send through a [`Commander`] but must
/// not wait for a reply there.
pub(crate) trait SessionSink: Send + Sync {
    /// One message (an event, or a reply to a guard id the relay did not wait for).
    fn on_message(&self, message: &Value);
}

/// Sends the guard's own commands to the browser, from any thread, for as long as the relay
/// lives; once it is gone, each send fails.
#[derive(Clone)]
pub(crate) struct Commander(pub(super) Weak<Core>);

impl Commander {
    /// Sends `method` with `params` on `session` (none: the root session), with a guard id, and
    /// returns where its reply arrives.
    pub(crate) fn command(
        &self,
        method: &str,
        params: Value,
        session: Option<&str>,
    ) -> io::Result<(i64, Receiver<Reply>)> {
        let core = self
            .0
            .upgrade()
            .ok_or_else(|| io::Error::other("the browser's relay is gone"))?;
        command_on(&core, method, params, session)
    }

    /// [`Commander::command`], its reply not awaited: it is dropped when it comes.
    pub(crate) fn send(&self, method: &str, params: Value, session: Option<&str>) -> bool {
        self.command(method, params, session).is_ok()
    }

    /// [`Commander::command`], waiting at most `wait` for the reply. Never on the relay's reader
    /// thread, which delivers the reply.
    pub(crate) fn call(
        &self,
        method: &str,
        params: Value,
        session: Option<&str>,
        wait: Duration,
    ) -> Result<Value, String> {
        let (id, inbox) = self
            .command(method, params, session)
            .map_err(|error| format!("cannot write to the browser's pipe: {error}"))?;
        receive(&self.0, method, id, &inbox, wait)
    }

    /// `session` is the guard's own from now on (`routes.rs`).
    pub(crate) fn own_session(&self, session: &str) {
        if let Some(core) = self.0.upgrade() {
            lock(&core.routes).own_session(session);
        }
    }
}

/// A command's reply from `inbox`, waiting at most `wait`.
pub(super) fn receive(
    core: &Weak<Core>,
    method: &str,
    id: i64,
    inbox: &Receiver<Reply>,
    wait: Duration,
) -> Result<Value, String> {
    match inbox.recv_timeout(wait) {
        Ok(Ok(result)) => Ok(result),
        Ok(Err(error)) => Err(format!("the browser refused {method}: {error}")),
        Err(RecvTimeoutError::Timeout) => {
            if let Some(core) = core.upgrade() {
                lock(&core.routes).forget(id);
            }
            Err(format!("the browser did not answer {method}"))
        }
        Err(RecvTimeoutError::Disconnected) => Err("the browser closed its pipe".to_owned()),
    }
}

/// Sends a guard command on `core`'s pipe and notes where its reply goes.
pub(super) fn command_on(
    core: &Arc<Core>,
    method: &str,
    params: Value,
    session: Option<&str>,
) -> io::Result<(i64, Receiver<Reply>)> {
    let (reply, inbox) = mpsc::channel();
    let id = seam::next_guard_id();
    lock(&core.routes).await_reply(id, reply);
    let mut message = Map::new();
    message.insert("id".to_owned(), Value::from(id));
    message.insert("method".to_owned(), Value::from(method));
    message.insert("params".to_owned(), params);
    if let Some(session) = session {
        message.insert("sessionId".to_owned(), Value::from(session));
    }
    let link = PipeLink(Arc::clone(core));
    if let Err(error) = link.send(&Value::Object(message)) {
        lock(&core.routes).forget(id);
        return Err(error);
    }
    Ok((id, inbox))
}

#[cfg(test)]
impl Commander {
    /// A commander with no relay behind it: every send fails, as after a browser's stop.
    pub(crate) fn detached() -> Commander {
        Commander(Weak::new())
    }
}
