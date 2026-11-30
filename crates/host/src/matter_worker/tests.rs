use std::sync::mpsc;

use clauseo_matters::{CheckpointOutcome, DEFAULT_MARKER, NewMatter, Place, TurnMeta};
use clauseo_protocol::{CheckpointId, MatterId, ThreadId, Timestamp, TurnId};
use uuid::Uuid;

use super::{MatterJob, MatterReply, MatterWorker, Registry, Relink, matter_settings};
use crate::agent::folder_support::CheckSource;
use crate::pipeline::tests::support::TempDir;
use crate::sent::TurnPaths;
use crate::write;

/// The OS clock, for a worker's pacing.
fn clock() -> std::sync::Arc<dyn crate::clock::Clock> {
    std::sync::Arc::new(crate::clock::SystemClock)
}

/// A valid v7 UUID, distinct per `n`.
fn v7(n: u32) -> Uuid {
    let mut random = [0_u8; 10];
    for (byte, from) in random.iter_mut().zip(n.to_be_bytes()) {
        *byte = from;
    }
    uuid::Builder::from_unix_timestamp_millis(1_790_000_000_000, &random).into_uuid()
}

/// An after-turn checkpoint `meta` of a turn that ran beside others, reusing `reused_id` with
/// the folder changed since `root_checkpoint`, the turn's start.
fn beside_reuse_adds_nothing(
    worker: &MatterWorker<u32>,
    rx: &mpsc::Receiver<(u32, MatterReply, Option<String>)>,
    root_checkpoint: CheckpointId,
    (meta, reused_id): (TurnMeta, CheckpointId),
) {
    // The same reuse for a turn that ran beside others: its changes are measured from its own
    // start, so none from `before` are added for the reused id.
    let overlap = super::TurnOverlap {
        since: root_checkpoint,
        running: Vec::new(),
        failed: Vec::new(),
        ended: std::collections::BTreeMap::new(),
        logged: std::collections::BTreeMap::new(),
    };
    worker
        .send(
            MatterJob::AfterTurn {
                meta,
                tool_paths: TurnPaths::default(),
                before: Some(root_checkpoint),
                overlap: Some(Box::new(overlap)),
            },
            5,
        )
        .unwrap();
    let (_, reply, _) = rx.recv().unwrap();
    let MatterReply::AfterTurn(Ok(beside)) = reply else {
        panic!("{reply:?}")
    };
    let paths: Vec<_> = beside
        .checkpoint
        .changes
        .iter()
        .map(|c| c.path().as_str())
        .collect();
    assert_eq!(paths, ["notes.txt"], "measured from its own start");
    let reused = beside.reused.unwrap();
    assert_eq!(reused.entry.map(|entry| entry.id), Some(reused_id));
    assert!(reused.changes.is_empty(), "{:?}", reused.changes);
}

#[test]
fn create_then_checkpoints_on_the_matter_thread() {
    let dir = TempDir::new("matter-worker");
    let root = dir.path();
    let folder = root.join("matter");
    let (tx, rx) = mpsc::channel::<(u32, MatterReply, Option<String>)>();
    let worker = MatterWorker::<u32>::start(
        (MatterId::new(v7(2)).unwrap(), clock()),
        matter_settings(&root.join("data")),
        Box::new(move |tag, reply| {
            let name = std::thread::current().name().map(str::to_owned);
            tx.send((tag, reply, name)).unwrap();
        }),
    )
    .unwrap();
    let at = Timestamp::new(1_790_000_000_000).unwrap();
    let root_checkpoint = CheckpointId::new(v7(1)).unwrap();
    worker
        .send(
            MatterJob::Create {
                new: NewMatter {
                    id: MatterId::new(v7(2)).unwrap(),
                    folder: folder.clone(),
                    created_at: at,
                    marker: DEFAULT_MARKER,
                    checkpoint: root_checkpoint,
                },
                check: CheckSource::Windows,
                seed: &[],
            },
            1,
        )
        .unwrap();
    let meta = |n| TurnMeta {
        checkpoint: CheckpointId::new(v7(n)).unwrap(),
        thread: ThreadId::new(v7(10)).unwrap(),
        turn: TurnId::new(v7(11)).unwrap(),
        at,
    };
    worker.send(MatterJob::before_turn(meta(3)), 2).unwrap();

    let (tag, reply, name) = rx.recv().unwrap();
    assert_eq!((tag, name.as_deref()), (1, Some("clauseo-matter")));
    assert!(matches!(reply, MatterReply::Created(Ok(_))), "{reply:?}");
    let (tag, reply, _) = rx.recv().unwrap();
    assert_eq!(tag, 2);
    let MatterReply::BeforeTurn(Ok(before)) = reply else {
        panic!("{reply:?}")
    };
    // Nothing changed since the import checkpoint; the reply carries its timeline entry.
    assert_eq!(
        before.checkpoint.outcome,
        CheckpointOutcome::Reused(root_checkpoint)
    );
    let entry = before.reused.and_then(|reused| reused.entry).unwrap();
    assert_eq!(entry.kind, clauseo_protocol::CheckpointKind::Import);

    // The turn writes a file no tool call named.
    write::write_file(&folder.join("notes.txt"), b"Alpha\n").unwrap();
    worker
        .send(
            MatterJob::AfterTurn {
                meta: meta(4),
                tool_paths: TurnPaths::default(),
                before: Some(root_checkpoint),
                overlap: None,
            },
            3,
        )
        .unwrap();
    let (tag, reply, _) = rx.recv().unwrap();
    assert_eq!(tag, 3);
    let MatterReply::AfterTurn(Ok(after)) = reply else {
        panic!("{reply:?}")
    };
    assert!(after.reused.is_none(), "a new checkpoint was made");
    let after = after.checkpoint;
    assert_eq!(
        after.outcome,
        CheckpointOutcome::Created(meta(4).checkpoint)
    );
    assert_eq!(after.changes.len(), 1);
    assert!(
        after
            .changes
            .iter()
            .all(clauseo_protocol::FileChange::may_include_lawyer_edits)
    );

    // R8 reuses that checkpoint for the next after-turn: the reply has its changes since
    // the import, as if the log had lost it.
    worker
        .send(
            MatterJob::AfterTurn {
                meta: meta(5),
                tool_paths: TurnPaths::default(),
                before: Some(root_checkpoint),
                overlap: None,
            },
            4,
        )
        .unwrap();
    let (_, reply, _) = rx.recv().unwrap();
    let MatterReply::AfterTurn(Ok(again)) = reply else {
        panic!("{reply:?}")
    };
    let reused = again.reused.unwrap();
    assert_eq!(reused.entry.map(|entry| entry.id), Some(meta(4).checkpoint));
    let paths: Vec<_> = reused.changes.iter().map(|c| c.path().as_str()).collect();
    assert_eq!(paths, ["notes.txt"]);

    beside_reuse_adds_nothing(&worker, &rx, root_checkpoint, (meta(6), meta(4).checkpoint));

    worker.stop().unwrap();
}

#[test]
fn a_listing_says_where_the_folder_lives_from_the_matter_thread() {
    let dir = TempDir::new("papers-place");
    let root = dir.path();
    let folder = root.join("matter");
    let brief = folder.join("brief.txt");
    let (tx, rx) = mpsc::channel::<(MatterReply, Option<String>)>();
    let worker = MatterWorker::<u32>::start(
        (MatterId::new(v7(2)).unwrap(), clock()),
        matter_settings(&root.join("data")),
        Box::new(move |_tag, reply| {
            let name = std::thread::current().name().map(str::to_owned);
            tx.send((reply, name)).unwrap();
        }),
    )
    .unwrap();
    let create = MatterJob::Create {
        new: NewMatter {
            id: MatterId::new(v7(2)).unwrap(),
            folder,
            created_at: Timestamp::new(1_790_000_000_000).unwrap(),
            marker: DEFAULT_MARKER,
            checkpoint: CheckpointId::new(v7(1)).unwrap(),
        },
        check: CheckSource::Windows,
        seed: &[],
    };
    worker.send(create, 1).unwrap();
    let (created, _) = rx.recv().unwrap();
    assert!(
        matches!(created, MatterReply::Created(Ok(_))),
        "{created:?}"
    );
    // Saved after the import, so the listing finds it in the folder as it is now.
    write::write_file(&brief, b"Clause 4\n").unwrap();
    worker.send(MatterJob::ListPapers { limit: 10 }, 2).unwrap();
    // The place is asked beside the listing, on the matter's thread (it stats the folder, so
    // never on the actor): a temp folder no cloud service syncs is local.
    let (listed, name) = rx.recv().unwrap();
    assert_eq!(name.as_deref(), Some("clauseo-matter"));
    let MatterReply::Papers(Ok((papers, place))) = listed else {
        panic!("{listed:?}")
    };
    assert_eq!(place, Place::Local);
    let paths: Vec<&str> = papers.papers.iter().map(|p| p.path.as_str()).collect();
    assert_eq!(paths, ["brief.txt"]);
    worker.stop().unwrap();
}

#[test]
fn a_job_before_any_matter_is_an_internal_error() {
    let (tx, rx) = mpsc::channel();
    let root = std::env::temp_dir();
    let worker = MatterWorker::<()>::start(
        (MatterId::new(v7(2)).unwrap(), clock()),
        matter_settings(&root),
        Box::new(move |(), reply| tx.send(reply).unwrap()),
    )
    .unwrap();
    worker
        .send(
            MatterJob::before_turn(TurnMeta {
                checkpoint: CheckpointId::new(v7(1)).unwrap(),
                thread: ThreadId::new(v7(2)).unwrap(),
                turn: TurnId::new(v7(3)).unwrap(),
                at: Timestamp::new(1_790_000_000_000).unwrap(),
            }),
            (),
        )
        .unwrap();
    let reply = rx.recv().unwrap();
    assert!(
        matches!(
            reply,
            MatterReply::BeforeTurn(Err(crate::error::Error::Internal(_)))
        ),
        "{reply:?}"
    );
    worker.stop().unwrap();
}

/// A worker whose replies come back on the returned channel.
fn worker(root: &std::path::Path) -> (MatterWorker<u32>, mpsc::Receiver<MatterReply>) {
    let (tx, rx) = mpsc::channel::<MatterReply>();
    let worker = MatterWorker::<u32>::start(
        (MatterId::new(v7(2)).unwrap(), clock()),
        matter_settings(&root.join("data")),
        Box::new(move |_tag, reply| tx.send(reply).unwrap()),
    )
    .unwrap();
    (worker, rx)
}

/// `Open` of `id` in `folder`, with a relink and an empty registry.
fn open_with_relink(id: MatterId, folder: &std::path::Path, at: Timestamp) -> MatterJob {
    MatterJob::Open {
        id,
        folder: folder.to_owned(),
        relink: Some(Box::new(Relink {
            created_at: at,
            registry: Registry {
                refused: Vec::new(),
                others: Vec::new(),
            },
        })),
    }
}

#[test]
fn the_first_open_spends_the_relink_whatever_it_finds() {
    let dir = TempDir::new("relink-spent");
    let root = dir.path();
    let folder = root.join("matter");
    let away = root.join("away");
    let marker = folder.join(".clauseo/matter.json");
    let at = Timestamp::new(1_790_000_000_000).unwrap();
    let id = MatterId::new(v7(2)).unwrap();
    let (made, replies) = worker(root);
    let new = NewMatter {
        id,
        folder: folder.clone(),
        created_at: at,
        marker: DEFAULT_MARKER,
        checkpoint: CheckpointId::new(v7(1)).unwrap(),
    };
    made.send(
        MatterJob::Create {
            new,
            check: CheckSource::Windows,
            seed: &[],
        },
        0,
    )
    .unwrap();
    assert!(matches!(
        replies.recv().unwrap(),
        MatterReply::Created(Ok(_))
    ));
    made.stop().unwrap();

    // A deleted marker in the recorded folder is written again by the first open.
    write::remove_file(&marker).unwrap();
    let (relinks, replies) = worker(root);
    relinks.send(open_with_relink(id, &folder, at), 0).unwrap();
    let reply = replies.recv().unwrap();
    assert!(matches!(reply, MatterReply::Opened(Ok(_))), "{reply:?}");
    assert!(marker.exists());
    relinks.stop().unwrap();

    // A first open that finds no folder spends it: when the folder comes back without its
    // marker, a later open does not write one.
    write::rename(&folder, &away).unwrap();
    let (spent, replies) = worker(root);
    spent.send(open_with_relink(id, &folder, at), 0).unwrap();
    let reply = replies.recv().unwrap();
    let MatterReply::Opened(Err(error)) = reply else {
        panic!("{reply:?}")
    };
    assert_eq!(
        error.code(),
        clauseo_protocol::ErrorCode::MatterFolderMissing
    );
    write::rename(&away, &folder).unwrap();
    write::remove_file(&marker).unwrap();
    let meta = TurnMeta {
        checkpoint: CheckpointId::new(v7(3)).unwrap(),
        thread: ThreadId::new(v7(10)).unwrap(),
        turn: TurnId::new(v7(11)).unwrap(),
        at,
    };
    spent.send(MatterJob::before_turn(meta), 0).unwrap();
    let reply = replies.recv().unwrap();
    let MatterReply::BeforeTurn(Err(error)) = reply else {
        panic!("{reply:?}")
    };
    // The folder is back, without its marker: not a matter's folder, not a missing one.
    assert_eq!(
        error.code(),
        clauseo_protocol::ErrorCode::MatterFolderNotAMatter
    );
    assert!(!marker.exists(), "a later open wrote matter.json");
    spent.stop().unwrap();
}

/// An `Outside` place that resolves into the matter on the disk (through a symlink to it, with
/// `..`, a file the turn created) counts as the matter path it names; one that lies elsewhere,
/// or does not resolve, does not.
#[cfg(unix)]
#[test]
fn tool_paths_resolve_outside_spellings_into_the_matter() {
    use super::tool_paths;
    use crate::sent::Places;
    use clauseo_protocol::MatterPath;
    use std::path::PathBuf;

    let dir = TempDir::new("tool-paths");
    let root = dir.path();
    let real = root.join("real");
    write::create_dir_all(&real.join("notes")).unwrap();
    write::write_file(&real.join("brief.txt"), b"Clause 4\n").unwrap();
    write::write_file(&root.join("elsewhere.txt"), b"x\n").unwrap();
    let link = root.join("link");
    write::symlink(&real, &link).unwrap();
    let matter = |path: &str| MatterPath::new(path).unwrap();
    let text = |path: PathBuf| path.display().to_string();
    let paths = TurnPaths::edited(Places {
        inside: [matter("kept.txt")].into(),
        outside: [
            text(link.join("brief.txt")),
            text(real.join("..").join("real").join("notes").join("new.txt")),
            "../real/brief.txt".to_owned(),
            text(root.join("elsewhere.txt")),
            text(root.join("gone").join("a.txt")),
        ]
        .into(),
    });
    // The matter folder as the lawyer picked it, through the link.
    let found = tool_paths(&link, &paths);
    assert_eq!(
        found,
        [
            matter("brief.txt"),
            matter("kept.txt"),
            matter("notes/new.txt")
        ]
        .into()
    );
}

/// The worker's open removes a crash's temp file on every OS, and leaves a lawyer's `.tmp` file;
/// it puts back a crashed rewrite's backup on Windows, the one OS that makes them, and elsewhere
/// leaves it where it is.
#[test]
fn the_worker_open_sweeps_temps_and_puts_back_backups_on_windows_alone() {
    let dir = TempDir::new("worker-backups");
    let root = dir.path();
    let folder = root.join("matter");
    let lease = folder.join("Lease.docx");
    let backup = folder.join("Lease.docx.clauseo-0.orig.tmp");
    let at = Timestamp::new(1_790_000_000_000).unwrap();
    let id = MatterId::new(v7(2)).unwrap();
    let (made, replies) = worker(root);
    let new = NewMatter {
        id,
        folder: folder.clone(),
        created_at: at,
        marker: DEFAULT_MARKER,
        checkpoint: CheckpointId::new(v7(1)).unwrap(),
    };
    let check = CheckSource::Windows;
    made.send(
        MatterJob::Create {
            new,
            check,
            seed: &[],
        },
        0,
    )
    .unwrap();
    assert!(matches!(
        replies.recv().unwrap(),
        MatterReply::Created(Ok(_))
    ));
    write::write_file(&lease, b"old").unwrap();
    let meta = TurnMeta {
        checkpoint: CheckpointId::new(v7(3)).unwrap(),
        thread: ThreadId::new(v7(10)).unwrap(),
        turn: TurnId::new(v7(11)).unwrap(),
        at,
    };
    made.send(MatterJob::before_turn(meta), 0).unwrap();
    let reply = replies.recv().unwrap();
    assert!(matches!(reply, MatterReply::BeforeTurn(Ok(_))), "{reply:?}");
    made.stop().unwrap();

    write::rename(&lease, &backup).unwrap();
    let temp = folder.join(".clauseo-0.tmp");
    let lawyers = folder.join("notes.tmp");
    write::write_file(&temp, b"part").unwrap();
    write::write_file(&lawyers, b"mine").unwrap();
    let (opened, replies) = worker(root);
    let job = MatterJob::Open {
        id,
        folder,
        relink: None,
    };
    opened.send(job, 0).unwrap();
    let reply = replies.recv().unwrap();
    assert!(matches!(reply, MatterReply::Opened(Ok(_))), "{reply:?}");
    assert_eq!(lease.exists(), cfg!(windows));
    assert_eq!(backup.exists(), !cfg!(windows));
    assert!(!temp.exists());
    assert_eq!(std::fs::read(&lawyers).unwrap(), b"mine");
    opened.stop().unwrap();
}
