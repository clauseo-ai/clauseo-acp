//! The paper reads running at once, at most [`READS_MAX`], each counted until its own thread has
//! finished (not until its answer stopped being waited for), so a share that stalls ties up at
//! most these threads. A request past them waits its turn, in order, for at most its bound, and
//! a place given back goes straight to the first still waiting: a PDF's viewer asks for several
//! ranges at once, and none of them fails for asking while the others are read. At most
//! [`WAITING_MAX`] wait; one past them, or one whose bound passes first, is answered 503.

use std::collections::VecDeque;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use futures::channel::oneshot;
use futures::future::Either;

/// The most paper reads at once.
pub(crate) const READS_MAX: usize = 4;

/// The most requests waiting for a place: past them a request is answered 503 at once.
pub(crate) const WAITING_MAX: usize = 64;

/// The places and who waits for one: the app's ([`READS`]), or a test's own.
pub(crate) struct Reads(Mutex<Places>);

struct Places {
    taken: usize,
    waiting: VecDeque<oneshot::Sender<()>>,
}

/// The app's paper reads.
pub(crate) static READS: Reads = Reads::new();

impl Reads {
    pub(crate) const fn new() -> Self {
        Self(Mutex::new(Places {
            taken: 0,
            waiting: VecDeque::new(),
        }))
    }

    fn places(&self) -> std::sync::MutexGuard<'_, Places> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// A free place now, or none.
    #[cfg(test)]
    pub(crate) fn take(&'static self) -> Option<Reading> {
        let mut places = self.places();
        (places.taken < READS_MAX).then(|| {
            places.taken += 1;
            Reading(self)
        })
    }

    /// A place, waited for in turn for at most `wait`; none when too many wait already or the
    /// bound passes first.
    pub(crate) async fn place(&'static self, wait: Duration) -> Option<Reading> {
        let turn = {
            let mut places = self.places();
            if places.taken < READS_MAX {
                places.taken += 1;
                return Some(Reading(self));
            }
            if places.waiting.len() >= WAITING_MAX {
                return None;
            }
            let (give, turn) = oneshot::channel();
            places.waiting.push_back(give);
            Turn(Some(turn), self)
        };
        turn.wait(wait).await
    }

    /// A place given back: to the first still waiting, or free.
    fn give_back(&self) {
        let mut places = self.places();
        while let Some(next) = places.waiting.pop_front() {
            if next.send(()).is_ok() {
                return;
            }
        }
        places.taken = places.taken.saturating_sub(1);
    }
}

/// One read's place, given back when the read's own thread drops it.
pub(crate) struct Reading(&'static Reads);

impl Drop for Reading {
    fn drop(&mut self) {
        self.0.give_back();
    }
}

/// A request's turn in the queue. A place handed to a turn no one waits on any more (its bound
/// passed, or its request was dropped) is given back, never lost.
struct Turn(Option<oneshot::Receiver<()>>, &'static Reads);

impl Turn {
    async fn wait(mut self, wait: Duration) -> Option<Reading> {
        let turn = self.0.as_mut()?;
        let given = match futures::future::select(turn, async_io::Timer::after(wait)).await {
            Either::Left((given, _)) => given.is_ok(),
            // the bound passed: closed first, so a place handed over as it did is still this
            // turn's and none can come after
            Either::Right((_, turn)) => {
                turn.close();
                matches!(turn.try_recv(), Ok(Some(())))
            }
        };
        self.0 = None;
        given.then_some(Reading(self.1))
    }
}

impl Drop for Turn {
    fn drop(&mut self) {
        if let Some(mut turn) = self.0.take() {
            turn.close();
            if let Ok(Some(())) = turn.try_recv() {
                self.1.give_back();
            }
        }
    }
}
