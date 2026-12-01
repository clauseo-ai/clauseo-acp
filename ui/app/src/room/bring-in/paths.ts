// Paths on this computer in the words a lawyer typed or pasted into the composer, for the bring-in line's offer
// (bring-in-line.tsx): a full path (`/Users/…`, `C:\…`, `\\server\share\…`) or one from the home folder (`~/…`), in
// quotes or not. Where an unquoted path ends is not knowable from the words ("…/Smith v Jones/Lease.pdf and summarise
// it"), so each found path carries candidates, the longest first, each a run of the line up to a space, trimmed of
// the sentence's trailing marks; the host's preview names the longest that exists. And whether the words name a file
// or folder "on my computer" with no path, for the line's hint.

/** One candidate: the path, and the run of the words it stands for (`from` to `to`, its quotes included), which a
 * brought-in copy's name takes the place of. */
export type Candidate = { path: string; from: number; to: number };

/** A path found in the words: where it starts, and its candidates, the longest first (at most CANDIDATES_MAX). */
export type FoundPath = { at: number; candidates: readonly Candidate[] };

/** The most candidates one found path gives: the preview names at most 20 paths. */
export const CANDIDATES_MAX = 8;

/** Where a path starts: `~/` or `~\`, a drive's `X:\` or `X:/`, a share's `\\`, or `/` and a name; never inside a word
 * or a link (`and/or`, `https://`). */
const START = /(?<![\w/\\:.~-])(?:~[/\\]|[A-Za-z]:[\\/]|\\\\(?=[^\s\\])|\/(?=[^\s/]))/g;

/** Quotes a path may stand in: straight and curly. */
const QUOTES: Readonly<Record<string, string>> = { '"': '"', "'": "'", "“": "”", "‘": "’" };

/** What a sentence puts after a path that is not part of it. */
const TRAILING = /[\s.,;:!?)\]}'"”’]+$/;

/** A path of at least two parts: `/Users/mehra`, `~/Desktop`, `C:\Cases`. `/` alone, or `/tmp`, is no paper. */
const enoughParts = (path: string): boolean => {
  const parts = path.split(/[\\/]+/).filter((p) => p !== "" && p !== "~" && !/^[A-Za-z]:$/.test(p));
  return parts.length >= (path.startsWith("~") ? 1 : 2);
};

/** A shell's escaped space (`Smith\ v\ Jones`, as a Terminal drop writes it) as the space it stands for, on a path
 * with `/` separators only: a Windows path keeps its backslashes. */
const unescaped = (path: string): string => (path.includes("/") ? path.replace(/\\ /g, " ") : path);

/** Every path in `text`, in order. */
export function pathsIn(text: string): FoundPath[] {
  const found: FoundPath[] = [];
  START.lastIndex = 0;
  let next = 0;
  for (let m = START.exec(text); m !== null; m = START.exec(text)) {
    const at = m.index;
    if (at < next) continue;
    const before = text[at - 1] ?? "";
    const close = QUOTES[before];
    if (close !== undefined) {
      // a quoted path is exactly what the quotes hold, on one line
      const end = text.indexOf(close, at);
      const line = text.indexOf("\n", at);
      if (end !== -1 && (line === -1 || end < line)) {
        const path = unescaped(text.slice(at, end));
        if (enoughParts(path))
          found.push({ at, candidates: [{ path, from: at - 1, to: end + 1 }] });
        next = end + 1;
        continue;
      }
    }
    const lineEnd = text.indexOf("\n", at);
    const rest = text.slice(at, lineEnd === -1 ? text.length : lineEnd);
    const candidates = candidatesOf(rest, at);
    if (candidates.length > 0) found.push({ at, candidates });
    next = candidates[0]?.to ?? at + 1;
  }
  return found;
}

/** The runs of `rest` (at `at` in the words) up to each space (an escaped one is part of the path), the whole first,
 * each trimmed of the sentence's trailing marks, kept when it has enough parts; at most CANDIDATES_MAX, each once. */
function candidatesOf(rest: string, at: number): Candidate[] {
  const ends: number[] = [rest.length];
  for (let i = rest.length - 1; i > 0; i--) {
    if (/\s/.test(rest[i] ?? "") && rest[i - 1] !== "\\" && !/\s/.test(rest[i - 1] ?? ""))
      ends.push(i);
  }
  const out: Candidate[] = [];
  for (const end of ends) {
    const raw = rest.slice(0, end).replace(TRAILING, "");
    const path = unescaped(raw);
    if (path !== "" && enoughParts(path) && !out.some((c) => c.path === path))
      out.push({ path, from: at, to: at + raw.length });
    if (out.length === CANDIDATES_MAX) break;
  }
  return out;
}

/** Words that name a place on the computer outside Clauseo: "on my computer", "on my desktop", "my Downloads". */
const ON_COMPUTER =
  /\b(?:on|from|in)\s+my\s+(?:computer|laptop|desktop|mac|pc|downloads|documents)\b|\bmy\s+(?:downloads|desktop)\s+folder\b/i;

/** Whether `text` names a file or folder on the computer with no path in it: the line then says how to bring it in. */
export function namesComputerPlace(text: string): boolean {
  return ON_COMPUTER.test(text) && pathsIn(text).length === 0;
}
