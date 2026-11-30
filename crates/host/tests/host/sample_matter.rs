//! `CreateMatter` with `MatterSource::Sample` over the wire (first start's "Try the sample
//! matter"): a new folder in the default location, named as the matter, holding the sample's
//! fourteen papers byte for byte, made into a matter at once; a second one of the same name is
//! refused and leaves the first as it was; and a plain default-location create gets none of them.

use std::path::Path;

use clauseo_protocol::{CommandOutcome, FolderState, HostCommand, MatterId, MatterSource, Title};

use crate::matters::{created, summary};
use crate::support::{Dir, Running};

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

fn create(
    host: &Running,
    name: &str,
    source: MatterSource,
) -> Result<CommandOutcome, clauseo_protocol::HostError> {
    host.dispatch(HostCommand::CreateMatter {
        name: Title::new(name).unwrap(),
        source,
        client: None,
        next_date: None,
    })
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
