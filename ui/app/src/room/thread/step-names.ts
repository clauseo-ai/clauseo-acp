// A tool call in the lawyer's words: what it touched, named as the lawyer knows it (the file's name, its folder kept for
// the hover), and what is being done now, for the working line and the live step group. The places come from the
// entry's `locations` (matter-relative, or outside the matter as display text) and its `raw_input`'s usual fields
// (file_path, path, query, pattern, url, description), and only then from the title, whose absolute paths are cut
// to their file names. Kept per entry object (an update makes a new one), so a flush reads them once. In the room's
// first chunk with the working line: small, with nothing of the settled group's words.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { stepLive, type StepLiveKey } from "@clauseo/components/lib/words-steps-live.ts";
import { frame } from "@clauseo/components/lib/words-frame.ts";
import { sentence } from "@clauseo/components/clauseo/matter.ts";
import type { StreamView } from "../../store/view.ts";
import type { EntryId, ToolCallEntry } from "../../transport/protocol.ts";
import { turnRunning } from "./live.ts";
import { compactionOf } from "./condense.ts";
import { helperEntryId, helperPartOf, type HelperPart } from "./helper-entries.ts";
import { waitingWords, workingHelpers } from "./helper-view.ts";
import { taskOf } from "./task-words.ts";
import {
  caseLawOf,
  showViewOf,
  codeModeOf,
  helperStartOf,
  helpersWaitOf,
  helperToolOf,
  toolNameOf,
  yieldOf,
  type CaseLaw,
  type ToolAs,
} from "./tool-names.ts";
import { guideOf, skillOf } from "./skill-words.ts";

/** What a step touched. `name`: the paper's file name, a site, or null; `where`: its folder or full place, for the
 * hover; `query`: the words searched for; `what`: the agent's own short words for a task (a command's description). */
export type StepPlace = {
  name: string | null;
  where: string | null;
  query: string | null;
  what: string | null;
  outside: boolean;
};

const PATH_KEYS = ["file_path", "path", "notebook_path", "filePath", "file", "abs_path"] as const;
const QUERY_KEYS = ["query", "pattern", "q", "search"] as const;
/** Past this, raw input isn't parsed for a name: a long write's whole text is no place to look. */
const RAW_MAX = 16_384;
const SHORT = 120;

const lastSlash = (p: string) => Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));

/** A path's file name, and its folder ("" at the top). A trailing slash is dropped first. */
export function splitPath(path: string): { name: string; folder: string } {
  const p = path.replace(/[/\\]+$/, "");
  const at = lastSlash(p);
  return at < 0 ? { name: p, folder: "" } : { name: p.slice(at + 1), folder: p.slice(0, at) };
}

const short = (s: unknown): string | null => {
  if (typeof s !== "string") return null;
  const t = s.trim().replace(/\s+/g, " ");
  if (t === "") return null;
  return t.length > SHORT ? `${t.slice(0, SHORT - 1)}…` : t;
};

function rawOf(entry: ToolCallEntry): Record<string, unknown> | null {
  const text = entry.raw_input?.inline;
  if (text === undefined || text.length > RAW_MAX || !text.startsWith("{")) return null;
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const first = (raw: Record<string, unknown> | null, keys: readonly string[]): string | null => {
  if (raw === null) return null;
  for (const k of keys) {
    const v = short(raw[k]);
    if (v !== null) return v;
  }
  return null;
};

function siteOf(url: string): { name: string; where: string } | null {
  try {
    const u = new URL(url);
    return u.hostname === "" ? null : { name: u.hostname.replace(/^www\./, ""), where: url };
  } catch {
    return null;
  }
}

/** An absolute path, Unix or Windows, as a run of non-space characters. Never a slash inside a word or after a colon
 * or another slash, so a web address ("https://indiankanoon.org/doc/1/") is no path and stays whole. */
const ABSOLUTE = /(?<![\w:/\\.])(?:[A-Za-z]:\\|\/)[^\s"'`]*[/\\][^\s"'`]+/g;
/** An absolute path in quotes, as a shell command quotes it ("cat '/Users/…/Application Support/…/notes.md'"): spaces
 * and all, up to its closing quote, which is never part of the name. */
const QUOTED = /(['"`])((?:[A-Za-z]:\\|\/)[^'"`]*[/\\][^'"`]+)\1/g;
/** The kinds whose title names the paper they touched. */
const PAPER_KINDS: ReadonlySet<string> = new Set(["read", "edit", "delete", "move"]);
/** The paper's whole path in a title, from where `named` (its first run without a space) starts up to its file's
 * extension; `named` itself with no extension after it. */
function paperIn(title: string, named: string): string {
  const rest = title.slice(title.indexOf(named));
  return /^.*?\.[A-Za-z0-9]{1,5}(?=[\s,;:)]|$)/.exec(rest)?.[0] ?? named;
}
/** A web address in a title. */
const WEB = /\bhttps?:\/\/[^\s"'`]+/;

/** Text with Markdown's strong and emphasis marks and a heading's hashes taken off (D-018): an agent's title or
 * thought ("**Inspecting docx headers**") reads as its words. Code spans keep their text, without the backticks. */
export const plainOf = (s: string): string =>
  s
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/(^|[\s(])\*(?=\S)([^*\n]*?\S)\*(?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/`([^`\n]+)`/g, "$1");

/** A thought's words as its row shows them: its Markdown marks off (D-018), with no blank line before or after it
 * and none more than one in a row, so a reasoning summary's leading newlines leave no gap (D-030). */
export const thoughtText = (text: string): string =>
  plainOf(text)
    .replace(/^\s+|\s+$/g, "")
    .replace(/\n\s*\n(\s*\n)+/g, "\n\n");

/** The agent's title with each absolute path cut to its file name and its Markdown marks off: the fallback when
 * nothing else names the step. */
export const titleOf = (title: string): string =>
  plainOf(
    title
      .replace(
        QUOTED,
        (_whole, quote: string, p: string) => `${quote}${splitPath(p).name || p}${quote}`,
      )
      .replace(ABSOLUTE, (p) => splitPath(p).name || p),
  ).trim();

/** A web search's words as the lawyer reads them (D-028): the sites a `site:` operator names taken out to say on
 * their own ("indiacode.nic.in"), and the quotes around the rest dropped; `site` null when none is named. */
export function siteQuery(query: string): { site: string | null; query: string } {
  const sites: string[] = [];
  const rest = query
    .replace(/(?:^|\s)-?site:(\S+)/gi, (m: string, s: string) => {
      if (!m.trim().startsWith("-")) sites.push(s.replace(/^https?:\/\//, "").replace(/\/$/, ""));
      return " ";
    })
    .replace(/["“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return { site: sites.length === 0 ? null : sites.join(", "), query: rest === "" ? query : rest };
}

const places = new WeakMap<ToolCallEntry, StepPlace>();

/** What a step touched, as the lawyer reads it. */
export function placeOf(entry: ToolCallEntry): StepPlace {
  const known = places.get(entry);
  if (known !== undefined) return known;
  const raw = rawOf(entry);
  const place: StepPlace = {
    name: null,
    where: null,
    query: first(raw, QUERY_KEYS),
    what: first(raw, ["description"]),
    outside: false,
  };
  const at = entry.locations.find((l) => typeof l === "object");
  const located = typeof at === "object" ? (at.inside?.path ?? at.outside?.display ?? null) : null;
  // ChatGPT's web search names its page in its action ({type: "openPage", url}; webSearchOf)
  const action = raw?.["action"];
  const url =
    first(raw, ["url"]) ??
    (typeof action === "object" && action !== null
      ? first(action as Record<string, unknown>, ["url"])
      : null);
  const site = url === null ? null : siteOf(url);
  const path = located ?? first(raw, PATH_KEYS);
  if (path !== null) {
    const { name, folder } = splitPath(path);
    place.name = name === "" ? null : name;
    place.where = folder === "" ? null : folder;
    place.outside = typeof at === "object" && at.outside !== undefined;
  } else if (site !== null) {
    place.name = site.name;
    place.where = site.where;
  } else {
    // nothing names it but the agent's title, whose paths the row cuts to their file names: the first one's folder is
    // the hover, so where the paper is stays a pointer away; with no path, a web address in it, whole
    // a quoted path is whole up to its quote; a bare one, a paper's own step's, runs on past a space to the paper's
    // extension ("Form DIR-12.pdf"), so its words (and their tried form) are the room's own
    const quoted = [...entry.title.matchAll(QUOTED)][0]?.[2];
    const named = quoted ?? entry.title.match(ABSOLUTE)?.[0];
    const folder = named === undefined ? "" : splitPath(named).folder;
    const file = named === undefined ? "" : splitPath(quoted ?? paperIn(entry.title, named)).name;
    if (PAPER_KINDS.has(entry.kind) && file !== "") place.name = file;
    place.where = folder === "" ? (entry.title.match(WEB)?.[0] ?? null) : folder;
  }
  places.set(entry, place);
  return place;
}

/** ChatGPT's web search as codex-acp 2.2.2 sends it (`WebSearchReporter`): the kind search, raw input
 * `{query, action}` (live, also `type: "webSearch"` and its id), titled "Web search", then "Web search: <query>",
 * "Open page: <url>" or "Find in page …". A search of the papers never carries an `action` (Claude's Grep and Glob send
 * a `pattern`), so it keeps its own words. */
const WEB_TITLE = /^(?:Web search|Open page|Find in page)(?::|\s|$)/;
export function webSearchOf(entry: ToolCallEntry): boolean {
  if (entry.kind !== "search") return false;
  const raw = rawOf(entry);
  if (raw !== null) return raw["type"] === "webSearch" || ("action" in raw && !("pattern" in raw));
  return WEB_TITLE.test(entry.title.trim());
}

/** The kind a step is told and counted as: its own, but ChatGPT's web search (webSearchOf) as fetch, the kind
 * Claude's web search has, so both read "Searching online for '…'." and the like. */
export const kindOf = (entry: ToolCallEntry): string => (webSearchOf(entry) ? "fetch" : entry.kind);

/** A segment of Clauseo's data folder that holds only the agents' own state: each matter's notes and its brief. */
const AGENT_STATE = /(?:^|[/\\])agent-state[/\\]/;

/** Whether a step touched only the agent's own notes (`<data>/agent-state/<matter>/notes`, the matter brief among them)
 * by every place it names: its locations, its input's path, or its title's paths. Such a step is the agent's upkeep, never
 * a paper, so the folded line neither counts it nor tells it as failed. A step that names no place is not internal. */
export function internalOf(entry: ToolCallEntry): boolean {
  const places: string[] = [];
  for (const l of entry.locations)
    if (typeof l === "object") places.push(l.inside?.path ?? l.outside?.display ?? "");
  const raw = first(rawOf(entry), PATH_KEYS);
  if (raw !== null) places.push(raw);
  places.push(...(entry.title.match(ABSOLUTE) ?? []));
  return places.length > 0 && places.every((p) => AGENT_STATE.test(p));
}

/** What a step titled with a known tool's name (tool-names.ts) is doing. */
const TOOL_LIVE: Record<ToolAs, StepLiveKey> = {
  network: "Letting a task reach the internet.",
  execute: "Running a task.",
  read: "Reading the documents.",
  edit: "Changing a document.",
  search: "Searching the documents.",
  fetch: "Looking online.",
};

/** What a step of Clauseo's case-law connector (tool-names.ts, caseLawOf) is doing. */
const CASE_LAW_LIVE: Record<CaseLaw, StepLiveKey> = {
  search: "Searching case law.",
  read: "Reading a judgment.",
  cite: "Checking who cites it.",
  check: "Checking the citations.",
  credits: "Checking your case-law credits.",
  payment: "Getting a payment link for case-law credits.",
};

/** The agent's title as a sentence, its paths cut, where nothing else names the step; `plain` with no title. A title
 * that is a tool's name is never shown: a known one says what it does, any other reads as `plain`. */
export function titled(entry: ToolCallEntry, plain: string, lang: Lang): string {
  const law = caseLawOf(entry.title);
  if (law !== null) return stepLive(lang, CASE_LAW_LIVE[law]);
  if (showViewOf(entry.title)) return stepLive(lang, "Checking the view.");
  const tool = toolNameOf(entry.title);
  if (tool !== undefined) return tool.as === null ? plain : stepLive(lang, TOOL_LIVE[tool.as]);
  const title = titleOf(entry.title);
  return title === "" ? plain : sentenceOf(title);
}

/** What a step is doing now, in a sentence: "Reading Lease.pdf.", "Searching for 'notice period'.", or the agent's
 * title with its paths cut, for a kind with no words of its own. */
export function doingOf(lang: Lang, entry: ToolCallEntry): string {
  // Claude's Yield waits for its own background work (tool-names.ts)
  if (yieldOf(entry)) return stepLive(lang, "Waiting for the background work.");
  // ChatGPT's wait for its helpers, and its other helper tools, never their names (helper-words.ts)
  if (helpersWaitOf(entry)) return stepLive(lang, "Waiting for helpers.");
  if (helperToolOf(entry) || helperStartOf(entry)) return stepLive(lang, "Working on it.");
  // a skill is a guide being read, never its internal name (skill-words.ts)
  const skill = skillOf(entry);
  if (skill !== null) {
    const guide = guideOf(lang, skill);
    return guide === null
      ? stepLive(lang, "Reading a guide.")
      : stepLive(lang, "Reading {name}.", { name: guide });
  }
  // a case-law tool says what it does, whatever kind the agent gave it (Claude's other, ChatGPT's execute)
  const law = caseLawOf(entry.title);
  if (law !== null) return stepLive(lang, CASE_LAW_LIVE[law]);
  // the interactive view the agent shows: Clauseo checks it first (views/)
  if (showViewOf(entry.title)) return stepLive(lang, "Checking the view.");
  const p = placeOf(entry);
  const name = p.name;
  switch (kindOf(entry)) {
    case "read":
      return name === null
        ? titled(entry, stepLive(lang, "Reading the documents."), lang)
        : stepLive(lang, "Reading {name}.", { name });
    case "edit":
      return name === null
        ? titled(entry, stepLive(lang, "Changing a document."), lang)
        : stepLive(lang, "Changing {name}.", { name });
    case "delete":
      return name === null
        ? titled(entry, stepLive(lang, "Deleting a document."), lang)
        : stepLive(lang, "Deleting {name}.", { name });
    case "move":
      return name === null
        ? titled(entry, stepLive(lang, "Moving a document."), lang)
        : stepLive(lang, "Moving {name}.", { name });
    case "search":
      return p.query === null
        ? titled(entry, stepLive(lang, "Searching the documents."), lang)
        : stepLive(lang, "Searching for '{query}'.", { query: p.query });
    case "fetch": {
      const sq = p.query === null ? null : siteQuery(p.query);
      if (sq?.site != null)
        return stepLive(lang, "Searching {site} for '{query}'.", {
          site: sq.site,
          query: sq.query,
        });
      return sq !== null
        ? stepLive(lang, "Searching online for '{query}'.", { query: sq.query })
        : name !== null
          ? stepLive(lang, "Reading {name} online.", { name })
          : // ChatGPT's "Web search" is codex-acp's label, not the agent's words
            webSearchOf(entry)
            ? stepLive(lang, "Looking online.")
            : titled(entry, stepLive(lang, "Looking online."), lang);
    }
    case "execute": {
      const t = taskOf(entry);
      if (t.own !== null) return sentenceOf(t.own);
      if (t.program === null) {
        if (t.described !== null)
          return stepLive(lang, "Running {description}.", { description: t.described });
        const tool = toolNameOf(entry.title)?.as;
        return stepLive(lang, tool == null ? "Running a task." : TOOL_LIVE[tool]);
      }
      if (t.count > 1) return stepLive(lang, "Running {n} tasks.", { n: String(t.count) });
      return t.paper === null
        ? stepLive(lang, "Running {program}.", { program: t.program })
        : stepLive(lang, "Running {program} on {name}.", { program: t.program, name: t.paper });
    }
    case "think":
      return stepLive(lang, "Thinking it through.");
    default:
      return titled(entry, stepLive(lang, "Working on it."), lang);
  }
}

/** The agent's own words as a sentence: a full stop where it has no end of its own. */
export const sentenceOf = (s: string): string => (/[.!?।…]$/.test(s) ? s : `${s}.`);

/** Whether a step is still to finish. */
export const unsettled = (entry: ToolCallEntry): boolean =>
  entry.status === "pending" || entry.status === "in_progress";

const TOOL = "tool_call:";
const TEXT = "agent_text:";
const MARKER = "marker:";
/** A lead step that launches helpers or waits on them: Claude's Agent (Task) and Yield, ChatGPT's
 * spawnAgent. */
const LAUNCH = /^(agent|task|yield|spawnAgent)$/i;
const launches = (call: ToolCallEntry) => LAUNCH.test(call.tool_name ?? call.title);

/** The working line's words while a turn runs: what its newest step is doing ("Reading Lease.pdf."), "Thinking it
 * through." while its newest output is a thought, and null while it writes the answer, has finished its newest step,
 * or nothing runs; "Waiting for 2 helpers to finish." while it waits on its helpers. A string, so a
 * flush that leaves it the same renders nothing. */
export function doingPick(lang: Lang): (v: StreamView | undefined) => string | null {
  return (v) => {
    if (v === undefined || !turnRunning(v.header?.header?.status)) return null;
    const helpers = workingHelpers(v);
    // a helper's own steps and words are its card's, not the lead's
    const lead = (id: EntryId): HelperPart | "own" => {
      const part = helperPartOf(v.entries.get(id));
      const own =
        part?.kind === "step" ? part.helper : part?.kind === "text" ? part.entry.helper : null;
      return own !== null && v.entries.has(helperEntryId(own)) ? "own" : part;
    };
    // the lead waits on its helpers when its newest is their launch (Claude's Agent step, a Yield,
    // ChatGPT's helper entry) and no step of its own is in hand
    let launched = false;
    for (let i = v.ids.length - 1; i >= 0 && !launched; i -= 1) {
      const id = v.ids[i]!;
      // the agent condensing the conversation, by itself or for /compact: that is what it does until it has
      if (id.startsWith(MARKER)) {
        if (compactionOf(v.entries.get(id))?.status === "started")
          return stepLive(lang, "Condensing the conversation so far.");
        continue;
      }
      const part = lead(id);
      if (part === "own") continue;
      if (part?.kind === "helper") {
        if (part.entry.parent === undefined && helpers > 0) launched = true;
        continue;
      }
      if (id.startsWith(TOOL)) {
        const call = v.entries.get(id)?.tool_call;
        if (call !== undefined && helpers > 0 && launches(call)) {
          launched = true;
          continue;
        }
        // a code mode tool shows nothing (tool-names.ts): the step before it says what is being done
        if (call !== undefined && codeModeOf(call)) continue;
        return call !== undefined && unsettled(call) ? doingOf(lang, call) : null;
      }
      if (id.startsWith(TEXT)) {
        const kind = v.entries.get(id)?.agent_text?.kind;
        if (kind === "thought") return stepLive(lang, "Thinking it through.");
        // while helpers work, the lead's first words ("I've started a helper…") are no step in
        // hand: look past them to its newest step, which may be their launch
        if (helpers > 0) continue;
        return null;
      }
      if (id.startsWith("user_message:") || id.startsWith("step:")) return null;
    }
    if (!launched) return null;
    for (let i = v.ids.length - 1; i >= 0; i -= 1) {
      const id = v.ids[i]!;
      if (id.startsWith("step:")) break;
      const call =
        id.startsWith(TOOL) && lead(id) !== "own" ? v.entries.get(id)?.tool_call : undefined;
      if (call !== undefined && unsettled(call) && !launches(call)) return doingOf(lang, call);
    }
    return waitingWords(lang, helpers);
  };
}

/** While the turn waits on the lawyer (needs_you): a pending permission prompt, or else a question; null otherwise. The
 * working line says so in place of what the step in hand is doing, and the pen stops. */
export function asksPick(v: StreamView | undefined): "permission" | "question" | null {
  if (v?.header?.header?.status !== "needs_you") return null;
  for (const entry of v.entries.values())
    if (entry.permission !== undefined && entry.permission.state === "pending") return "permission";
  return "question";
}

/** What a turn waiting on the lawyer says, on the working line and on the live group's line alike, in place of what
 * the step in hand is doing: the step waits for the lawyer, it isn't underway. "Needs your permission." or "A question
 * for you.". */
export const asksWords = (lang: Lang, asks: "permission" | "question"): string =>
  sentence(
    lang,
    frame(lang, asks === "permission" ? "Needs your permission" : "A question for you"),
  );
