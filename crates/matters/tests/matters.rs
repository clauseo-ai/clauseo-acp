//! The matters crate through its public interface, in real folders.
//!
//! A test crate root resolves modules beside itself, so each submodule in `matters/` names its
//! path. Each carries `#[cfg(test)]` so clippy treats its helpers as test code.

#[cfg(test)]
#[path = "matters/support.rs"]
mod support;

#[cfg(test)]
#[path = "matters/fixture.rs"]
mod fixture;

#[cfg(test)]
#[path = "matters/scan.rs"]
mod scan;

#[cfg(test)]
#[path = "matters/create.rs"]
mod create;

#[cfg(test)]
#[path = "matters/checkpoint.rs"]
mod checkpoint;

#[cfg(test)]
#[path = "matters/skipped.rs"]
mod skipped;

#[cfg(test)]
#[path = "matters/first_read.rs"]
mod first_read;

#[cfg(test)]
#[path = "matters/carry_forward.rs"]
mod carry_forward;

#[cfg(test)]
#[path = "matters/start_record.rs"]
mod start_record;

#[cfg(test)]
#[path = "matters/undo.rs"]
mod undo;

#[cfg(test)]
#[path = "matters/undo_card.rs"]
mod undo_card;

#[cfg(test)]
#[path = "matters/undo_card_same.rs"]
mod undo_card_same;

#[cfg(test)]
#[path = "matters/own_file.rs"]
mod own_file;

#[cfg(test)]
#[path = "matters/written.rs"]
mod written;

#[cfg(test)]
#[path = "matters/overlap.rs"]
mod overlap;

#[cfg(test)]
#[path = "matters/undo_case.rs"]
mod undo_case;

#[cfg(test)]
#[path = "matters/restore.rs"]
mod restore;

#[cfg(test)]
#[path = "matters/undo_restore.rs"]
mod undo_restore;

#[cfg(test)]
#[path = "matters/replace.rs"]
mod replace;

#[cfg(test)]
#[path = "matters/compare.rs"]
mod compare;

#[cfg(test)]
#[path = "matters/reopen.rs"]
mod reopen;

#[cfg(test)]
#[path = "matters/backups.rs"]
mod backups;

#[cfg(test)]
#[path = "matters/held_open_at.rs"]
mod held_open_at;
#[cfg(test)]
#[path = "matters/owner_file.rs"]
mod owner_file;

#[cfg(test)]
#[path = "matters/locate.rs"]
mod locate;

#[cfg(test)]
#[path = "matters/errors.rs"]
mod errors;

#[cfg(test)]
#[path = "matters/refuse.rs"]
mod refuse;

#[cfg(test)]
#[path = "matters/adopt.rs"]
mod adopt;

#[cfg(test)]
#[path = "matters/undo_corrupt_object.rs"]
mod undo_corrupt_object;

#[cfg(test)]
#[path = "matters/stat_cache_errors.rs"]
mod stat_cache_errors;

#[cfg(test)]
#[path = "matters/messages.rs"]
mod messages;

#[cfg(test)]
#[path = "matters/unreadable.rs"]
mod unreadable;

#[cfg(test)]
#[path = "matters/vanishing.rs"]
mod vanishing;

#[cfg(test)]
#[path = "matters/version_sizes.rs"]
mod version_sizes;

#[cfg(test)]
#[path = "matters/commit_summary.rs"]
mod commit_summary;

#[cfg(test)]
#[path = "matters/failed_publish.rs"]
mod failed_publish;

#[cfg(test)]
#[path = "matters/drive_root.rs"]
mod drive_root;

#[cfg(test)]
#[path = "matters/papers.rs"]
mod papers;

#[cfg(test)]
#[path = "matters/devanagari.rs"]
mod devanagari;

#[cfg(test)]
#[cfg(windows)]
#[path = "matters/word_no_owner.rs"]
mod word_no_owner;

#[cfg(test)]
#[path = "matters/restore_one.rs"]
mod restore_one;

#[cfg(test)]
#[path = "matters/restore_record.rs"]
mod restore_record;

#[cfg(test)]
#[path = "matters/bring_in.rs"]
mod bring_in;

#[cfg(test)]
#[path = "matters/writeback_race.rs"]
mod writeback_race;
