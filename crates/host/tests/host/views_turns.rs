//! A view belongs to its turn: with a check the test holds open, a `show_view` call made while
//! no turn runs is refused, a turn that ends while its view is checked commits nothing and the
//! call says so, and a launch that ends while a check runs answers that the session ended.

use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use clauseo_host::views::{Outcome, ViewCheckReport, ViewCheckRequest, ViewChecker, ViewRelayTap};
use clauseo_protocol::{AgentChoiceId, CommandOutcome, HostCommand, StreamId, ThreadId, TurnId};
use futures::channel::oneshot;
use futures::future::BoxFuture;
use serde_json::{Value, json};

use crate::observe::Events;
use crate::profile_rig::{CLAUDE, Wired, agents, settings};
use crate::support::{Dir, Running, Scenario};
use crate::views::{CHRONOLOGY, Client, blocks, relay_of, shown_views, views_hook, wire};
use crate::write;

/// The relay's refusal when no turn runs (`views::answer::NO_TURN`).
const NO_TURN: &str = "The view was not shown: show_view works only while you answer the lawyer.";
/// The relay's refusal when the launch ended (`views::answer::ENDED`).
const ENDED: &str = "The view was not shown: this conversation's session has ended.";

/// A checker whose every check waits until the test lets it go, and says when it starts.
struct HeldChecker {
    started: Mutex<mpsc::Sender<()>>,
    releases: Mutex<VecDeque<oneshot::Receiver<()>>>,
}

impl ViewChecker for HeldChecker {
    fn check(&self, _request: ViewCheckRequest) -> BoxFuture<'static, ViewCheckReport> {
        self.started.lock().unwrap().send(()).unwrap();
        let release = self.releases.lock().unwrap().pop_front();
        Box::pin(async move {
            if let Some(release) = release {
                let _gone = release.await;
            }
            ViewCheckReport {
                outcome: Outcome::Passed,
                lines: Vec::new(),
                widths: Vec::new(),
            }
        })
    }
}

/// A host whose Claude thread runs `claude-interactive-view` with a held checker: the host, the
/// thread, its turn, its events (at the held permission), the relay's address and token, the
/// work folder with the page in it, when each check starts, and the release of the first one.
struct Rig {
    _dir: Dir,
    host: Running,
    thread: ThreadId,
    turn: TurnId,
    events: Events,
    client: (std::net::SocketAddr, String),
    started: mpsc::Receiver<()>,
    release: Option<oneshot::Sender<()>>,
    _work: PathBuf,
}

fn rig(name: &str) -> Rig {
    let dir = Dir::new(name, &[]);
    let scenario = Scenario::Bundled("claude-interactive-view");
    settings(&dir, agents(&[(CLAUDE, &scenario, json!({}))]), json!({}));
    let tap = ViewRelayTap::default();
    let (started_tx, started) = mpsc::channel();
    let (release, held) = oneshot::channel();
    let checker: Arc<dyn ViewChecker> = Arc::new(HeldChecker {
        started: Mutex::new(started_tx),
        releases: Mutex::new(VecDeque::from([held])),
    });
    let launcher = Wired::new(&dir);
    let host = dir.start_launching(0, Arc::<Wired>::clone(&launcher), |config| {
        wire(config, views_hook(), &tap).with_view_checker(checker)
    });
    let matter = host.create_matter("m", &dir.folder("m", &[]));
    let thread = host.create_thread(matter, CLAUDE);
    let mut events = host.events(StreamId::Thread(thread));
    let (turn, _) = host.prompt(thread, "Lay out the lease's dates.");
    events.until("the held permission", |e| {
        e.permission_requests().len() == 1
    });
    let seen = launcher.seen();
    let work = seen[0].work.clone().unwrap();
    write::create_dir_all(&work.join("views"));
    write::write(&work.join("views/chronology.html"), CHRONOLOGY.as_bytes());
    let client = relay_of(&tap, seen[0].run.as_ref().unwrap());
    Rig {
        _dir: dir,
        host,
        thread,
        turn,
        events,
        client,
        started,
        release: Some(release),
        _work: work,
    }
}

impl Rig {
    /// A `show_view` call on a thread of its own, once its check has started.
    fn show_while_checked(&self) -> std::thread::JoinHandle<Value> {
        let (addr, token) = self.client.clone();
        let call =
            std::thread::spawn(move || Client::connect(addr, &token).show("views/chronology.html"));
        self.started
            .recv_timeout(Duration::from_secs(30))
            .expect("the check started");
        call
    }

    /// Answers the held permission: the turn ends.
    fn end_turn(&mut self) {
        let request = self.events.permission_requests()[0];
        let answer = HostCommand::AnswerPermission {
            thread: self.thread,
            request,
            option_id: AgentChoiceId::new("allow-once").unwrap(),
        };
        assert_eq!(self.host.ok(answer), CommandOutcome::Done);
        self.events.until_turn_ended(self.turn);
    }
}

fn refusal(result: &Value) -> String {
    assert_eq!(result["isError"], json!(true), "{result}");
    blocks(result).remove(0)
}

#[test]
fn a_call_while_no_turn_runs_is_refused() {
    let mut rig = rig("views_no_turn");
    rig.end_turn();
    let (addr, token) = rig.client.clone();
    let result = Client::connect(addr, &token).show("views/chronology.html");
    assert_eq!(refusal(&result), NO_TURN);
    rig.host.settle();
    rig.events.drain_ready();
    assert_eq!(shown_views(&rig.events), []);
    rig.host.shutdown();
}

#[test]
fn a_turn_that_ends_while_its_view_is_checked_commits_nothing() {
    let mut rig = rig("views_turn_ends");
    let call = rig.show_while_checked();
    rig.end_turn();
    rig.release.take().unwrap().send(()).unwrap();
    assert_eq!(refusal(&call.join().unwrap()), NO_TURN);
    rig.host.settle();
    rig.events.drain_ready();
    assert_eq!(shown_views(&rig.events), [], "{}", rig.events.dump());
    rig.host.shutdown();
}

#[test]
fn a_launch_that_ends_while_a_check_runs_answers_that_it_ended() {
    let rig = rig("views_launch_ends");
    let call = rig.show_while_checked();
    let Rig { host, release, .. } = rig;
    host.shutdown();
    assert_eq!(refusal(&call.join().unwrap()), ENDED);
    drop(release);
}
