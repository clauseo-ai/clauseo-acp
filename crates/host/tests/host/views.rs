//! Interactive views at the session: a Claude turn (`fake_agent`'s `claude-interactive-view`)
//! whose `show_view` calls the test makes over the session's view relay as Claude's MCP client
//! would, with a fake `ViewChecker`: a dated chronology shown as version 1 and its page read
//! back as a blob, the same path again as version 2, a hung check that commits nothing, each
//! page refusal, and a wrong token. And the launch: the `views` entry, Claude's rule and the
//! `{views}` part with `tools.views` on, and with it off a launch byte-identical to one whose
//! profile has no views at all.

use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{MAIN_SEPARATOR, Path, PathBuf};
use std::sync::{Arc, Mutex};

use base64::Engine as _;
use clauseo_host::views::{
    Outcome, ViewCheckReport, ViewCheckRequest, ViewChecker, ViewRelayTap, WidthReport,
};
use clauseo_host::{HostConfig, McpServer};
use clauseo_protocol::{
    AgentChoiceId, BlobRef, CommandOutcome, Count, DomainEvent, HostCommand, HostQuery,
    InteractiveViewShown, QueryResult, ReadLen, StopReason, StreamId, ViewChecked, ViewEntry,
    ViewPatchBody,
};
use futures::future::BoxFuture;
use serde_json::{Value, json};

use crate::profile_rig::{
    CLAUDE, CODEX, Hook, Wired, agent_lines, agents, codex_lines, settings, sidecar, template, turn,
};
use crate::support::{Dir, Running, Scenario};
use crate::write;

/// A 1 by 1 PNG.
const PNG: [u8; 67] = [
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
];

/// The page the agent shows: a dated chronology.
const CHRONOLOGY: &str = "<!doctype html><title>Chronology</title><ol>\
    <li><time datetime=\"2026-01-04\">4 January</time> Lease signed</li>\
    <li><time datetime=\"2026-06-30\">30 June</time> Notice window closes</li></ol>";

/// A checker that answers each check with the next of its outcomes (then `Passed`): one line
/// and a screenshot at 668 px. It keeps every page it was asked to check.
struct FakeChecker {
    outcomes: Mutex<VecDeque<Outcome>>,
    asked: Mutex<Vec<String>>,
}

impl FakeChecker {
    fn new(outcomes: &[Outcome]) -> Arc<Self> {
        Arc::new(Self {
            outcomes: Mutex::new(outcomes.iter().copied().collect()),
            asked: Mutex::new(Vec::new()),
        })
    }

    fn asked(&self) -> Vec<String> {
        self.asked.lock().unwrap().clone()
    }
}

impl ViewChecker for FakeChecker {
    fn check(&self, request: ViewCheckRequest) -> BoxFuture<'static, ViewCheckReport> {
        self.asked.lock().unwrap().push(request.html.to_string());
        let outcome = self
            .outcomes
            .lock()
            .unwrap()
            .pop_front()
            .unwrap_or(Outcome::Passed);
        let report = ViewCheckReport {
            outcome,
            lines: vec!["Every label fits at 668 px.".to_owned()],
            widths: vec![WidthReport {
                width: 668,
                height: 420,
                png: Some(PNG.to_vec()),
            }],
        };
        Box::pin(futures::future::ready(report))
    }
}

/// The `views` entry as `clauseo_profile::servers::views` builds it.
fn views_server() -> McpServer {
    McpServer::Stdio {
        name: "views".to_owned(),
        command: sidecar(),
        args: vec!["connector".to_owned(), "views".to_owned()],
        env: vec![
            (
                "CLAUSEO_RELAY".to_owned(),
                "127.0.0.1:{views_relay_port}".to_owned(),
            ),
            (
                "CLAUSEO_RELAY_TOKEN_FILE".to_owned(),
                "{views_token_file}".to_owned(),
            ),
        ],
    }
}

/// The hook: the instructions hold `instructions`, and the servers `servers`.
fn hook(instructions: &str, servers: Vec<McpServer>) -> Hook {
    Hook {
        meta: json!({"systemPrompt": {"append": instructions}}),
        codex: json!({"developer_instructions": instructions}),
        servers,
        ..Hook::default()
    }
}

/// The views-on hook, as the app's profile is: `{views}` after `{connectors}`, and the entry.
fn views_hook() -> Hook {
    hook("Tools.{connectors}{views}", vec![views_server()])
}

/// The entry `session/new` carries once filled: any port, the session's own token file, and
/// on Windows the variables Winsock needs (as `case-law`'s).
fn filled_views() -> Value {
    let mut env = vec![
        json!({"name": "CLAUSEO_RELAY", "value": "{{any}}"}),
        json!({"name": "CLAUSEO_RELAY_TOKEN_FILE",
            "value": format!("@RUN@{MAIN_SEPARATOR}views-token")}),
    ];
    if cfg!(windows) {
        env.push(json!({"name": "SystemRoot", "value": "{{any}}"}));
        env.push(json!({"name": "windir", "value": "{{any}}"}));
        for name in ["TEMP", "TMP", "PATHEXT"] {
            if std::env::var(name).is_ok() {
                env.push(json!({"name": name, "value": "{{any}}"}));
            }
        }
    }
    json!({"name": "views", "command": "{{any}}", "args": ["connector", "views"], "env": env})
}

/// What the instructions become: the views part (its work folder the session's) when on.
fn instructions(views: bool) -> String {
    let part = clauseo_profile::instructions::views_part(views).replace("{work_folder}", "@WORK@");
    format!(
        "Tools.{}{part}",
        clauseo_profile::instructions::connectors_part(false)
    )
}

/// Claude's `session/new` params: with views, the entry, its rule and the part; without, none.
fn claude_params(views: bool) -> Value {
    let (servers, allowed) = if views {
        (vec![filled_views()], vec!["mcp__views__show_view"])
    } else {
        (Vec::new(), Vec::new())
    };
    json!({"mcpServers": servers, "_meta": {
        "systemPrompt": {"append": instructions(views)},
        "claudeCode": {"options": {"allowedTools": allowed}}}})
}

/// Settings for both agents with web search off (so Claude's `allowedTools` holds only what
/// views add) and `tools.views` as given.
fn tools(views: bool) -> Value {
    json!({"tools": {"web_search": false, "views": views}})
}

fn wire(config: HostConfig, hook: Hook, tap: &ViewRelayTap) -> HostConfig {
    config
        .with_profile_hook(Box::new(hook))
        .with_view_relay_tap(tap.clone())
}

/// A connection to the relay at `addr` past its hello with `token`, as `clauseo-mcp connector
/// views` makes it, and MCP's `initialize`.
struct Client {
    reader: BufReader<TcpStream>,
    stream: TcpStream,
    next: u64,
}

impl Client {
    fn hello(addr: SocketAddr, token: &str) -> (Self, Value) {
        let mut stream = TcpStream::connect(addr).unwrap();
        let hello = json!({"clauseo_relay": 1, "token": token, "connector": "views"});
        writeln!(stream, "{hello}").unwrap();
        let mut client = Self {
            reader: BufReader::new(stream.try_clone().unwrap()),
            stream,
            next: 0,
        };
        let answer = client.line();
        (client, answer)
    }

    fn connect(addr: SocketAddr, token: &str) -> Self {
        let (mut client, answer) = Self::hello(addr, token);
        assert_eq!(answer, json!({"clauseo_relay": 1, "ok": true}));
        let init = client.request("initialize", &json!({"protocolVersion": "2025-06-18"}));
        assert_eq!(init["serverInfo"]["name"], json!("clauseo-views"));
        let list = client.request("tools/list", &json!({}));
        assert_eq!(list["tools"][0]["name"], json!("show_view"));
        client
    }

    fn line(&mut self) -> Value {
        let mut line = String::new();
        self.reader.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap_or(Value::Null)
    }

    fn request(&mut self, method: &str, params: &Value) -> Value {
        self.next += 1;
        let line = json!({"jsonrpc": "2.0", "id": self.next, "method": method, "params": params});
        writeln!(self.stream, "{line}").unwrap();
        let answer = self.line();
        assert_eq!(answer["id"], json!(self.next), "{answer}");
        answer["result"].clone()
    }

    fn show(&mut self, path: &str) -> Value {
        let arguments = json!({"path": path, "title": "Chronology of the lease"});
        self.request(
            "tools/call",
            &json!({"name": "show_view", "arguments": arguments}),
        )
    }
}

/// Each content block of `result`: a text's words, an image's decoded bytes as `image:<n>`.
fn blocks(result: &Value) -> Vec<String> {
    result["content"]
        .as_array()
        .unwrap()
        .iter()
        .map(|block| match block["type"].as_str().unwrap() {
            "text" => block["text"].as_str().unwrap().to_owned(),
            "image" => {
                assert_eq!(block["mimeType"], json!("image/png"));
                let data = base64::engine::general_purpose::STANDARD
                    .decode(block["data"].as_str().unwrap())
                    .unwrap();
                assert_eq!(data, PNG);
                format!("image:{}", data.len())
            }
            other => panic!("{other}"),
        })
        .collect()
}

fn shown_views(events: &crate::observe::Events) -> Vec<InteractiveViewShown> {
    events
        .events()
        .filter_map(|event| match event {
            DomainEvent::InteractiveViewShown(view) => Some((**view).clone()),
            _ => None,
        })
        .collect()
}

fn read_blob(host: &Running, blob: &BlobRef) -> String {
    let query = HostQuery::ReadBlob {
        hash: blob.hash(),
        offset: Count::new(0).unwrap(),
        len: ReadLen::new(1024 * 1024).unwrap(),
    };
    match host.query(query) {
        Ok(QueryResult::Blob(range)) => range.text,
        other => panic!("ReadBlob answered {other:?}"),
    }
}

/// The relay of the one session the tap heard, and its token.
fn relay_of(tap: &ViewRelayTap, run: &Path) -> (SocketAddr, String) {
    let opened = tap.opened();
    assert_eq!(opened.len(), 1, "{opened:?}");
    let token = std::fs::read_to_string(run.join("views-token")).unwrap();
    (opened[0].1, token.trim_end().to_owned())
}

/// The done-when: a dated chronology shown (version 1, its page read back as a blob), the same
/// path again (version 2), a hung check that commits nothing and says why, every page refusal,
/// a wrong token; then the turn ends with its two sentences, and the view holds both versions.
#[test]
fn a_chronology_is_shown_then_shown_again_and_a_hung_check_commits_nothing() {
    let dir = Dir::new("views_shown", &[]);
    let scenario = Scenario::Bundled("claude-interactive-view");
    settings(&dir, agents(&[(CLAUDE, &scenario, json!({}))]), json!({}));
    let tap = ViewRelayTap::default();
    let checker = FakeChecker::new(&[Outcome::Passed, Outcome::Passed, Outcome::Hung]);
    let launcher = Wired::new(&dir);
    let as_checker: Arc<dyn ViewChecker> = Arc::<FakeChecker>::clone(&checker);
    let host = dir.start_launching(0, Arc::<Wired>::clone(&launcher), |config| {
        wire(config, views_hook(), &tap).with_view_checker(as_checker)
    });
    let matter = host.create_matter("m", &dir.folder("m", &[]));
    let thread = host.create_thread(matter, CLAUDE);
    let stream = StreamId::Thread(thread);
    let mut events = host.events(stream);
    let (turn, _) = host.prompt(thread, "Lay out the lease's dates.");
    events.until("the held permission", |e| {
        e.permission_requests().len() == 1
    });

    let seen = launcher.seen();
    let run = seen[0].run.clone().unwrap();
    let work: PathBuf = seen[0].work.clone().unwrap();
    let (addr, token) = relay_of(&tap, &run);
    write::create_dir_all(&work.join("views"));
    write::write(&work.join("views/chronology.html"), CHRONOLOGY.as_bytes());
    let mut client = Client::connect(addr, &token);

    // Version 1.
    let first = client.show("views/chronology.html");
    assert_eq!(first["isError"], json!(false), "{first}");
    assert_eq!(
        blocks(&first),
        [
            "Shown to the lawyer as Chronology of the lease, version 1.",
            "Every label fits at 668 px.",
            "At 668 px wide, 420 px tall:",
            "image:67",
        ]
    );
    events.until("the first view", |e| shown_views(e).len() == 1);
    let one = shown_views(&events).remove(0);
    assert_eq!(
        (one.name.as_str(), one.version),
        ("views/chronology.html", 1)
    );
    assert_eq!(one.turn, turn);
    assert_eq!(one.checked, ViewChecked::Checked);
    assert_eq!(one.title.as_str(), "Chronology of the lease");
    assert_eq!(read_blob(&host, &one.html), CHRONOLOGY);

    // The same path again, changed: version 2, a view of its own.
    let changed = format!("{CHRONOLOGY}<p>Rent review: 1 March</p>");
    write::write(&work.join("views/chronology.html"), changed.as_bytes());
    let second = client.show("views/Chronology.html");
    assert_eq!(
        blocks(&second)[0],
        "Shown to the lawyer as Chronology of the lease, version 2."
    );
    events.until("the second view", |e| shown_views(e).len() == 2);
    let two = shown_views(&events).remove(1);
    assert_eq!(
        (two.name.as_str(), two.version),
        ("views/chronology.html", 2)
    );
    assert_ne!(two.view, one.view);
    assert_eq!(read_blob(&host, &two.html), changed);

    // A hung check: an error that says why and what to fix, and nothing committed.
    let hung = client.show("views/chronology.html");
    assert_eq!(hung["isError"], json!(true), "{hung}");
    let why = blocks(&hung);
    assert!(
        why[0].starts_with("Clauseo did not show the page"),
        "{why:?}"
    );
    assert!(why[0].contains("then call show_view again"), "{why:?}");
    assert_eq!(why[1], "Every label fits at 668 px.");
    assert_eq!(checker.asked().len(), 3);

    // Every page refusal comes back from the relay, and none reaches the check.
    refusals(&mut client, &work, dir.data());
    assert_eq!(checker.asked().len(), 3, "a refused page is never checked");

    // A wrong token is refused before anything else.
    let (_, answer) = Client::hello(addr, &"0".repeat(64));
    assert_eq!(answer["error"], json!("bad_token"));

    let request = events.permission_requests()[0];
    assert_eq!(
        host.ok(HostCommand::AnswerPermission {
            thread,
            request,
            option_id: AgentChoiceId::new("allow-once").unwrap(),
        }),
        CommandOutcome::Done
    );
    let ended = events.until_turn_ended(turn);
    assert_eq!(ended.stop, StopReason::EndTurn, "{}", events.dump());
    events.assert_no_mismatch();
    assert_eq!(
        shown_views(&events).len(),
        2,
        "the hung check committed nothing"
    );
    assert_eq!(
        events.text(clauseo_protocol::TextKind::Answer),
        "The lease's dates are laid out in the view above. The notice window closes on 30 June."
    );

    // A new subscriber's first frame holds both versions as entries.
    let mut view = host.view(stream, None);
    view.until_items(1);
    let Some(ViewPatchBody::Reset { view_window }) = view.patches().next().map(|p| &p.body) else {
        panic!("no reset");
    };
    let versions: Vec<u32> = view_window
        .entries
        .iter()
        .filter_map(|entry| match entry {
            ViewEntry::InteractiveView(view) => Some(view.version),
            _ => None,
        })
        .collect();
    assert_eq!(versions, [1, 2]);
    host.shutdown();
    assert!(!run.join("views-token").exists(), "the token file goes");
}

/// Each page rule's refusal, as an `isError` result: outside the folder, `..`, a link out, not
/// HTML, too big, not UTF-8 and missing.
fn refusals(client: &mut Client, work: &Path, data: &Path) {
    let outside = data.join("elsewhere.html");
    write::write(&outside, b"<p>not the agent's</p>");
    write::symlink(&outside, &work.join("views/linked.html"));
    write::write(&work.join("views/notes.txt"), b"plain");
    write::write(&work.join("views/big.html"), &vec![b'a'; 1_572_865]);
    write::write(&work.join("views/latin.html"), b"<p>\xe9t\xe9</p>");
    let absolute = work.join("views/chronology.html");
    let cases = [
        (absolute.to_str().unwrap(), "relative to your work folder"),
        ("../chronology.html", "leave out `..`"),
        ("views/linked.html", "leads outside your work folder"),
        ("views/notes.txt", "an .html or .htm file"),
        ("views/big.html", "over 1.5 MB"),
        ("views/latin.html", "not valid UTF-8"),
        ("views/gone.html", "no file at that path"),
    ];
    let mut texts = Vec::new();
    for (path, says) in cases {
        let result = client.show(path);
        assert_eq!(result["isError"], json!(true), "{path}: {result}");
        let text = blocks(&result).remove(0);
        assert!(text.contains(says), "{path}: {text}");
        texts.push(text);
    }
    texts.sort();
    texts.dedup();
    assert_eq!(texts.len(), cases.len(), "each refusal is its own text");
}

/// With `tools.views` on, both agents get the `views` entry last, Claude its rule, and both the
/// part naming `show_view` with the session's work folder.
#[test]
fn with_views_on_both_agents_get_the_entry_the_rule_and_the_part() {
    let dir = Dir::new("views_on", &[]);
    let claude = template(
        &dir,
        "views-claude",
        &agent_lines("views-claude", "session/new", &claude_params(true), &[]),
    );
    let codex = template(
        &dir,
        "views-codex",
        &codex_lines("views-codex", &json!({"mcpServers": [filled_views()]})),
    );
    let all = agents(&[(CLAUDE, &claude, json!({})), (CODEX, &codex, json!({}))]);
    settings(&dir, all, tools(true));
    let tap = ViewRelayTap::default();
    let launcher = Wired::new(&dir);
    let host = dir.start_launching(0, Arc::<Wired>::clone(&launcher), |config| {
        wire(config, views_hook(), &tap)
    });
    let matter = host.create_matter("m", &dir.folder("m", &[]));
    turn(&host, host.create_thread(matter, CLAUDE));
    turn(&host, host.create_thread(matter, CODEX));
    assert_eq!(tap.opened().len(), 2);
    let seen = launcher.seen();
    let codex = seen
        .iter()
        .find_map(crate::profile_rig::Seen::codex_config)
        .unwrap();
    let work = seen
        .iter()
        .find(|seen| seen.codex_config().is_some())
        .unwrap()
        .work();
    let want = instructions(true).replace("@WORK@", &work);
    assert_eq!(codex["developer_instructions"], json!(want));
    for seen in &seen {
        let token =
            std::fs::read_to_string(seen.run.as_ref().unwrap().join("views-token")).unwrap();
        assert_eq!(
            seen.redacted,
            [token.trim_end()],
            "the stderr tail hides the token"
        );
    }
    host.shutdown();
}

/// With `tools.views` off, a launch is byte-identical to one whose profile has no views at all:
/// the same `mcpServers`, `allowedTools` and instructions for Claude, the same
/// `developer_instructions` for Codex, and no relay or token file.
#[test]
fn with_views_off_a_launch_is_as_before_views() {
    let dir = Dir::new("views_off", &[]);
    let mut codex_seen = Vec::new();
    for (run, hook) in [
        (0, views_hook()),
        (1, hook("Tools.{connectors}", Vec::new())),
    ] {
        let name = format!("views-off-{run}");
        let claude = template(
            &dir,
            &format!("{name}-claude"),
            &agent_lines(
                &format!("{name}-claude"),
                "session/new",
                &claude_params(false),
                &[],
            ),
        );
        let codex = template(
            &dir,
            &format!("{name}-codex"),
            &codex_lines(&format!("{name}-codex"), &json!({"mcpServers": []})),
        );
        let all = agents(&[(CLAUDE, &claude, json!({})), (CODEX, &codex, json!({}))]);
        settings(&dir, all, tools(false));
        let tap = ViewRelayTap::default();
        let launcher = Wired::new(&dir);
        let host = dir.start_launching(run, Arc::<Wired>::clone(&launcher), |config| {
            wire(config, hook, &tap)
        });
        let matter = host.create_matter(&format!("m{run}"), &dir.folder(&format!("m{run}"), &[]));
        turn(&host, host.create_thread(matter, CLAUDE));
        turn(&host, host.create_thread(matter, CODEX));
        assert!(tap.opened().is_empty(), "no view relay");
        for seen in launcher.seen() {
            assert!(!seen.run.as_ref().unwrap().join("views-token").exists());
            assert_eq!(seen.redacted, Vec::<String>::new());
            if let Some(config) = seen.codex_config() {
                let text = config["developer_instructions"]
                    .as_str()
                    .unwrap()
                    .to_owned();
                codex_seen.push(text.replace(&seen.work(), "@WORK@"));
            }
        }
        host.shutdown();
    }
    assert_eq!(codex_seen.len(), 2);
    assert_eq!(codex_seen[0], codex_seen[1]);
    assert_eq!(codex_seen[0], instructions(false));
}
