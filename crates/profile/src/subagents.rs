//! The subagents Claude may launch through its `Agent` tool, sent as `options.agents`
//! ([`subagents`]): the paper reader and the researcher. Codex gets none: measured, both Codex's
//! own spawning and its batching text were slower and cost more.
//!
//! The paper reader is the one measured (stage C's timing harness, arm C2f). The researcher is
//! [`ResearcherArm::Deep`], clauseo-v2's research helper rather than a measured arm: it runs on
//! the lawyer's own model with the case-law tools, because research depth, not speed, is what it
//! is for (Rohan's test of 30 Nov). Neither writes files: each returns its work in its final
//! reply, so neither has a tool that writes, edits or runs a command (review of #1123). The
//! choices are each one constant: [`PAPER_READER_MODEL`] and [`RESEARCHER_ARM`].
//!
//! The paper reader's model is Claude Code's alias `haiku`, which Claude Code 2.1.293 resolves
//! for the login (its catalog's newest Haiku on Anthropic's own login). Where Haiku is not known
//! to be served (Bedrock, Vertex, Foundry), the host sends no agents and no "Working at scale"
//! part at all
//! (`agent::loads::subagents` in the host). `effort` is read by 2.1.293 for an agent it is given
//! (its agent schema takes it, and a helper's effort is the agent's own) and applies only on a
//! model that takes an effort level; on one that does not, Claude Code drops it without a word.
//!
//! These two are the only helpers a Claude session has: the host turns Claude Code's own agent
//! types and its fork off on every login, and on Anthropic's own login makes
//! [`PAPER_READER_MODEL`] the model of any helper whose definition names none
//! (`agent::loads::subagents` in the host); each definition here names its own.

use serde_json::{Map, Value};

/// The subagent that reads a batch of long matter documents and returns one digest.
pub const PAPER_READER: &str = "paper-reader";

/// The subagent that researches one line on the open web.
pub const RESEARCHER: &str = "researcher";

/// The paper reader's model: `haiku` (arm C2f) or `sonnet` (exp-armb). Measured setting. The
/// host sends no helpers on a login where Haiku is not known to be served.
pub const PAPER_READER_MODEL: &str = "haiku";

/// The paper reader's reasoning effort, as arm C2f ran it. Claude Code applies it only on a model
/// that takes an effort level (see the module doc).
pub const PAPER_READER_EFFORT: &str = "low";

/// The most turns the paper reader takes, as arm C2f ran it.
const PAPER_READER_TURNS: u64 = 25;

/// Which researcher Claude gets, or `None` for none. When to send research out to it is the
/// `legal-research` skill's to say.
pub const RESEARCHER_ARM: Option<ResearcherArm> = Some(ResearcherArm::Deep);

/// The researchers: RH2 and RH3 as measured on task T2 (Haiku, the same prompt, RH3 leaner), and
/// Deep, which ships.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ResearcherArm {
    /// Haiku, medium effort, 30 turns.
    Rh2,
    /// Haiku, low effort, 20 turns, and a budget of searches and fetches in its prompt.
    Rh3,
    /// The lead's own model at the lead's effort, 50 turns: clauseo-v2's research helper, which
    /// ran each line on the conversation's model.
    Deep,
}

impl ResearcherArm {
    /// The researcher's model: Claude Code's alias, or `inherit` for the lead's.
    pub fn model(self) -> &'static str {
        match self {
            Self::Rh2 | Self::Rh3 => "haiku",
            Self::Deep => "inherit",
        }
    }

    /// The researcher's reasoning effort, or `None` for the lead's (the definition names none).
    pub fn effort(self) -> Option<&'static str> {
        match self {
            Self::Rh2 => Some("medium"),
            Self::Rh3 => Some("low"),
            Self::Deep => None,
        }
    }

    /// The most turns the researcher takes.
    pub fn max_turns(self) -> u64 {
        match self {
            Self::Rh2 => 30,
            Self::Rh3 => 20,
            Self::Deep => 50,
        }
    }

    /// What the prompt says between [`RESEARCHER_RULES`] and [`WORK_FAST`]: RH3's budget.
    fn budget(self) -> &'static str {
        match self {
            Self::Rh2 | Self::Deep => "",
            Self::Rh3 => {
                " Budget: at most 6 searches and 8 page fetches; stop as soon as the \
                 sub-question is answered from primary sources."
            }
        }
    }
}

/// [`PAPER_READER`]'s description: when the lead launches it.
const PAPER_READER_DESCRIPTION: &str = "Reads a batch of long matter documents from their text \
    copies and returns one short digest. Use several at once, launched in one message, when a task \
    needs more than eight documents read.";

/// [`PAPER_READER`]'s system prompt. Subagents never get `systemPrompt.append`, so it carries its
/// own rules on evidence and untrusted content. It holds `{work_folder}`, which the host fills.
const PAPER_READER_PROMPT: &str = include_str!("../assets/agents/paper-reader.md");

/// [`RESEARCHER`]'s description: what it does, and nothing that urges the lead to launch it;
/// the `legal-research` skill says when.
const RESEARCHER_DESCRIPTION: &str = "Researches one line of a legal research question (one \
    sub-question, or one family of sources: a court, a regulator, a statute) with web search, \
    the browser and the case-law tools, and returns numbered claims with primary-source \
    citations and exact quotes.";

/// What [`RESEARCHER`]'s prompt holds after the legal part's Evidence and Citations sections
/// ([`legal_evidence_and_citations`]): research rules read only when research is handed out
/// (depth within the line, every research tool, verifying before reporting, contrary authority,
/// later history, who in a judgment says what, a provision's provisos, a second route before
/// "nothing found", a wrong premise), then the rules on whose names may go into a search and on
/// the reply, whose form is the skill's ([`helper_reports`], appended by [`researcher_prompt`]).
const RESEARCHER_RULES: &str = include_str!("../assets/agents/researcher.md");

/// The researcher prompt's last sentence.
const WORK_FAST: &str = " Work fast: run your first searches together in one message, then \
    fetch the most promising primary pages together in one message, not one after another.";

/// The paper reader's tools: it reads files, with no shell, no web and no way to write.
pub const PAPER_READER_TOOLS: [&str; 3] = ["Read", "Grep", "Glob"];

/// The researcher's own tools: the web's, with no shell, no file tool and no way to write. It
/// also gets the browser guard's tools ([`researcher_tools`]), and the host adds the case-law
/// connector's search and read tools (`agent::loads::case_law::UNASKED_TOOLS`), never
/// `recharge`.
const RESEARCHER_WEB_TOOLS: [&str; 2] = ["WebSearch", "WebFetch"];

/// The tools of the browser guard's MCP server, `clauseo-mcp browser-guard` under the reserved
/// name `crate::servers::BROWSER`: its `ALLOWED_TOOLS` (`crates/mcp/src/browser_guard/filter.rs`,
/// kept equal by a test), each named for Claude as `mcp__browser__<tool>`. A session without the
/// `browser` server has none of them, and Claude Code 2.1.293 leaves a name that matches no tool
/// out of a helper's tools; it refuses a helper only when none of its names match.
pub const BROWSER_GUARD_TOOLS: [&str; 28] = [
    "agent_browser_tools_profiles",
    "agent_browser_open",
    "agent_browser_read",
    "agent_browser_snapshot",
    "agent_browser_back",
    "agent_browser_forward",
    "agent_browser_reload",
    "agent_browser_click",
    "agent_browser_fill",
    "agent_browser_type",
    "agent_browser_press",
    "agent_browser_check",
    "agent_browser_uncheck",
    "agent_browser_select",
    "agent_browser_scroll",
    "agent_browser_wait_ms",
    "agent_browser_wait_for_selector",
    "agent_browser_wait_for_text",
    "agent_browser_wait_for_load",
    "agent_browser_screenshot",
    "agent_browser_get_text",
    "agent_browser_get_url",
    "agent_browser_get_title",
    "agent_browser_tab_new",
    "agent_browser_tab_list",
    "agent_browser_tab_switch",
    "agent_browser_tab_close",
    "agent_browser_close",
];

/// The researcher's tools, by exact name: [`RESEARCHER_WEB_TOOLS`], then each of
/// [`BROWSER_GUARD_TOOLS`] as `mcp__browser__<tool>`. No `Bash` form, in any session.
pub fn researcher_tools() -> Vec<String> {
    let server = crate::servers::BROWSER;
    RESEARCHER_WEB_TOOLS
        .iter()
        .map(|tool| (*tool).to_owned())
        .chain(
            BROWSER_GUARD_TOOLS
                .iter()
                .map(|tool| format!("mcp__{server}__{tool}")),
        )
        .collect()
}

/// The legal part's (`instructions::LEGAL`) `## Evidence` and `## Citations` sections, headings
/// included, verbatim: from `## Evidence` up to the next section after `## Citations`.
pub fn legal_evidence_and_citations() -> &'static str {
    let legal = crate::instructions::LEGAL;
    let start = legal.find("## Evidence").unwrap_or(0);
    let citations = legal[start..]
        .find("## Citations")
        .map_or(start, |at| start + at);
    let end = legal[citations + 2..]
        .find("\n## ")
        .map_or(legal.len(), |at| citations + 2 + at);
    legal[start..end].trim()
}

/// The `legal-research` skill's source, for [`helper_reports`].
const RESEARCH_SKILL: &str = include_str!("../assets/skills/legal-research/SKILL.md");

/// The `legal-research` skill's "What a helper reports" section, heading included, verbatim: the
/// one home of the report form, which a Codex lead copies into each brief and Claude's researcher
/// gets in its prompt ([`researcher_prompt`]).
pub fn helper_reports() -> &'static str {
    let start = RESEARCH_SKILL
        .find("## What a helper reports")
        .unwrap_or(RESEARCH_SKILL.len());
    let end = RESEARCH_SKILL[start..]
        .find("\n## ")
        .map_or(RESEARCH_SKILL.len(), |at| start + at);
    RESEARCH_SKILL[start..end].trim()
}

/// The researcher's prompt for `arm`: the legal part's Evidence and Citations sections, a blank
/// line, then its own rules, the arm's budget and [`WORK_FAST`], a blank line and the skill's
/// report form ([`helper_reports`]).
pub fn researcher_prompt(arm: ResearcherArm) -> String {
    format!(
        "{}\n\n{}{}{WORK_FAST}\n\n{}",
        legal_evidence_and_citations(),
        RESEARCHER_RULES.trim(),
        arm.budget(),
        helper_reports()
    )
}

/// The agents Claude may launch, as `options.agents`: [`PAPER_READER`], then [`RESEARCHER`] when
/// [`RESEARCHER_ARM`] names one. The instructions' "Working at scale" part says when to launch
/// the paper reader, the `legal-research` skill when to launch the researcher. The paper reader's
/// prompt holds `{work_folder}`, which the host fills; the host leaves both out on a cloud login,
/// and the researcher out without web search.
pub fn subagents() -> Map<String, Value> {
    let mut agents = Map::new();
    agents.insert(
        PAPER_READER.to_owned(),
        serde_json::json!({
            "description": PAPER_READER_DESCRIPTION,
            "effort": PAPER_READER_EFFORT,
            "maxTurns": PAPER_READER_TURNS,
            "model": PAPER_READER_MODEL,
            "prompt": PAPER_READER_PROMPT.trim(),
            "tools": PAPER_READER_TOOLS,
        }),
    );
    if let Some(arm) = RESEARCHER_ARM {
        let mut researcher = serde_json::json!({
            "description": RESEARCHER_DESCRIPTION,
            "maxTurns": arm.max_turns(),
            "model": arm.model(),
            "prompt": researcher_prompt(arm),
            "tools": researcher_tools(),
        });
        if let (Some(effort), Value::Object(fields)) = (arm.effort(), &mut researcher) {
            fields.insert("effort".to_owned(), Value::from(effort));
        }
        agents.insert(RESEARCHER.to_owned(), researcher);
    }
    agents
}
