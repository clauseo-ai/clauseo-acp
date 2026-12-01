//! `CreateMatter` with `MatterSource::Sample` over the wire (first start's "Try the sample
//! matter"): a new folder in the default location, named as the matter, holding the sample's
//! fourteen papers byte for byte, made into a matter at once; a second one of the same name is
//! refused and leaves the first as it was; a plain default-location create gets none of them; and
//! a sample asked for while the Documents lookup is still out waits for it and still gets them.

use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

use clauseo_protocol::{
    CommandEnvelope, CommandOutcome, FolderState, HostCommand, HostError, MatterId, MatterSource,
    Title,
};
use clauseo_settings::Locations;
use futures::channel::oneshot;

use crate::matters::{created, summary};
use crate::support::{Dir, Running, WATCHDOG, command_id};

/// The papers the host carries (`crates/host/sample`), each name with its bytes.
fn shipped() -> Vec<(String, Vec<u8>)> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("sample");
    let mut papers: Vec<_> = std::fs::read_dir(dir)
        .unwrap()
        .map(|entry| {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_string_lossy().into_owned();
            (name, std::fs::read(path).unwrap())
        })
        .collect();
    papers.sort();
    papers
}

/// The files in `folder`, leaving Clauseo's own `.clauseo`, each name with its bytes.
fn papers_in(folder: &Path) -> Vec<(String, Vec<u8>)> {
    let mut papers: Vec<_> = std::fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|path| path.file_name().is_some_and(|name| name != ".clauseo"))
        .map(|path| {
            let name = path.file_name().unwrap().to_string_lossy().into_owned();
            (name, std::fs::read(path).unwrap())
        })
        .collect();
    papers.sort();
    papers
}

fn command(name: &str, source: MatterSource) -> HostCommand {
    HostCommand::CreateMatter {
        name: Title::new(name).unwrap(),
        source,
        client: None,
        next_date: None,
    }
}

fn create(host: &Running, name: &str, source: MatterSource) -> Result<CommandOutcome, HostError> {
    host.dispatch(command(name, source))
}

/// A create sent on a thread of its own, under a fresh id: the receiver hears its answer.
fn send(
    host: &Running,
    name: &str,
    source: MatterSource,
) -> mpsc::Receiver<Result<CommandOutcome, HostError>> {
    let handle = host.handle.clone();
    let envelope = CommandEnvelope {
        command_id: command_id(),
        command: command(name, source),
    };
    let (told, answer) = mpsc::channel();
    std::thread::spawn(move || {
        let _gone = told.send(futures::executor::block_on(handle.dispatch(envelope)));
    });
    answer
}

/// The host, its default location set to a fresh `Matters` folder.
fn host_with_location(dir: &Dir) -> (Running, std::path::PathBuf) {
    let host = dir.start(0);
    let folder = dir.folder("Matters", &[]);
    let folder_ref = host.folder_ref(&folder);
    assert_eq!(
        host.ok(HostCommand::SetDefaultLocation { folder: folder_ref }),
        CommandOutcome::Done
    );
    (host, folder)
}

const NAME: &str = "Raghavan v. Navkiran Health (sample)";

#[test]
fn a_sample_is_a_new_matter_whose_folder_holds_the_sample_papers() {
    let dir = Dir::new("sample_matter", &[]);
    let (host, location) = host_with_location(&dir);
    let matter: MatterId = created(create(&host, NAME, MatterSource::Sample));
    let folder = location.join(NAME);
    let papers = papers_in(&folder);
    assert_eq!(papers.len(), 14);
    assert_eq!(
        papers,
        shipped(),
        "the new folder holds the shipped papers byte for byte"
    );
    assert!(folder.join(".clauseo").join("matter.json").is_file());
    assert_eq!(summary(&host, matter).folder_state, FolderState::Found);
    host.shutdown();
}

#[test]
fn a_second_sample_of_the_same_name_is_refused_and_the_first_stays() {
    let dir = Dir::new("sample_matter_twice", &[]);
    let (host, location) = host_with_location(&dir);
    created(create(&host, NAME, MatterSource::Sample));
    let folder = location.join(NAME);
    crate::write::write(&folder.join("my note.txt"), b"mine");
    let again = create(&host, NAME, MatterSource::Sample);
    assert!(
        again.is_err(),
        "a second sample over the first answered {again:?}"
    );
    assert_eq!(
        papers_in(&folder).len(),
        15,
        "the first sample and the lawyer's note stay"
    );
    host.shutdown();
}

#[test]
fn a_default_location_create_takes_none_of_the_sample() {
    let dir = Dir::new("sample_not_default", &[]);
    let (host, location) = host_with_location(&dir);
    created(create(&host, "Acme", MatterSource::DefaultLocation));
    assert_eq!(papers_in(&location.join("Acme")), Vec::new());
    host.shutdown();
}

/// The Documents lookup is still out when the sample is asked for (`documents.rs` holds the
/// create and replays it once the lookup answers): the sample waits, then lands in the folder the
/// answer names with every paper, byte for byte; a plain create held beside it gets none.
#[test]
fn a_sample_asked_for_before_documents_answers_still_gets_its_papers() {
    let dir = Dir::new("sample_documents_later", &[]);
    let (answer, later) = oneshot::channel();
    let home = dir.home().to_owned();
    let host = dir.start_without_documents_then(0, move |config| {
        config
            .with_home_folder(Some(home))
            .with_documents_later(later)
    });
    let sample = send(&host, NAME, MatterSource::Sample);
    let plain = send(&host, "Acme", MatterSource::DefaultLocation);
    let still = Duration::from_millis(100);
    assert!(
        sample.recv_timeout(still).is_err(),
        "the sample answered before Documents"
    );
    assert!(
        plain.recv_timeout(still).is_err(),
        "the plain create answered before Documents"
    );
    answer.send(Locations::under_home(dir.home())).unwrap();
    let matter: MatterId = created(sample.recv_timeout(WATCHDOG).expect("no answer"));
    created(plain.recv_timeout(WATCHDOG).expect("no answer"));
    let base = dir.home().join("Documents").join("Clauseo");
    assert_eq!(
        papers_in(&base.join(NAME)),
        shipped(),
        "the held sample's folder holds the shipped papers byte for byte"
    );
    assert_eq!(papers_in(&base.join("Acme")), Vec::new());
    assert_eq!(summary(&host, matter).folder_state, FolderState::Found);
    host.shutdown();
}

/// Word and Excel say a file has unreadable content and offer to repair it when its
/// `docProps/app.xml` has an empty `AppVersion` (run 4: the sample's instruction note). Each
/// Office paper the host carries names its application and a version of the form `14.0000`.
#[test]
fn each_office_paper_names_its_application_and_a_version_word_accepts() {
    let mut checked = 0;
    for (name, bytes) in shipped() {
        let office = Path::new(&name).extension().is_some_and(|ext| {
            ext.eq_ignore_ascii_case("docx") || ext.eq_ignore_ascii_case("xlsx")
        });
        if !office {
            continue;
        }
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
        let mut app = String::new();
        std::io::Read::read_to_string(&mut zip.by_name("docProps/app.xml").unwrap(), &mut app)
            .unwrap();
        let inner = |tag: &str| {
            let open = format!("<{tag}>");
            let start = app.find(&open).map(|at| at + open.len());
            let end = app.find(&format!("</{tag}>"));
            start
                .zip(end)
                .map(|(start, end)| app[start..end].to_owned())
        };
        let application = inner("Application").unwrap_or_default();
        assert!(!application.trim().is_empty(), "{name}: no Application");
        let version = inner("AppVersion").unwrap_or_default();
        let (major, minor) = version.split_once('.').unwrap_or_default();
        assert!(
            major.len() == 2
                && minor.len() == 4
                && major
                    .chars()
                    .chain(minor.chars())
                    .all(|c| c.is_ascii_digit()),
            "{name}: AppVersion {version:?} is not of the form 14.0000"
        );
        checked += 1;
    }
    assert_eq!(
        checked, 3,
        "the sample has two Word papers and one Excel paper"
    );
}
