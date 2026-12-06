//! The paper reads running at once, counted per matter folder: at most [`READS_MAX`] in one
//! folder, each counted until its own thread has finished (not until its answer stopped being
//! waited for), so a share that stalls ties up at most these threads, and only its own matter's
//! previews wait on it; a local matter's go on. A request past them waits its turn in that
//! folder, in order, within its bound, and a place given back goes straight to the first still
//! waiting: a PDF's viewer asks for several ranges at once, and none of them fails for asking
//! while the others are read. At most [`WAITING_MAX`] wait in one folder; one past them is
//! [`Refusal::Busy`] at once (try that range again), one whose bound runs out first
//! [`Refusal::Late`].

use std::collections::{BTreeMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use futures::channel::oneshot;
use futures::future::Either;

/// The most paper reads at once in one matter folder.
pub(crate) const READS_MAX: usize = 4;

/// The most requests waiting for a place in one folder: past them a request is busy at once.
pub(crate) const WAITING_MAX: usize = 64;

/// Why a request got no place.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Refusal {
    /// The folder's queue is full: the request may come again shortly.
    Busy,
    /// Its deadline passed while it waited: the folder did not answer in time.
    Late,
}

/// Each folder's places and who waits for one: the app's ([`READS`]), or a test's own.
pub(crate) struct Reads(Mutex<BTreeMap<PathBuf, Places>>);

#[derive(Default)]
struct Places {
    taken: usize,
    waiting: VecDeque<oneshot::Sender<()>>,
}

/// The app's paper reads.
pub(crate) static READS: Reads = Reads::new();

impl Reads {
    pub(crate) const fn new() -> Self {
        Self(Mutex::new(BTreeMap::new()))
    }

    fn folders(&self) -> std::sync::MutexGuard<'_, BTreeMap<PathBuf, Places>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// A free place in `folder` now, or none.
    #[cfg(test)]
    pub(crate) fn take(&'static self, folder: &Path) -> Option<Reading> {
        let mut folders = self.folders();
        let places = folders.entry(folder.to_owned()).or_default();
        (places.taken < READS_MAX).then(|| {
            places.taken += 1;
            Reading(self, folder.to_owned())
        })
    }

    /// A place in `folder`, waited for in turn for at most `wait`; busy when too many wait there
    /// already, late when the wait runs out first.
    pub(crate) async fn place(
        &'static self,
        folder: &Path,
        wait: Duration,
    ) -> Result<Reading, Refusal> {
        let turn = {
            let mut folders = self.folders();
            let places = folders.entry(folder.to_owned()).or_default();
            if places.taken < READS_MAX {
                places.taken += 1;
                return Ok(Reading(self, folder.to_owned()));
            }
            if places.waiting.len() >= WAITING_MAX {
                return Err(Refusal::Busy);
            }
            let (give, turn) = oneshot::channel();
            places.waiting.push_back(give);
            Turn(Some(turn), self, folder.to_owned())
        };
        turn.wait(wait).await.ok_or(Refusal::Late)
    }

    /// A place in `folder` given back: to the first still waiting there, or free; a folder with
    /// nothing taken and no one waiting is forgotten.
    fn give_back(&self, folder: &Path) {
        let mut folders = self.folders();
        let Some(places) = folders.get_mut(folder) else {
            return;
        };
        while let Some(next) = places.waiting.pop_front() {
            if next.send(()).is_ok() {
                return;
            }
        }
        places.taken = places.taken.saturating_sub(1);
        if places.taken == 0 && places.waiting.is_empty() {
            folders.remove(folder);
        }
    }

    /// How many places are taken in `folder`, for the tests.
    #[cfg(test)]
    pub(crate) fn taken(&self, folder: &Path) -> usize {
        self.folders().get(folder).map_or(0, |places| places.taken)
    }
}

/// One read's place in its folder, given back when the read's own thread drops it.
pub(crate) struct Reading(&'static Reads, PathBuf);

impl Drop for Reading {
    fn drop(&mut self) {
        self.0.give_back(&self.1);
    }
}

/// A request's turn in its folder's queue. A place handed to a turn no one waits on any more
/// (its wait ran out, or its request was dropped) is given back, never lost.
struct Turn(Option<oneshot::Receiver<()>>, &'static Reads, PathBuf);

impl Turn {
    async fn wait(mut self, wait: Duration) -> Option<Reading> {
        let turn = self.0.as_mut()?;
        let given = match futures::future::select(turn, async_io::Timer::after(wait)).await {
            Either::Left((given, _)) => given.is_ok(),
            // the wait ran out: closed first, so a place handed over as it did is still this
            // turn's and none can come after
            Either::Right((_, turn)) => {
                turn.close();
                matches!(turn.try_recv(), Ok(Some(())))
            }
        };
        self.0 = None;
        given.then(|| Reading(self.1, self.2.clone()))
    }
}

impl Drop for Turn {
    fn drop(&mut self) {
        if let Some(mut turn) = self.0.take() {
            turn.close();
            if let Ok(Some(())) = turn.try_recv() {
                self.1.give_back(&self.2);
            }
        }
    }
}
