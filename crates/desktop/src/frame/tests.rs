use std::collections::BTreeMap;

use clauseo_protocol::{
    AccountLimits, AccountRef, AgentKind, AgentTextEntry, AppendTarget, AtLimitBehaviour, Billing,
    Cursor, ErrorCode, HostError, HostEvent, LimitSource, MessageId, PatchBatch, Seq, StreamId,
    TextKind, ThreadId, Timestamp, TurnId, ViewEntry, ViewEpoch, ViewPatch, ViewPatchBody,
};
use uuid::Uuid;

use super::*;

/// Text that is costly to escape: quotes, backslashes, a newline, a tab, and characters of two,
/// three and four bytes.
const AWKWARD: &str = "He said \"no\" \\ then\n\tleft: é € 𝄞 ";

fn v7() -> Uuid {
    Uuid::now_v7()
}

/// `len` bytes or more of awkward text.
fn text(len: usize) -> String {
    AWKWARD.repeat(len / AWKWARD.len() + 1)
}

fn batch(patches: Vec<ViewPatchBody>) -> String {
    let event = HostEvent::Patches(PatchBatch {
        stream: StreamId::Thread(ThreadId::new(v7()).unwrap()),
        epoch: ViewEpoch::new(v7()).unwrap(),
        patches: (1..)
            .zip(patches)
            .map(|(cursor, body)| ViewPatch {
                cursor: Cursor::new(cursor).unwrap(),
                body,
            })
            .collect(),
    });
    serde_json::to_string(&event).unwrap()
}

/// What the transport does: join the fragments' texts in index order, or take the event as it is.
fn reassemble(messages: &[Frame], id: u32) -> String {
    if let [only] = messages {
        return only.text().to_owned();
    }
    let mut joined = String::new();
    for (index, sent) in messages.iter().enumerate() {
        let message: serde_json::Value = serde_json::from_str(sent.text()).unwrap();
        let fragment = &message["fragment"];
        assert_eq!(fragment["id"], id);
        assert_eq!(fragment["index"], index);
        assert_eq!(fragment["count"], messages.len());
        joined.push_str(fragment["text"].as_str().unwrap());
    }
    joined
}

fn assert_framed(json: &str, id: u32) {
    let messages = messages(json, id).unwrap();
    assert!(messages.len() > 1, "a {} byte event went whole", json.len());
    for message in &messages {
        assert!(
            message.len() < FRAME_LIMIT,
            "a message of {} bytes",
            message.len()
        );
    }
    let joined = reassemble(&messages, id);
    assert_eq!(joined, json);
    let _: HostEvent = serde_json::from_str(&joined).unwrap();
}

#[test]
fn no_message_reaches_8_kb_for_a_100_kb_append_text_or_a_20_kb_upsert() {
    let message = MessageId::new(v7()).unwrap();
    let appends = (0..25)
        .map(|i| ViewPatchBody::AppendText {
            message_id: message,
            target: AppendTarget::AgentText,
            from_len: i * 4000,
            text: text(4000),
        })
        .collect();
    let appends = batch(appends);
    assert!(appends.len() > 100_000);
    assert_framed(&appends, 7);

    let upsert = ViewPatchBody::Upsert {
        entry: Box::new(ViewEntry::AgentText(AgentTextEntry {
            order: Seq::new(3).unwrap(),
            message,
            turn: TurnId::new(v7()).unwrap(),
            kind: TextKind::Answer,
            text: text(20_000),
        })),
    };
    let upsert = batch(vec![upsert]);
    assert!(upsert.len() > 20_000);
    assert_framed(&upsert, u32::MAX);
}

#[test]
fn an_event_below_the_limit_goes_as_it_is() {
    let json = batch(vec![ViewPatchBody::AppendText {
        message_id: MessageId::new(v7()).unwrap(),
        target: AppendTarget::AgentText,
        from_len: 0,
        text: text(100),
    }]);
    let messages = messages(&json, 0).unwrap();
    assert_eq!(messages, vec![Frame(json)]);
}

#[test]
fn the_limit_is_strict_at_8192_bytes() {
    // An event of exactly 8192 bytes is fragmented: Tauri's direct path needs fewer.
    let mut json = batch(vec![ViewPatchBody::AppendText {
        message_id: MessageId::new(v7()).unwrap(),
        target: AppendTarget::AgentText,
        from_len: 0,
        text: String::new(),
    }]);
    let pad = FRAME_LIMIT - json.len();
    json = json.replacen(
        r#""text":"""#,
        &format!(r#""text":"{}""#, "a".repeat(pad)),
        1,
    );
    assert_eq!(json.len(), FRAME_LIMIT);
    assert_framed(&json, 1);
    let below = json.replacen("aa", "a", 1);
    assert_eq!(messages(&below, 1).unwrap().len(), 1);
}

#[test]
fn a_raw_control_character_is_escaped_inside_a_fragment() {
    let json = format!("\"{}\u{1}\"", "x".repeat(FRAME_LIMIT));
    let messages = messages(&json, 2).unwrap();
    assert!(messages.iter().all(|message| message.len() < FRAME_LIMIT));
    assert_eq!(reassemble(&messages, 2), json);
}

/// The top-level keys the reader takes for a message of the bridge's own, never an event's.
const RESERVED: [&str; 5] = [
    "fragment",
    "stream_failed",
    "setup",
    "window_full_screen",
    "timed",
];

/// The number of `HostEvent` variants [`variant`] names.
const VARIANTS: usize = 21;

/// Each `HostEvent` variant's place. A new variant fails to compile here, so it gets a place, a
/// sample in the test below, and its key checked against [`RESERVED`].
fn variant(event: &HostEvent) -> usize {
    match event {
        HostEvent::Patches(_) => 0,
        HostEvent::Events(_) => 1,
        HostEvent::CaughtUp { .. } => 2,
        HostEvent::AccountLimitsChanged(_) => 3,
        HostEvent::SettingsChanged(_) => 4,
        HostEvent::LimitsViewChanged(_) => 5,
        HostEvent::MattersChanged(_) => 6,
        HostEvent::ThreadsChanged(_) => 7,
        HostEvent::FolderScanned(_) => 8,
        HostEvent::BrowserInstall { .. } => 9,
        HostEvent::UpdateChanged(_) => 10,
        HostEvent::ConnectorsChanged(_) => 11,
        HostEvent::CaseLawHint { .. } => 12,
        HostEvent::ProtectionChanged { .. } => 13,
        HostEvent::ProtectionViewChanged { .. } => 14,
        HostEvent::SiteBlocked { .. } => 15,
        HostEvent::BrowserPolicy { .. } => 16,
        HostEvent::PapersChanged { .. } => 17,
        HostEvent::McpToolsChanged(_) => 18,
        HostEvent::AddonsChanged {} => 19,
        HostEvent::BrowserAvailability { .. } => 20,
    }
}

/// A `BrowserPolicy` sample (decision record 0029).
fn browser_policy() -> HostEvent {
    HostEvent::BrowserPolicy {
        state: clauseo_protocol::BrowserPolicyState::Checking,
    }
}

/// A `BrowserAvailability` sample (run 2).
fn browser_availability() -> HostEvent {
    HostEvent::BrowserAvailability {
        reason: Some(clauseo_protocol::ToolsUnavailableReason::BrowserNotInstalled),
    }
}

/// A `SiteBlocked` sample (decision record 0053).
fn site_blocked() -> HostEvent {
    HostEvent::SiteBlocked {
        block_id: clauseo_protocol::BlockedSiteId::new(v7()).unwrap(),
        matter: clauseo_protocol::MatterId::new(v7()).unwrap(),
        thread: None,
        turn: None,
        host: "evil.example".to_owned(),
        tag: clauseo_protocol::SiteTag::Phishing,
        list_generated: Timestamp::ZERO,
        override_allowed: true,
        count: 1,
    }
}

#[test]
fn no_host_event_kind_takes_a_reserved_key() {
    let stream = StreamId::Thread(ThreadId::new(v7()).unwrap());
    let samples = [
        HostEvent::Patches(PatchBatch {
            stream,
            epoch: ViewEpoch::new(v7()).unwrap(),
            patches: Vec::new(),
        }),
        HostEvent::Events(Vec::new()),
        HostEvent::CaughtUp {
            stream,
            last_seq: Seq::new(1).unwrap(),
        },
        HostEvent::AccountLimitsChanged(AccountLimits {
            agent: AgentKind::Claude,
            account: AccountRef("acct-1".to_owned()),
            plan: None,
            billing: Billing::Plan,
            windows: Vec::new(),
            at_limit: AtLimitBehaviour::Pauses,
            source: LimitSource::Fresh {
                checked_at: Timestamp::new(1_760_000_000_000).unwrap(),
            },
        }),
        HostEvent::LimitsViewChanged(clauseo_protocol::LimitsView::default()),
        HostEvent::SettingsChanged(clauseo_protocol::SettingsView {
            ui: clauseo_protocol::UiSettings {
                theme: clauseo_protocol::Theme::System,
                font_size: 16,
                language: clauseo_protocol::Language::En,
                lite: clauseo_protocol::Lite::Automatic,
                motion: clauseo_protocol::Motion::System,
            },
            tools: clauseo_protocol::ToolsSettingsView {
                web_search: true,
                browser: false,
                views: true,
            },
            privacy: clauseo_protocol::PrivacySettings {
                counts: true,
                crash_reports: false,
                counts_started: false,
            },
            locked: Vec::new(),
            plans: BTreeMap::new(),
        }),
        HostEvent::MattersChanged(clauseo_protocol::MattersChanged {
            matters: Vec::new(),
            removed: Vec::new(),
            all: true,
        }),
        HostEvent::ThreadsChanged(clauseo_protocol::ThreadsChanged {
            matter: clauseo_protocol::MatterId::new(v7()).unwrap(),
            threads: Vec::new(),
            removed: Vec::new(),
            all: true,
        }),
        HostEvent::FolderScanned(clauseo_protocol::FolderScanned {
            folder: clauseo_protocol::FolderRefId::new(v7()).unwrap(),
            files: 0,
            bytes: clauseo_protocol::Count::ZERO,
            now_reading: None,
            place: clauseo_protocol::FolderPlace::Local,
            cloud_only: 0,
            done: true,
            cancelled: false,
        }),
        HostEvent::BrowserInstall {
            state: clauseo_protocol::BrowserInstallState::Unpacking,
        },
        HostEvent::UpdateChanged(clauseo_protocol::UpdateView {
            current: "0.4.0".to_owned(),
            state: clauseo_protocol::UpdateState::Idle,
            mode: clauseo_protocol::UpdateMode::Auto,
            checked_at: None,
            updated_from: None,
        }),
        HostEvent::ConnectorsChanged(clauseo_protocol::ConnectorsState {
            available: true,
            locked: false,
            connectors: Vec::new(),
        }),
        HostEvent::CaseLawHint {
            matter: clauseo_protocol::MatterId::new(v7()).unwrap(),
            thread: ThreadId::new(v7()).unwrap(),
            turn: clauseo_protocol::TurnId::new(v7()).unwrap(),
        },
        HostEvent::ProtectionChanged {
            matter: clauseo_protocol::MatterId::new(v7()).unwrap(),
            protection: clauseo_protocol::Protection::Protected {
                tier: clauseo_protocol::ProtectionTier::A,
            },
        },
        HostEvent::ProtectionViewChanged {
            view: clauseo_protocol::ProtectionView::new(
                clauseo_protocol::Protection::Protected {
                    tier: clauseo_protocol::ProtectionTier::A,
                },
                false,
                false,
            ),
        },
        site_blocked(),
        browser_policy(),
        HostEvent::PapersChanged {
            matter: clauseo_protocol::MatterId::new(v7()).unwrap(),
        },
        HostEvent::McpToolsChanged(clauseo_protocol::McpToolsView::EMPTY),
        HostEvent::AddonsChanged {},
        browser_availability(),
    ];
    let mut places: Vec<usize> = samples.iter().map(variant).collect();
    places.sort_unstable();
    assert_eq!(places, (0..VARIANTS).collect::<Vec<_>>());
    for sample in &samples {
        let value = serde_json::to_value(sample).unwrap();
        let keys: Vec<&String> = value.as_object().unwrap().keys().collect();
        assert_eq!(keys.len(), 1, "{value}");
        assert!(!RESERVED.contains(&keys[0].as_str()), "{value}");
    }
}

#[test]
fn a_stream_failure_is_one_message_below_the_limit() {
    let stream = StreamId::Thread(ThreadId::new(v7()).unwrap());
    let error = HostError::new(ErrorCode::StoreIo, "disk full");
    let message = stream_failed(stream, &error);
    let value: serde_json::Value = serde_json::from_str(message.text()).unwrap();
    assert_eq!(
        value,
        serde_json::json!({ "stream_failed": { "stream": stream, "error": error } })
    );
    // A message long enough to pass the limit goes with its code and a fixed message.
    let long = HostError::new(ErrorCode::StoreIo, "\u{1}".repeat(FRAME_LIMIT));
    let message = stream_failed(stream, &long);
    assert!(message.len() < FRAME_LIMIT);
    let value: serde_json::Value = serde_json::from_str(message.text()).unwrap();
    assert_eq!(value["stream_failed"]["error"]["code"], "store.io");
}

/// An event of exactly `len` bytes.
#[cfg(feature = "e2e")]
fn event_of(len: usize) -> String {
    let json = batch(vec![ViewPatchBody::AppendText {
        message_id: MessageId::new(v7()).unwrap(),
        target: AppendTarget::AgentText,
        from_len: 0,
        text: String::new(),
    }]);
    let pad = len - json.len();
    json.replacen(
        r#""text":"""#,
        &format!(r#""text":"{}""#, "a".repeat(pad)),
        1,
    )
}

#[cfg(feature = "e2e")]
#[test]
fn a_timed_message_splices_the_event_in_as_it_is() {
    let json = batch(vec![ViewPatchBody::AppendText {
        message_id: MessageId::new(v7()).unwrap(),
        target: AppendTarget::AgentText,
        from_len: 0,
        text: text(300),
    }]);
    let sent = timed_messages(&json, 1_730_380_000_123.456, 0).unwrap();
    let [only] = sent.as_slice() else {
        panic!("{} messages", sent.len());
    };
    let expected = format!(r#"{{"timed":{{"received_ms":1730380000123.456,"event":{json}}}}}"#);
    assert_eq!(only.text(), expected);
    let value: serde_json::Value = serde_json::from_str(only.text()).unwrap();
    let keys: Vec<&String> = value.as_object().unwrap().keys().collect();
    assert_eq!(keys, ["timed"]);
    assert_eq!(value["timed"]["received_ms"], 1_730_380_000_123.456);
    let event: HostEvent = serde_json::from_value(value["timed"]["event"].clone()).unwrap();
    assert_eq!(serde_json::to_string(&event).unwrap(), json);
    // A whole millisecond is written without a fraction, still a JSON number.
    let whole = timed_messages(&json, 5.0, 0).unwrap();
    assert!(
        whole[0]
            .text()
            .starts_with(r#"{"timed":{"received_ms":5,"event":{"#)
    );
}

/// `perf_channel_bytes` counts what release would send: a timed message as its event alone,
/// a fragment, a plain event or a notice as it is.
#[cfg(feature = "e2e")]
#[test]
fn the_release_length_leaves_out_the_timed_wrapper_only() {
    let json = event_of(500);
    let [timed] = timed_messages(&json, 1_730_380_000_123.456, 0)
        .unwrap()
        .try_into()
        .unwrap();
    assert!(timed.len() > json.len());
    assert_eq!(timed.release_len(), json.len());
    let long = event_of(FRAME_LIMIT + 10);
    let fragments = timed_messages(&long, 5.0, 1).unwrap();
    assert!(fragments.len() > 1);
    for fragment in &fragments {
        assert_eq!(fragment.release_len(), fragment.len());
    }
    let plain = Frame(json.clone());
    assert_eq!(plain.release_len(), json.len());
    let notice = stream_failed(
        StreamId::Thread(ThreadId::new(v7()).unwrap()),
        &HostError::new(ErrorCode::StoreIo, "disk full"),
    );
    assert_eq!(notice.release_len(), notice.len());
}

#[cfg(feature = "e2e")]
#[test]
fn an_event_too_long_to_wrap_goes_as_it_would_untimed() {
    let time = 1_730_380_000_123.456;
    let overhead = format!(r#"{{"timed":{{"received_ms":{time},"event":}}}}"#).len();
    // The longest event that fits wrapped: one message below the limit.
    let fits = event_of(FRAME_LIMIT - 1 - overhead);
    let sent = timed_messages(&fits, time, 3).unwrap();
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].len(), FRAME_LIMIT - 1);
    // One byte more goes plain, exactly as `messages` sends it.
    let plain = event_of(FRAME_LIMIT - overhead);
    assert_eq!(timed_messages(&plain, time, 3), messages(&plain, 3));
    assert_eq!(timed_messages(&plain, time, 3).unwrap(), vec![Frame(plain)]);
    // Past the limit itself, fragments.
    let long = event_of(FRAME_LIMIT + 10);
    let sent = timed_messages(&long, time, 3).unwrap();
    assert_eq!(Some(sent.clone()), messages(&long, 3));
    assert!(sent.len() > 1);
    assert!(
        sent.iter()
            .all(|message| message.text().starts_with(r#"{"fragment":"#))
    );
    // A time that is not finite goes plain.
    let small = event_of(500);
    assert_eq!(timed_messages(&small, f64::NAN, 0), messages(&small, 0));
}

/// `main`'s full-screen message, desktop's own on the app feed, under its reserved key.
#[test]
fn the_full_screen_message_is_one_bool_under_its_key() {
    assert_eq!(
        window_full_screen_text(true),
        r#"{"window_full_screen":true}"#
    );
    assert_eq!(
        window_full_screen_text(false),
        r#"{"window_full_screen":false}"#
    );
}
