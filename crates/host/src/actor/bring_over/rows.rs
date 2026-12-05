//! A preview's rows, bounded while the source is read: at most [`CHATS_SHOWN_MAX`] kept, the
//! chats not brought over yet first, then the newest, so a second preview after an import
//! reaches the chats the first one left out. Memory holds at most twice the list; a key past
//! [`CHAT_KEY_MAX`] bytes (one `ImportChats` could not name) is left out and counted.

use std::cmp::Reverse;
use std::collections::HashSet;

use clauseo_chat_import::Chat;
use clauseo_protocol::{CHAT_KEY_MAX, CHATS_SHOWN_MAX, ChatRow, Timestamp};

use super::wire_app;

/// The rows kept so far, and what was counted.
#[derive(Debug)]
pub(super) struct Rows {
    kept: Vec<ChatRow>,
    max: usize,
    /// Chats read and listed or still listable.
    read: usize,
    /// Rows dropped as a second copy of a key kept.
    twins: usize,
    /// Chats whose key is too long to name.
    long: u64,
    /// Session files never read: past the pages a preview reads.
    unread: usize,
}

impl Rows {
    pub(super) fn new() -> Self {
        Self::within(CHATS_SHOWN_MAX)
    }

    /// Rows that keep at most `max`.
    pub(super) fn within(max: usize) -> Self {
        Self {
            kept: Vec::new(),
            max,
            read: 0,
            twins: 0,
            long: 0,
            unread: 0,
        }
    }

    /// Adds `chat`'s row; `imported` when the matter holds it.
    pub(super) fn add(&mut self, chat: Chat, imported: &dyn Fn(&str) -> bool) {
        let key = chat.key();
        if key.len() > CHAT_KEY_MAX {
            self.long += 1;
            return;
        }
        let started = chat.created_ms.or(chat.updated_ms);
        self.kept.push(ChatRow {
            imported: imported(&key),
            key,
            app: wire_app(chat.app),
            title: chat.title,
            started: started.and_then(|ms| Timestamp::new(ms).ok()),
            messages: u32::try_from(chat.messages.len()).unwrap_or(u32::MAX),
        });
        self.read += 1;
        if self.kept.len() >= self.max.saturating_mul(2).max(1) {
            self.trim();
        }
    }

    /// Whether the list holds as many chats not brought over yet as it shows, one row a key:
    /// reading on could only add rows ranked after them. Trims (and so dedupes) first, so a key
    /// read twice counts once.
    pub(super) fn full(&mut self) -> bool {
        self.trim();
        self.kept.iter().filter(|row| !row.imported).count() >= self.max
    }

    /// Counts `files` never read toward `more`.
    pub(super) fn unread(&mut self, files: usize) {
        self.unread = self.unread.saturating_add(files);
    }

    /// Keeps the first `max` by rank, one row a key.
    fn trim(&mut self) {
        self.kept.sort_by(|a, b| {
            (a.imported, Reverse(a.started), &a.key).cmp(&(b.imported, Reverse(b.started), &b.key))
        });
        let mut seen: HashSet<String> = HashSet::with_capacity(self.kept.len());
        let before = self.kept.len();
        self.kept.retain(|row| seen.insert(row.key.clone()));
        self.twins += before - self.kept.len();
        self.kept.truncate(self.max);
    }

    /// The rows, ranked; how many chats were read past them (a chat listed twice whose copies
    /// left the list apart counts twice) plus the files never read; and how many keys were too
    /// long to list.
    pub(super) fn finish(mut self) -> (Vec<ChatRow>, usize, u64) {
        self.trim();
        let more = self.read.saturating_sub(self.kept.len() + self.twins);
        (self.kept, more.saturating_add(self.unread), self.long)
    }
}

#[cfg(test)]
mod tests {
    use clauseo_chat_import::App;

    use super::*;

    fn chat(id: &str, ms: i64) -> Chat {
        Chat {
            app: App::Claude,
            id: id.to_owned(),
            title: id.to_owned(),
            created_ms: Some(ms),
            updated_ms: None,
            messages: Vec::new(),
        }
    }

    #[test]
    fn a_key_read_again_never_makes_the_list_full() {
        let mut rows = Rows::within(2);
        for _ in 0..3 {
            rows.add(chat("a", 1), &|_| false);
        }
        assert!(!rows.full(), "one chat, read three times, is one row");
        rows.add(chat("b", 2), &|_| false);
        assert!(rows.full());
    }

    #[test]
    fn new_chats_come_first_and_the_rest_are_counted_once() {
        let mut rows = Rows::within(2);
        let done = |key: &str| key == "claude:d" || key == "claude:c";
        for (id, ms) in [("a", 1), ("d", 4), ("d", 4), ("b", 2), ("c", 3), ("e", 0)] {
            rows.add(chat(id, ms), &done);
        }
        rows.add(chat(&"x".repeat(CHAT_KEY_MAX), 9), &done);
        let (kept, more, long) = rows.finish();
        let keys: Vec<&str> = kept.iter().map(|r| r.key.as_str()).collect();
        // the newest not brought over first; c and d (newer, but there) wait for room; d's
        // second copy counts once
        assert_eq!((keys, more, long), (vec!["claude:b", "claude:a"], 3, 1));
    }
}
