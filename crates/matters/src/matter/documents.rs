//! [`Matter::added_keys`] and [`Matter::add_documents`]: new documents Clauseo writes on the
//! lawyer's own action (`crate::documents`), apart from `matter.rs` to keep that file under the
//! size limit.

use std::collections::BTreeSet;

use clauseo_protocol::MatterPath;

use super::Matter;
use crate::{Error, NewDocument};

#[expect(
    clippy::multiple_inherent_impl,
    reason = "matter.rs is at its size limit; the documents' writes live in their own file"
)]
impl Matter {
    /// The keys of the documents [`Matter::add_documents`] wrote that are still where it put
    /// them, after recording any a write cut short left pending (found by their identity), once
    /// the marker, read through the folder the write uses, names this matter.
    /// [`Error::BringInFailed`] when Clauseo's record does not read or write.
    pub fn added_keys(&mut self) -> Result<BTreeSet<String>, Error> {
        crate::documents::settle(&self.folder, self.id)
    }

    /// Writes new documents into the folder, never over a file, skipping each key written
    /// before, after checking the marker through the same opened folder; answers the paths
    /// written. Takes no checkpoint: the
    /// next one records them as the lawyer's change. [`Error::BringInFailed`] when a write
    /// fails part way, naming the documents placed before it.
    pub fn add_documents(&mut self, docs: &[NewDocument]) -> Result<Vec<MatterPath>, Error> {
        crate::documents::add(&self.folder, self.id, docs)
    }
}
