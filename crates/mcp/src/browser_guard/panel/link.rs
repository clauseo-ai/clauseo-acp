//! The guard's connection to the host's panel relay (decision record 0065): loopback TCP to
//! the address in `CLAUSEO_PANEL`, opened with the token the host wrote in the file
//! `CLAUSEO_PANEL_TOKEN_FILE` names (read once at the guard's start and deleted, `env.rs`).
//!
//! The first message is `{"hello":1,"token":"<64 hex>"}`, answered `{"ok":1}` within
//! [`HELLO_WAIT`]; anything else ends the connection. Then each side sends `wire.rs` messages:
//! the guard its state and frames, the host the panel's asks. A reader thread hands each of the
//! host's to the panel's worker and tells it when the connection ends. A write that waits past
//! [`WRITE_WAIT`] ends the connection too, so a host that stops reading never stalls the guard.

use std::fmt;
use std::io;
use std::net::{SocketAddr, TcpStream};
use std::sync::mpsc::Sender;
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use serde_json::{Value, json};

use super::Job;
use super::wire::{self, Message};

/// How long the connect and the host's answer to the hello may take.
pub(crate) const HELLO_WAIT: Duration = Duration::from_secs(2);
/// How long one write may block.
const WRITE_WAIT: Duration = Duration::from_secs(3);

/// Where the host's panel relay is, and its token. The token is never printed.
#[derive(Clone, PartialEq, Eq)]
pub(crate) struct Config {
    pub(crate) addr: SocketAddr,
    pub(crate) token: String,
}

impl fmt::Debug for Config {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Config")
            .field("addr", &self.addr)
            .finish_non_exhaustive()
    }
}

/// One open connection.
pub(crate) struct Link {
    stream: Mutex<TcpStream>,
}

impl Link {
    /// Connects, says hello and starts the reader, which hands the host's messages to `jobs`.
    pub(crate) fn connect(config: &Config, jobs: Sender<Job>) -> io::Result<Link> {
        let mut stream = TcpStream::connect_timeout(&config.addr, HELLO_WAIT)?;
        stream.set_nodelay(true)?;
        stream.set_write_timeout(Some(WRITE_WAIT))?;
        stream.set_read_timeout(Some(HELLO_WAIT))?;
        let hello = json!({"hello": 1, "token": config.token});
        wire::send(&mut stream, &wire::json(&hello))?;
        match wire::read(&mut stream)? {
            Message::Json(answer) if answer.get("ok") == Some(&json!(1)) => {}
            _ => return Err(io::Error::other("the host refused the panel's hello")),
        }
        stream.set_read_timeout(None)?;
        let mut reader = stream.try_clone()?;
        // Never joined: it ends with the connection, telling the worker.
        drop(thread::spawn(move || {
            loop {
                match wire::read(&mut reader) {
                    Ok(Message::Json(value)) => {
                        if jobs.send(Job::Host(value)).is_err() {
                            return;
                        }
                    }
                    Ok(Message::Frame(..)) => {}
                    Err(_) => {
                        drop(jobs.send(Job::HostGone));
                        return;
                    }
                }
            }
        }));
        Ok(Link {
            stream: Mutex::new(stream),
        })
    }

    /// Sends a JSON message; false when the connection failed (it is then shut).
    pub(crate) fn send_json(&self, value: &Value) -> bool {
        self.send(&wire::json(value))
    }

    /// Sends a frame; false when the connection failed.
    pub(crate) fn send_frame(&self, meta: &Value, jpeg: &[u8]) -> bool {
        self.send(&wire::frame(meta, jpeg))
    }

    fn send(&self, bytes: &[u8]) -> bool {
        let mut stream = self.stream.lock().unwrap_or_else(PoisonError::into_inner);
        let sent = wire::send(&mut *stream, bytes).is_ok();
        if !sent {
            drop(stream.shutdown(std::net::Shutdown::Both));
        }
        sent
    }
}

impl Drop for Link {
    fn drop(&mut self) {
        let stream = self.stream.lock().unwrap_or_else(PoisonError::into_inner);
        drop(stream.shutdown(std::net::Shutdown::Both));
    }
}
