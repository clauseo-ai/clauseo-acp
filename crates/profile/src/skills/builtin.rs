//! The built-in skills: R22's `legal-drafting`, `legal-research` and `matter-brief`, and
//! `skill-writer` (run 4: drafting a skill the lawyer saves), embedded from `assets/skills/` and
//! rendered by [`SkillSource::builtin`] beside R21's `stetdoc`, plus the skills index Codex gets
//! in `developer_instructions` (decision record 0031).
//!
//! The renderer and its cleanup act on [`BUILTIN`] alone: [`sources`] yields those four and no
//! other, and a write touches only the skills it is given, so the `stetdoc` folder, its manifest
//! entry and every other folder stay byte for byte.

use std::path::Path;

use super::{Rendered, SKILL_MD, SkillFile, SkillSource, stetdoc::STETDOC};
use crate::error::ProfileError;
use crate::placeholders::IN_INSTRUCTIONS;

/// The built-in skills, by name: the fixed list the renderer and cleanup act on.
pub const BUILTIN: [&str; 4] = [
    "legal-drafting",
    "legal-research",
    "matter-brief",
    "skill-writer",
];

/// Built-in skills a past Clauseo shipped and this one does not: `write_skills` removes their
/// files and manifest entries ([`super::retire`]). A name goes here when it leaves [`BUILTIN`],
/// and never names `stetdoc` or a current built-in (tested). `interactive-views` was one before
/// it became a guide the host writes only for a session with views on
/// (`instructions::VIEWS_GUIDE`): an installed copy is removed.
pub const RETIRED_BUILTINS: [&str; 1] = ["interactive-views"];

/// Every source file of the four, as `(skill, path, text)`. A test checks that this list is
/// exactly the files under `assets/skills/<name>/`.
pub const ASSETS: [(&str, &str, &str); 5] = [
    (
        "legal-drafting",
        SKILL_MD,
        include_str!("../../assets/skills/legal-drafting/SKILL.md"),
    ),
    (
        "legal-drafting",
        "references/section-checklists.md",
        include_str!("../../assets/skills/legal-drafting/references/section-checklists.md"),
    ),
    (
        "legal-research",
        SKILL_MD,
        include_str!("../../assets/skills/legal-research/SKILL.md"),
    ),
    (
        "matter-brief",
        SKILL_MD,
        include_str!("../../assets/skills/matter-brief/SKILL.md"),
    ),
    (
        "skill-writer",
        SKILL_MD,
        include_str!("../../assets/skills/skill-writer/SKILL.md"),
    ),
];

/// The browser's skill: agent-browser v0.41.1's `skill-data/core/SKILL.md`, trimmed for legal
/// work (Apache-2.0, `LICENSES/Apache-2.0-agent-browser.txt`). Rendered only when the app put
/// the `agent-browser` command on the agents' `PATH` ([`with_tools`]), so a Clauseo without the
/// browser never names it. It is not one of [`BUILTIN`]: like stetdoc's, its folder is left alone
/// by a write that does not carry it.
pub const AGENT_BROWSER: &str = "agent-browser";

/// The browser skill's source text, `assets/skills/agent-browser/SKILL.md`.
pub const AGENT_BROWSER_SKILL: &str = include_str!("../../assets/skills/agent-browser/SKILL.md");

/// The one-line use the Codex index gives each skill Clauseo renders: the four, stetdoc's and
/// the browser's.
const USES: [(&str, &str); 6] = [
    (
        "legal-drafting",
        "drafting or revising a legal document, or marking up a draft",
    ),
    (
        "legal-research",
        "a legal research question, before the first search: when to split it across helpers",
    ),
    (
        "matter-brief",
        "reading and updating the matter brief when work starts and before a turn ends",
    ),
    (
        "skill-writer",
        "when the lawyer asks to write or save a skill, or to turn work into one",
    ),
    (STETDOC, "reading and editing Word files"),
    (
        AGENT_BROWSER,
        "reading or using a web page that needs a real browser",
    ),
];

/// Which skill to follow and what to claim: the one home of the rule both agents get, Codex
/// under its index's heading ([`index_text`]) and Claude in its skills part
/// ([`claude_skills_part`]). The lawyer's skills are the packs: written, suggested or added.
pub const SKILL_RULE: &str = "When a task fits a skill, read it and the references it names \
                              before you start, and follow it. The lawyer's skills come first: \
                              when one fits, read it before Clauseo's, and use Clauseo's only \
                              for what it leaves out. Never say you used a skill you have not \
                              read in this conversation.";

/// The index's heading, before [`SKILL_RULE`].
const INDEX_HEAD: &str = "## Skills\n\nYour skills are files on this computer.";

/// The label over the lawyer's skills in the index, which come first.
pub const LAWYERS_SKILLS: &str = "The lawyer's skills:";

/// The label over Clauseo's skills in the index when the lawyer's are listed above them.
pub const CLAUSEO_SKILLS: &str = "Clauseo's skills:";

/// The source files of `name`, one of [`BUILTIN`], as they are in `assets/skills/<name>/`.
pub fn source_files(name: &str) -> Vec<SkillFile> {
    ASSETS
        .iter()
        .filter(|(skill, _, _)| *skill == name)
        .map(|(_, path, text)| SkillFile {
            path: (*path).to_owned(),
            bytes: text.as_bytes().to_vec(),
        })
        .collect()
}

/// The four as skill sources, in [`BUILTIN`]'s order: each `SKILL.md`'s frontmatter parsed with
/// the crate's parser (`metadata.clauseo` included) and rendered as `name` and `description`
/// alone. Pure. An error is a bug in the shipped text, which the tests catch.
pub fn sources() -> Result<Vec<SkillSource>, ProfileError> {
    BUILTIN
        .iter()
        .map(|name| SkillSource::builtin(name, source_files(name)))
        .collect()
}

/// The browser's skill as a source, rendered as the four are. Pure; an error is a bug in the
/// shipped text, which the tests catch.
pub fn agent_browser_source() -> Result<SkillSource, ProfileError> {
    SkillSource::builtin(
        AGENT_BROWSER,
        vec![SkillFile {
            path: SKILL_MD.to_owned(),
            bytes: AGENT_BROWSER_SKILL.as_bytes().to_vec(),
        }],
    )
}

/// stetdoc's skill (when it loaded), then the four: the list `ClauseoProfile::with_skills`
/// renders. The four's error, if any, comes back beside the list, which then holds stetdoc's
/// alone.
pub fn with_stetdoc(stetdoc: Option<SkillSource>) -> (Vec<SkillSource>, Vec<ProfileError>) {
    with_tools(stetdoc, false)
}

/// [`with_stetdoc`], then the browser's skill when `agent_browser` says the app put the
/// `agent-browser` command on the agents' `PATH`. Each error comes back beside the list, which
/// then holds the rest.
pub fn with_tools(
    stetdoc: Option<SkillSource>,
    agent_browser: bool,
) -> (Vec<SkillSource>, Vec<ProfileError>) {
    let mut skills: Vec<SkillSource> = stetdoc.into_iter().collect();
    let mut refused = Vec::new();
    match sources() {
        Ok(builtin) => skills.extend(builtin),
        Err(error) => {
            tracing::warn!(error = %error.log_text(), "the built-in legal skills are left out");
            refused.push(error);
        }
    }
    if agent_browser {
        match agent_browser_source() {
            Ok(skill) => skills.push(skill),
            Err(error) => {
                tracing::warn!(error = %error.log_text(), "the browser's skill is left out");
                refused.push(error);
            }
        }
    }
    (skills, refused)
}

/// The one-line use the index gives `name`, if it has one.
pub fn use_of(name: &str) -> Option<&'static str> {
    USES.iter()
        .find(|(skill, _)| *skill == name)
        .map(|(_, line)| *line)
}

/// The skills index for Codex: a heading, [`SKILL_RULE`], then for each skill in `rendered` (the
/// list the renderer renders, in its order) its name, its use and the path of its rendered
/// `SKILL.md` under `skills_root` (the Claude plugin's `skills/`, where `write_rendered` puts
/// it). Empty when nothing is rendered. Built per call, from the paths given, so nothing is
/// cached.
///
/// A path that is not UTF-8, holds a control or format character or a Unicode line or
/// paragraph separator, or holds a placeholder the host fills in the instructions is left out
/// with a warning: the first would not name the file, the second could break or hide part of
/// the list for a reader or a tokenizer, the third would be filled by the host. The code span
/// only neutralises Markdown: the model still reads the path's words, which the lawyer's data
/// folder chooses (decision record 0031).
pub fn codex_index(skills_root: &Path, rendered: &Rendered) -> String {
    index_text(&[], &index_lines(skills_root, rendered))
}

/// The index's text: the heading and the rule, then the lawyer's lines (`lawyers`) under
/// [`LAWYERS_SKILLS`] and Clauseo's (`clauseo`) under [`CLAUSEO_SKILLS`]; Clauseo's alone take no
/// label. Empty with no line.
pub(crate) fn index_text(lawyers: &[String], clauseo: &[String]) -> String {
    let head = format!("{INDEX_HEAD} {SKILL_RULE}");
    match (lawyers.is_empty(), clauseo.is_empty()) {
        (true, true) => String::new(),
        (true, false) => format!("{head}\n\n{}", clauseo.join("\n")),
        (false, true) => format!("{head}\n\n{LAWYERS_SKILLS}\n{}", lawyers.join("\n")),
        (false, false) => format!(
            "{head}\n\n{LAWYERS_SKILLS}\n{}\n\n{CLAUSEO_SKILLS}\n{}",
            lawyers.join("\n"),
            clauseo.join("\n")
        ),
    }
}

/// Claude's skills part, after its files line: which skills are the lawyer's (the pack plugin's,
/// as Claude names them `clauseo-packs:<skill>`), then [`SKILL_RULE`]. Claude has no index: it
/// lists the plugins' skills itself.
pub fn claude_skills_part() -> String {
    format!(
        "## Skills\n\nThe lawyer's skills are the `{}` ones; the rest are Clauseo's. {SKILL_RULE}",
        crate::packs::plugin::PLUGIN_NAME
    )
}

/// [`codex_index`]'s lines, one per skill whose path may be listed. The browser's skill is never
/// listed: it teaches the shell command, and Codex drives the browser through the `browser` MCP
/// entry's tools instead (`servers::browser_mcp`).
pub(crate) fn index_lines(skills_root: &Path, rendered: &Rendered) -> Vec<String> {
    let mut lines = Vec::new();
    for skill in rendered.skills() {
        if skill.name() == AGENT_BROWSER {
            continue;
        }
        let path = skills_root.join(skill.name()).join(SKILL_MD);
        let Some(path) = path.to_str().filter(|path| is_listable(path)) else {
            tracing::warn!(
                skill = skill.name(),
                "a skill's path cannot go in Codex's index; it is left out"
            );
            continue;
        };
        let line = match use_of(skill.name()) {
            Some(use_line) => format!("- {} ({use_line}): {}", skill.name(), code_span(path)),
            None => format!("- {}: {}", skill.name(), code_span(path)),
        };
        lines.push(line);
    }
    lines
}

/// Whether `path` may go in the index (see [`codex_index`]); a pack's description too.
pub(crate) fn is_listable(path: &str) -> bool {
    !path.chars().any(is_unlisted_char) && !IN_INSTRUCTIONS.iter().any(|token| path.contains(token))
}

/// Whether `c` never goes into an agent's instructions or a skill's frontmatter: a control
/// character, a line or paragraph separator, a format character, or a variation selector
/// (U+FE00 to U+FE0F and U+E0100 to U+E01EF, which are not format characters but are as
/// invisible).
pub(crate) fn is_unlisted_char(c: char) -> bool {
    c.is_control()
        || matches!(c, '\u{2028}' | '\u{2029}' | '\u{FE00}'..='\u{FE0F}' | '\u{E0100}'..='\u{E01EF}')
        || is_format(c)
}

/// Whether `c` is a Unicode format character (general category Cf): bidi controls, zero-width
/// characters, the soft hyphen, the byte order mark, tags and the like. Unicode 16's list.
fn is_format(c: char) -> bool {
    matches!(c,
        '\u{00AD}'
        | '\u{0600}'..='\u{0605}'
        | '\u{061C}'
        | '\u{06DD}'
        | '\u{070F}'
        | '\u{0890}'..='\u{0891}'
        | '\u{08E2}'
        | '\u{180E}'
        | '\u{200B}'..='\u{200F}'
        | '\u{202A}'..='\u{202E}'
        | '\u{2060}'..='\u{2064}'
        | '\u{2066}'..='\u{206F}'
        | '\u{FEFF}'
        | '\u{FFF9}'..='\u{FFFB}'
        | '\u{110BD}'
        | '\u{110CD}'
        | '\u{13430}'..='\u{1343F}'
        | '\u{1BCA0}'..='\u{1BCA3}'
        | '\u{1D173}'..='\u{1D17A}'
        | '\u{E0001}'
        | '\u{E0020}'..='\u{E007F}'
    )
}

/// `text` as a Markdown code span: a backtick fence one longer than the longest backtick run in
/// `text`, with a space inside each fence when `text` starts or ends with a backtick or a space
/// (a `CommonMark` reader strips one such space from each side).
pub fn code_span(text: &str) -> String {
    let mut longest = 0;
    let mut run = 0;
    for c in text.chars() {
        if c == '`' {
            run += 1;
            longest = longest.max(run);
        } else {
            run = 0;
        }
    }
    let fence = "`".repeat(longest + 1);
    let pad = if text.starts_with(['`', ' ']) || text.ends_with(['`', ' ']) {
        " "
    } else {
        ""
    };
    format!("{fence}{pad}{text}{pad}{fence}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_code_span_fence_outruns_every_backtick_run() {
        assert_eq!(code_span("a b"), "`a b`");
        assert_eq!(code_span("a`b"), "``a`b``");
        assert_eq!(code_span("a``b`c"), "```a``b`c```");
        assert_eq!(code_span("`a"), "`` `a ``");
        assert_eq!(code_span("a "), "` a  `");
    }

    #[test]
    fn every_builtin_has_a_use_line_and_sources() {
        for name in BUILTIN.iter().chain([&STETDOC, &AGENT_BROWSER]) {
            assert!(use_of(name).is_some(), "{name}");
        }
        for name in BUILTIN {
            assert!(source_files(name).iter().any(|file| file.path == SKILL_MD));
        }
    }
}
