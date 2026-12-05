//! The agent's compactions in the log: each opening and each end as `CompactionChanged`, the
//! summary from the closing update, a failed or cancelled one logged too, and an end that comes
//! again for a compaction already ended logged once; the one `session/load` replays is not logged
//! again. A turn stopped mid-compaction logs it cancelled before the turn's end.

use clauseo_protocol::{
    CommandOutcome, CompactionChanged, CompactionStatus, DomainEvent, HostCommand, StopReason,
    StreamId, TextOrBlob,
};

use crate::support::{Dir, FAKE, Scenario, matter_with_thread, send_prompt};
use crate::titles::turn;

/// Each `CompactionChanged` in `events`, with its inline summary.
fn compactions(events: &crate::observe::Events) -> Vec<(CompactionStatus, Option<String>)> {
    events
        .events()
        .filter_map(|event| match event {
            DomainEvent::CompactionChanged(CompactionChanged { status, summary }) => Some((
                *status,
                summary.as_ref().map(|summary| match summary {
                    TextOrBlob::Inline(text) => text.clone(),
                    TextOrBlob::Blob(_) => "<blob>".to_owned(),
                }),
            )),
            _ => None,
        })
        .collect()
}

#[test]
fn each_compaction_and_how_it_ended_is_logged_once() {
    let dir = Dir::new(
        "each_compaction_and_how_it_ended_is_logged_once",
        &[(FAKE, Scenario::Bundled("compaction-outcomes"))],
    );
    let host = dir.start(0);
    let (_, thread, _) = matter_with_thread(&dir, &host, "m", &[("brief.txt", "x\n")], FAKE);
    let mut events = host.events(StreamId::Thread(thread));
    let outcome = host.dispatch(send_prompt(thread, "Keep going.")).unwrap();
    let CommandOutcome::PromptAccepted { turn, .. } = outcome else {
        panic!("SendPrompt answered {outcome:?}");
    };
    assert_eq!(events.until_turn_ended(turn).stop, StopReason::EndTurn);
    let logged = compactions(&events);
    let summary = "The lease was reviewed in March. Clause 4 caps the liability.";
    assert_eq!(
        logged,
        [
            (CompactionStatus::Started, None),
            (CompactionStatus::Completed, Some(summary.to_owned())),
            (CompactionStatus::Started, None),
            (CompactionStatus::Failed, None),
            (CompactionStatus::Started, None),
            (CompactionStatus::Cancelled, None),
            (CompactionStatus::Completed, None),
        ],
        "{}",
        events.dump()
    );
    events.assert_no_mismatch();
    host.shutdown();
}

/// claude-agent-acp replays each past compaction on `session/load` as one completed update:
/// the log already has it, so the reopened thread keeps one marker.
#[test]
fn a_compaction_replayed_on_load_is_not_logged_again() {
    let dir = Dir::new(
        "a_compaction_replayed_on_load_is_not_logged_again",
        &[(FAKE, Scenario::Local("compaction-seed"))],
    );
    let host = dir.start(0);
    let (_, thread, _) = matter_with_thread(&dir, &host, "m", &[("brief.txt", "x\n")], FAKE);
    let mut events = host.events(StreamId::Thread(thread));
    turn(&host, &mut events, thread, "Keep going.");
    let once = [
        (CompactionStatus::Started, None),
        (
            CompactionStatus::Completed,
            Some("The lease was reviewed.".to_owned()),
        ),
    ];
    assert_eq!(compactions(&events), once, "{}", events.dump());
    host.shutdown();

    dir.set_agents(&[(FAKE, Scenario::Local("compaction-load"))]);
    let host = dir.start(1);
    let mut events = host.events(StreamId::Thread(thread));
    turn(&host, &mut events, thread, "And clause 10?");
    assert_eq!(compactions(&events), once, "{}", events.dump());
    host.shutdown();
}

/// The agent's own cancelled end comes after the cancel, so the host drops it as late: the host
/// logs the open compaction `Cancelled` itself, before the stopped turn's end. Without it the
/// marker would stay running and the next compaction's start would be ignored.
#[test]
fn a_turn_stopped_mid_compaction_logs_it_cancelled_before_its_end() {
    let dir = Dir::new(
        "a_turn_stopped_mid_compaction_logs_it_cancelled_before_its_end",
        &[(FAKE, Scenario::Local("compaction-cancel"))],
    );
    let host = dir.start(0);
    let (_, thread, _) = matter_with_thread(&dir, &host, "m", &[("brief.txt", "x\n")], FAKE);
    let mut events = host.events(StreamId::Thread(thread));
    let (first, _) = host.prompt(thread, "Keep going.");
    events.until("the compaction's start", |e| {
        e.events()
            .any(|event| matches!(event, DomainEvent::CompactionChanged(_)))
    });
    assert_eq!(
        host.ok(HostCommand::Cancel { thread }),
        CommandOutcome::Done
    );
    assert_eq!(events.until_turn_ended(first).stop, StopReason::Cancelled);
    let stopped = [
        (CompactionStatus::Started, None),
        (CompactionStatus::Cancelled, None),
    ];
    assert_eq!(compactions(&events), stopped, "{}", events.dump());
    let cancelled_before_end = events.events().position(|event| {
        matches!(
            event,
            DomainEvent::CompactionChanged(CompactionChanged {
                status: CompactionStatus::Cancelled,
                ..
            })
        )
    }) < events
        .events()
        .position(|event| matches!(event, DomainEvent::TurnEnded(_)));
    assert!(cancelled_before_end, "{}", events.dump());
    turn(&host, &mut events, thread, "And clause 10?");
    let summary = Some("The lease was reviewed.".to_owned());
    assert_eq!(
        compactions(&events)[2..],
        [
            (CompactionStatus::Started, None),
            (CompactionStatus::Completed, summary),
        ],
        "{}",
        events.dump()
    );
    host.shutdown();
}
