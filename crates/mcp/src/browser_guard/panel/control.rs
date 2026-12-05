//! Who holds the browser: the agent, or the lawyer in the panel (decision record 0065).
//!
//! The lawyer takes it with the panel's Take over, or the agent hands it over with
//! `agent_browser_ask_lawyer` (its reason shown in the panel). It comes back to the agent when
//! the lawyer presses Hand back, or when the browser stops. Each return moves the epoch on, so a
//! waiting `ask` call knows its wait is over and how it ended; a call made after the return
//! waits for the next one.

use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use super::super::now;

/// Who holds the browser.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Holder {
    Agent,
    Lawyer,
}

/// How a wait for the lawyer ended.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) enum Waited {
    /// The lawyer handed the browser back; the watched page's title and address then.
    HandedBack(String),
    /// The browser stopped (closed, idle, crashed) while the lawyer held it.
    Stopped,
    /// The wait's time ran out with the lawyer still holding it.
    Still,
}

#[derive(Debug)]
struct State {
    holder: Holder,
    /// The agent's reason, while it is the lawyer's because the agent asked.
    asked: Option<String>,
    /// Moved on by every return to the agent.
    epoch: u64,
    /// How the last return happened.
    last: Waited,
}

/// The shared holder state, with a condition variable for the waits.
#[derive(Debug)]
pub(crate) struct Control {
    state: Mutex<State>,
    changed: Condvar,
}

impl Default for Control {
    fn default() -> Self {
        Control {
            state: Mutex::new(State {
                holder: Holder::Agent,
                asked: None,
                epoch: 0,
                last: Waited::Still,
            }),
            changed: Condvar::new(),
        }
    }
}

impl Control {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Who holds it, and the agent's reason when it asked.
    pub(crate) fn now(&self) -> (Holder, Option<String>) {
        let state = self.lock();
        (state.holder, state.asked.clone())
    }

    /// Whether the lawyer holds it.
    pub(crate) fn lawyer_holds(&self) -> bool {
        self.lock().holder == Holder::Lawyer
    }

    /// The lawyer takes it from the panel; false when they hold it already.
    pub(crate) fn take(&self) -> bool {
        let mut state = self.lock();
        let changed = state.holder == Holder::Agent;
        state.holder = Holder::Lawyer;
        changed
    }

    /// The agent hands it to the lawyer for `reason` (or the lawyer holds it already, and the
    /// reason is the agent's now): the epoch the wait is for.
    pub(crate) fn ask(&self, reason: &str) -> u64 {
        let mut state = self.lock();
        state.holder = Holder::Lawyer;
        state.asked = Some(reason.to_owned());
        state.epoch
    }

    /// The lawyer handed it back, `page` showing: false when the agent held it already.
    pub(crate) fn give(&self, page: String) -> bool {
        self.back(Waited::HandedBack(page))
    }

    /// The browser stopped: it is the agent's again.
    pub(crate) fn stopped(&self) -> bool {
        self.back(Waited::Stopped)
    }

    fn back(&self, how: Waited) -> bool {
        let mut state = self.lock();
        if state.holder == Holder::Agent {
            return false;
        }
        state.holder = Holder::Agent;
        state.asked = None;
        state.epoch += 1;
        state.last = how;
        drop(state);
        self.changed.notify_all();
        true
    }

    /// Waits at most `wait` for the return after `epoch`.
    pub(crate) fn wait(&self, epoch: u64, wait: Duration) -> Waited {
        let deadline = now() + wait;
        let mut state = self.lock();
        loop {
            if state.epoch != epoch {
                return state.last.clone();
            }
            let left = deadline.saturating_duration_since(now());
            if left.is_zero() {
                return Waited::Still;
            }
            state = self
                .changed
                .wait_timeout(state, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::time::Duration;

    use super::{Control, Holder, Waited};

    #[test]
    fn an_ask_waits_for_the_hand_back_and_a_late_ask_waits_for_the_next() {
        let control = Arc::new(Control::default());
        let epoch = control.ask("Sign in, please");
        assert_eq!(
            control.now(),
            (Holder::Lawyer, Some("Sign in, please".to_owned()))
        );
        let waiter = {
            let control = Arc::clone(&control);
            std::thread::spawn(move || control.wait(epoch, Duration::from_secs(30)))
        };
        assert!(control.give("Home - https://example.test/".to_owned()));
        assert_eq!(
            waiter.join().unwrap(),
            Waited::HandedBack("Home - https://example.test/".to_owned())
        );
        assert_eq!(control.now(), (Holder::Agent, None));
        assert!(!control.give(String::new()), "the agent holds it already");
        // A second ask waits for its own hand back, not the one before.
        let next = control.ask("The code, please");
        assert_eq!(control.wait(next, Duration::ZERO), Waited::Still);
        assert!(control.stopped());
        assert_eq!(control.wait(next, Duration::ZERO), Waited::Stopped);
    }

    #[test]
    fn the_lawyer_takes_it_without_an_ask() {
        let control = Control::default();
        assert!(!control.lawyer_holds());
        assert!(control.take());
        assert!(!control.take());
        assert_eq!(control.now(), (Holder::Lawyer, None));
        assert!(control.lawyer_holds());
    }
}
