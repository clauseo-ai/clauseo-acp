//! Ids and the small validated values every other type is built from.
//!
//! Clauseo mints its ids as v7 UUIDs in the host; this crate only checks them. Constructors and
//! `Deserialize` apply the same rules, because the webview is untrusted.

use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};
use uuid::Uuid;

use crate::Error;
use crate::serde_util::{FromStrVisitor, StrictUuid};

/// Parses the 36-character hyphenated UUID text, the one form ids take in text.
pub(crate) fn parse_uuid_text(text: &str, kind: &'static str) -> Result<Uuid, Error> {
    if text.len() != 36 {
        return Err(Error::UuidText { kind });
    }
    Uuid::try_parse(text).ok().ok_or(Error::UuidText { kind })
}

fn check_v7(id: Uuid, kind: &'static str) -> Result<Uuid, Error> {
    if id.get_version_num() == 7 && id.get_variant() == uuid::Variant::RFC4122 {
        Ok(id)
    } else {
        Err(Error::NotV7 {
            kind,
            version: id.get_version_num(),
        })
    }
}

fn check_not_nil(id: Uuid, kind: &'static str) -> Result<Uuid, Error> {
    if id.is_nil() {
        Err(Error::NilUuid { kind })
    } else {
        Ok(id)
    }
}

/// Defines a newtype over [`Uuid`] whose constructor and `Deserialize` check one rule, named
/// in the struct: `v7` (a v7 UUID) or `not_nil` (any UUID but the nil UUID). The rule names
/// both the check and the sentence the docs state, so the two cannot disagree.
macro_rules! uuid_id {
    ($(#[doc = $doc:expr])* pub struct $name:ident(v7);) => {
        uuid_id! { @define $(#[doc = $doc])* $name, check_v7, "It must be a v7 UUID." }
    };
    ($(#[doc = $doc:expr])* pub struct $name:ident(not_nil);) => {
        uuid_id! {
            @define $(#[doc = $doc])* $name, check_not_nil,
            "It may be any UUID except the nil UUID."
        }
    };
    (@define $(#[doc = $doc:expr])* $name:ident, $check:path, $rule:literal) => {
        $(#[doc = $doc])*
        #[doc = ""]
        #[doc = $rule]
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Deserialize)]
        #[serde(try_from = "StrictUuid")]
        #[cfg_attr(feature = "specta", derive(specta::Type), specta(type = String))]
        pub struct $name(Uuid);

        impl $name {
            #[doc = concat!("Wraps `id`. ", $rule)]
            pub fn new(id: Uuid) -> Result<Self, Error> {
                $check(id, stringify!($name)).map(Self)
            }

            /// The UUID inside.
            pub const fn as_uuid(&self) -> Uuid {
                self.0
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                fmt::Display::fmt(&self.0.hyphenated(), f)
            }
        }

        /// uuid's own form: hyphenated text in JSON, 16 bytes in `MessagePack`.
        impl Serialize for $name {
            fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
                self.0.serialize(serializer)
            }
        }

        impl FromStr for $name {
            type Err = Error;

            /// Parses the 36-character hyphenated form and applies `new`'s rule.
            fn from_str(text: &str) -> Result<Self, Error> {
                Self::new(parse_uuid_text(text, stringify!($name))?)
            }
        }

        /// `Deserialize` goes through this: the strict uuid form, then `new`'s rule.
        impl TryFrom<StrictUuid> for $name {
            type Error = Error;

            fn try_from(id: StrictUuid) -> Result<Self, Error> {
                Self::new(id.0)
            }
        }
    };
}

uuid_id! {
    /// One event in the log.
    pub struct EventId(v7);
}
uuid_id! {
    /// A matter: a folder or a scratch space the lawyer works in.
    pub struct MatterId(v7);
}
uuid_id! {
    /// A thread: one conversation with an agent inside a matter.
    pub struct ThreadId(v7);
}
uuid_id! {
    /// A turn: one prompt and everything the agent does to answer it.
    pub struct TurnId(v7);
}
uuid_id! {
    /// A message, the lawyer's or the agent's.
    pub struct MessageId(v7);
}
uuid_id! {
    /// A tool call. Clauseo mints it; the agent's own id is kept as `acp_id`.
    pub struct ToolCallId(v7);
}
uuid_id! {
    /// A helper (a subagent) the lead agent launched. Clauseo mints it; the agent's own id is
    /// kept as `HelperStarted::acp_id`.
    pub struct HelperId(v7);
}
uuid_id! {
    /// A permission request the agent made.
    pub struct PermissionRequestId(v7);
}
uuid_id! {
    /// An elicitation (a form or a link) the agent asked the lawyer to fill in.
    pub struct ElicitationId(v7);
}
uuid_id! {
    /// A checkpoint of a matter's files. The git commit id stays inside `matters` and `store`.
    pub struct CheckpointId(v7);
}
uuid_id! {
    /// One handover of a conversation's earlier items to the agent a thread switched to.
    pub struct HandoffId(v7);
}
uuid_id! {
    /// One version of an interactive view the agent showed the lawyer: new for each version.
    pub struct InteractiveViewId(v7);
}
uuid_id! {
    /// A command, generated by the client that sends it, so a retry can be recognised.
    pub struct CommandId(not_nil);
}
uuid_id! {
    /// An opaque handle the host gives the client for a file; commands never name paths.
    pub struct FileRefId(v7);
}
uuid_id! {
    /// An opaque handle the host gives the client for a folder; commands never name paths.
    pub struct FolderRefId(v7);
}
uuid_id! {
    /// One run of a view; a new epoch tells the client to drop its copy and start again.
    pub struct ViewEpoch(v7);
}
uuid_id! {
    /// One blocked site in one turn: the notice `HostEvent::SiteBlocked` re-sends it with a
    /// higher count when the agent tries the same site again in that turn.
    pub struct BlockedSiteId(v7);
}

/// A 32-byte BLAKE3 digest naming a blob. A human-readable format (JSON) writes its text form, 64
/// lowercase hex characters, and every other format (`MessagePack`) its 32 bytes, so the stored
/// form is 32 bytes and a JSON copy stays readable. Each format decodes only its own form.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
#[cfg_attr(feature = "specta", derive(specta::Type), specta(type = String))]
pub struct BlobHash([u8; 32]);

impl BlobHash {
    /// Wraps a digest. Every 32 bytes are a valid hash.
    pub const fn from_bytes(bytes: [u8; 32]) -> Self {
        Self(bytes)
    }

    /// The digest's bytes.
    pub const fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

impl fmt::Display for BlobHash {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.iter().try_for_each(|byte| write!(f, "{byte:02x}"))
    }
}

pub(crate) fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        _ => None,
    }
}

impl FromStr for BlobHash {
    type Err = Error;

    /// Parses exactly 64 lowercase hex characters.
    fn from_str(text: &str) -> Result<Self, Error> {
        let rule = Error::Format {
            kind: "BlobHash",
            rule: "expected 64 lowercase hex characters",
        };
        let (pairs, rest) = text.as_bytes().as_chunks::<2>();
        if pairs.len() != 32 || !rest.is_empty() {
            return Err(rule);
        }
        let mut bytes = [0u8; 32];
        for (out, &[high, low]) in bytes.iter_mut().zip(pairs) {
            match (hex_value(high), hex_value(low)) {
                (Some(high), Some(low)) => *out = (high << 4) | low,
                _ => return Err(rule),
            }
        }
        Ok(Self(bytes))
    }
}

impl Serialize for BlobHash {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        if serializer.is_human_readable() {
            serializer.collect_str(self)
        } else {
            serializer.serialize_bytes(&self.0)
        }
    }
}

impl<'de> Deserialize<'de> for BlobHash {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        if deserializer.is_human_readable() {
            deserializer.deserialize_str(FromStrVisitor::<Self>::new(
                "a 64-character lowercase hex hash",
            ))
        } else {
            deserializer.deserialize_bytes(DigestBytes)
        }
    }
}

/// The 32 bytes of a digest in a format that is not human-readable. A str is refused, since
/// `deserialize_bytes` gives it only the bytes a binary format holds.
struct DigestBytes;

impl de::Visitor<'_> for DigestBytes {
    type Value = BlobHash;

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("32 bytes")
    }

    fn visit_bytes<E: de::Error>(self, v: &[u8]) -> Result<BlobHash, E> {
        match <[u8; 32]>::try_from(v) {
            Ok(bytes) => Ok(BlobHash::from_bytes(bytes)),
            Err(_) => Err(E::invalid_length(v.len(), &self)),
        }
    }
}

mod strings;
pub use strings::{
    AgentChoiceId, AgentId, AgentSessionId, ContentId, EnvName, MAX_ID_TEXT_BYTES, MatterPath,
    is_windows_reserved_name,
};

#[cfg(test)]
mod tests;
