//! "Bring over from other apps" (decision record 0066): what a lawyer kept in `ChatGPT`, Claude,
//! Claude Code and Codex, brought into Clauseo. Tools reuse `McpCommand::Import`; skills reuse
//! `PreviewSkill` with [`SkillFrom::App`](crate::SkillFrom::App) and `AddSkills`. Old chats come
//! here: `HostQuery::OtherApps` says what this computer holds, `HostQuery::PreviewChats` lists
//! the chats of an export or an app's files under a token, and `HostCommand::ImportChats`
//! writes the picked ones as documents into a matter.
//!
//! View types: the app and the host ship together, so every enum here is closed (decision
//! record 0002).

use serde::{Deserialize, Serialize};

use crate::{Error, MatterId, Timestamp};

/// The most chats one preview lists; `ChatPreview::Found::more` counts the rest.
pub const CHATS_SHOWN_MAX: usize = 20_000;

/// The most keys one `ImportChats` names.
const PICK_MAX: usize = CHATS_SHOWN_MAX;

/// The most bytes of a chat's key or a preview's token.
pub const CHAT_KEY_MAX: usize = 300;

/// An app whose old chats can be brought over.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum ChatApp {
    /// `ChatGPT`, from its data export (a zip the lawyer picks).
    Chatgpt,
    /// Claude (claude.ai and its apps), from its data export.
    Claude,
    /// Claude Code, from its session files on this computer.
    ClaudeCode,
    /// Codex, from its session files on this computer.
    Codex,
}

/// An app whose skills on this computer can be brought over (`SkillFrom::App`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum SkillApp {
    /// Claude Code: `~/.claude/skills`, its `synced/` and its plugins' skills.
    ClaudeCode,
    /// Codex: `~/.agents/skills` and `~/.codex/skills`, less Codex's own built-in ones.
    Codex,
}

/// Where `PreviewChats` reads. JSON: `{"export": "<the path pick_skill returned>"}` or
/// `{"app": "codex"}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum ChatsFrom {
    /// A `ChatGPT` or Claude data export the lawyer picked: a `.zip`, the folder it unzipped
    /// to, or a `conversations.json`, as `pick_skill` (export) returned it.
    Export(String),
    /// An app's own session files on this computer: `claude_code` or `codex` (an export's
    /// app is refused, `command.invalid`).
    App(ChatApp),
}

/// `OtherApps`' answer: what this computer holds of each app, counted without reading a
/// chat, and the matter imported chats went into before.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct OtherAppsFound {
    /// Codex's session files.
    pub codex_chats: u32,
    /// Claude Code's session files.
    pub claude_code_chats: u32,
    /// Codex's skills (folders holding a `SKILL.md`), Codex's own built-in ones left out.
    pub codex_skills: u32,
    /// Claude Code's skills, its plugins' included.
    pub claude_code_skills: u32,
    /// The matter imported chats went into before: the first matter Clauseo knows whose
    /// folder records documents brought over. Left out when there is none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub into: Option<ChatsMatter>,
    /// Where a new matter goes when none is named: the default location, as the lawyer reads
    /// it (`~/Documents/Clauseo`). Left out when there is none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub new_matter_place: Option<String>,
}

/// A matter imported chats go into.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ChatsMatter {
    /// The matter.
    pub matter: MatterId,
    /// Its name.
    pub name: String,
    /// Its folder, as the lawyer reads it (`~/Documents/Clauseo/Imported chats`).
    pub folder: String,
}

/// `PreviewChats`' answer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum ChatPreview {
    /// The chats found, under a token `ImportChats` names (it lasts 30 minutes): those not
    /// brought over into the matter yet first, then the newest, so a second preview after an
    /// import lists the chats the first left out.
    Found {
        /// The preview's token.
        token: String,
        /// At most [`CHATS_SHOWN_MAX`] chats.
        chats: Vec<ChatRow>,
        /// Chats past [`CHATS_SHOWN_MAX`], not listed; with an app's chats, also its session
        /// files past the most one preview reads.
        more: u32,
        /// Chats left out: too big to read, in a shape Clauseo does not know, with no words
        /// left once tools' traffic is dropped, or with an id too long to name.
        left_out: u32,
    },
    /// Nothing to list, and why.
    Refused {
        /// Why.
        why: ChatsRefusal,
    },
}

/// Why a preview lists no chats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum ChatsRefusal {
    /// The file or folder holds no conversations file, or the app's folder no chat.
    NothingFound,
    /// Not a zip, or a zip cut short or damaged (a download that stopped early).
    Damaged,
    /// A zip with a name that would land outside its folder, an encrypted entry or a link:
    /// nothing in it was read.
    Unsafe,
    /// Past a size cap: too many entries in the zip, or a conversations file too big.
    TooBig,
    /// Conversations in a shape Clauseo does not know.
    UnknownShape,
}

/// One chat a preview lists.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ChatRow {
    /// Its stable key (`chatgpt:<id>`): `ImportChats` picks by it.
    pub key: String,
    /// Where it comes from.
    pub app: ChatApp,
    /// Its title, on one line.
    pub title: String,
    /// When it started (or last changed, when the app kept no start). Left out when unknown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started: Option<Timestamp>,
    /// How many messages the document keeps.
    pub messages: u32,
    /// Its document is in the matter imported chats went into: importing again skips it.
    pub imported: bool,
}

/// Which chats `ImportChats` writes. JSON: `"all"` or `{"keys": ["chatgpt:1", ...]}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum ChatPick {
    /// Every chat the preview listed.
    All,
    /// These, by key.
    Keys(Vec<String>),
}

/// Write picked chats of a preview as documents into a matter: one Markdown document each, in
/// a folder named for its app, never over a file; a chat brought over before (by its key) is
/// skipped. Off the host thread; on the matter's writer. Answers `ChatsImported`. Refused with
/// `chats.preview_expired` for a token unknown or over 30 minutes old, `matter.turn_running`
/// while a turn, an undo or a restore runs or waits in the matter, `command.unknown_matter`,
/// `matter.folder_missing`, and `matter.bring_in_failed` when a write fails part way.
/// JSON: `{"import_chats": {"token": "..", "pick": "all", "matter": ".."}}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ImportChats {
    /// The preview's token.
    pub token: String,
    /// The chats.
    pub pick: ChatPick,
    /// The matter they go into.
    pub matter: MatterId,
}

impl ImportChats {
    /// The shape: a token of 1 to 300 bytes; with keys, 1 to [`CHATS_SHOWN_MAX`] of 1 to 300
    /// bytes each. Whether the preview holds them is the host's to check.
    pub(crate) fn check(&self) -> Result<(), Error> {
        let bad = |rule| {
            Err(Error::Format {
                kind: "ImportChats",
                rule,
            })
        };
        if self.token.is_empty() || self.token.len() > CHAT_KEY_MAX {
            return bad("the token is 1 to 300 bytes");
        }
        if let ChatPick::Keys(keys) = &self.pick {
            if keys.is_empty() || keys.len() > PICK_MAX {
                return bad("keys names 1 to 20000 chats");
            }
            if keys
                .iter()
                .any(|key| key.is_empty() || key.len() > CHAT_KEY_MAX)
            {
                return bad("each key is 1 to 300 bytes");
            }
        }
        Ok(())
    }
}

/// `ImportChats`' outcome.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ChatsImported {
    /// Documents written.
    pub written: u32,
    /// Picked chats skipped: brought over before.
    pub already: u32,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn import(token: &str, pick: ChatPick) -> ImportChats {
        ImportChats {
            token: token.to_owned(),
            pick,
            matter: serde_json::from_str("\"0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b\"").unwrap(),
        }
    }

    #[test]
    fn an_import_names_a_token_and_a_bounded_pick() {
        assert!(import("t", ChatPick::All).check().is_ok());
        assert!(import("", ChatPick::All).check().is_err());
        assert!(import("t", ChatPick::Keys(Vec::new())).check().is_err());
        let long = "k".repeat(CHAT_KEY_MAX + 1);
        assert!(import("t", ChatPick::Keys(vec![long])).check().is_err());
        let json = r#"{"token":"t","pick":{"keys":["chatgpt:1"]},"matter":"0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"}"#;
        let parsed: ImportChats = serde_json::from_str(json).unwrap();
        assert_eq!(parsed.pick, ChatPick::Keys(vec!["chatgpt:1".to_owned()]));
    }
}
