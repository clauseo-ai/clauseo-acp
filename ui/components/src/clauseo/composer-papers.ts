// The papers in the composer's field as chips. The field stays a plain textarea (its input methods, undo, smart-quote
// guard, Devanagari fit and the `@` menu's caret maths all assume one), and each paper stands in it as its chip text:
// room for its file type's icon, its name (cut in the middle past MAX letters, its spaces kept from breaking the
// line), and room for its remove ×; the tokens (composer-tokens.ts) hold that text as one unit and the field's layer
// draws the chip's box, icon and × on it. The figure space (U+2007) the room is made of is one no one types, so a
// chip's text is never the lawyer's own words.
// Nothing leaves the composer in that form: what a draft, a send, a queue or a steer reads is the paper's `@` token as
// the `@` menu always wrote it (`@"Lease deed.pdf"`, mentionText), and the File blocks of the papers its chips name,
// so the host gets exactly what it got before chips. A draft carries its papers with it, so words given back to the
// field come back as chips.
import type { MentionItem, Mentions } from "./composer.tsx";
import { standsAlone } from "./composer-alone.ts";
import { mentionText } from "./composer-mention-text.ts";
import { nameParts } from "./middle-cut.ts";

/** The room before a chip's name, for its 20 px icon. */
export const CHIP_LEAD = "   ";
/** The room after it, for its remove ×. */
export const CHIP_TAIL = "  ";
/** The longest name a chip shows whole. */
const MAX = 28;
const MARK = " ";
/** A zero-width space: what tells two papers of the same name apart, unseen. */
const APART = "​";

/** A name as a chip shows it: whole up to MAX letters, else its start and its end with an ellipsis between, its
 * extension always kept ("Statement of claim… final.pdf"). */
export function chipLabel(name: string): string {
  const all = graphemes(name);
  if (all.length <= MAX) return name;
  const { head, tail } = nameParts(name);
  const keep = Math.max(1, MAX - 1 - graphemes(tail).length);
  return `${graphemes(head).slice(0, keep).join("")}…${tail}`;
}

/** `text` as the letters a reader sees (a Hindi vowel sign stays with its letter). */
export const graphemes = (text: string): string[] =>
  Array.from(
    new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
    (g) => g.segment,
  );

/** Whether `text` is a chip's text. */
export const isChipText = (text: string): boolean =>
  text.startsWith(CHIP_LEAD) &&
  text.endsWith(CHIP_TAIL) &&
  text.length > CHIP_LEAD.length + CHIP_TAIL.length;

const WS = /\s/u;

/** `text` as a pattern of itself. */
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Every place `text` stands alone in `value`, in order. */
function placesOf(value: string, text: string): number[] {
  const out: number[] = [];
  for (let at = value.indexOf(text); at !== -1; at = value.indexOf(text, at + text.length))
    if (standsAlone(value, at, at + text.length)) out.push(at);
  return out;
}

/** One field's papers: the chip text of each paper picked, attached or given back to it, and the paper of each chip
 * text. `known` is the map the `@` menu's chunk reads its picks from (composer-menu.tsx), by chip text. */
export class FieldPapers {
  readonly known: { current: Map<string, MentionItem> } = { current: new Map() };
  #byId = new Map<string, string>();
  /** One pattern for every chip text, made again only when a chip is added: a keystroke's read is one pass. */
  #pattern: RegExp | null = null;
  #patternOf = 0;
  /** The words last read, and what they read as: a keystroke's draft and its send read the same words once. */
  #readOf: string | null = null;
  #readSize = 0;
  #read: { typed: string; papers: MentionItem[] } = { typed: "", papers: [] };

  #all(): RegExp {
    const map = this.known.current;
    if (this.#pattern === null || this.#patternOf !== map.size) {
      const texts = [...map.keys()].sort((a, b) => b.length - a.length).map(escape);
      this.#pattern = new RegExp(texts.join("|"), "gu");
      this.#patternOf = map.size;
    }
    return this.#pattern;
  }

  /** The chip text of `item`, made the first time: its label's spaces made unbreakable, and, when another paper has
   * the same label, as many zero-width spaces after it as it takes to tell them apart. */
  textOf(item: MentionItem): string {
    const had = this.#byId.get(item.id);
    if (had !== undefined) return had;
    const label = chipLabel(item.label).replaceAll(" ", " ");
    let text = `${CHIP_LEAD}${label}${CHIP_TAIL}`;
    for (let n = 1; this.known.current.has(text); n += 1)
      text = `${CHIP_LEAD}${label}${APART.repeat(n)}${CHIP_TAIL}`;
    this.known.current.set(text, item);
    this.#byId.set(item.id, text);
    // words read before this chip was known read otherwise now
    this.#readOf = null;
    return text;
  }

  /** The paper of a chip text, if it is one of this field's. */
  item(text: string): MentionItem | undefined {
    return this.known.current.get(text);
  }

  /** `value` as it leaves the field, in one pass: `typed`, each chip's text as its paper's `@` token, and `papers`, the
   * papers its chips name, each once, in the order their chips first stand. A chip's own room stood between it and any
   * word typed against it, or another chip, so a space goes there instead and each token stands alone on the wire as
   * the field showed it (`@"Lease deed.pdf" ,`, never `@"Lease deed.pdf",` or `@"a.pdf"@"b.pdf"`); a chip carries its
   * room on both sides, so it always stands alone (composer-alone.ts). Words with no chip (nearly every question) are
   * given back as they are, after one search for the chips' mark; the same words read again give the last answer. */
  read(value: string): { typed: string; papers: MentionItem[] } {
    const map = this.known.current;
    if (value === this.#readOf && map.size === this.#readSize) return this.#read;
    let out: { typed: string; papers: MentionItem[] } = { typed: value, papers: [] };
    if (map.size > 0 && value.includes(MARK)) {
      const papers: MentionItem[] = [];
      let lastEnd = -1;
      const typed = value.replace(this.#all(), (text: string, at: number) => {
        const item = map.get(text);
        if (item === undefined) return text;
        if (!papers.includes(item)) papers.push(item);
        const end = at + text.length;
        // a chip right before this one ended where it starts: its token ends in no space
        const before = at > 0 && (lastEnd === at || !WS.test(value[at - 1] ?? "")) ? " " : "";
        // a chip right after starts with its own room, and puts its space in as its turn comes
        const after = end < value.length && !WS.test(value[end] ?? "") ? " " : "";
        lastEnd = end;
        return `${before}${mentionText(item.text)}${after}`;
      });
      out = { typed, papers };
    }
    this.#readOf = value;
    this.#readSize = map.size;
    this.#read = out;
    return out;
  }

  /** `value` as it leaves the field (`read`'s `typed`). */
  toWire(value: string): string {
    return this.read(value).typed;
  }

  /** `typed`, words as they left a field, as this field shows them: each of `papers`' `@` tokens standing alone as its
   * chip. A token of a paper not among them stays as written. */
  toChips(typed: string, papers: readonly MentionItem[] | undefined): string {
    if (papers === undefined || papers.length === 0) return typed;
    let out = typed;
    for (const item of papers) {
      const token = mentionText(item.text);
      const places = placesOf(out, token);
      if (places.length === 0) continue;
      const chip = this.textOf(item);
      for (let i = places.length - 1; i >= 0; i -= 1) {
        const at = places[i]!;
        out = out.slice(0, at) + chip + out.slice(at + token.length);
      }
    }
    return out;
  }

  /** The papers `value`'s chips name, each once, in the order their chips first stand (`read`'s `papers`). */
  inText(value: string): MentionItem[] {
    return this.read(value).papers;
  }
}

/** The clipboard type a copy from the field carries its papers in, beside the words as they go (text/plain). */
export const PAPERS_TYPE = "application/x-clauseo-papers";

/** Whether `v` is a list of papers as a copy wrote it. */
function papersOf(v: unknown): v is MentionItem[] {
  return (
    Array.isArray(v) &&
    v.every(
      (m: unknown) =>
        typeof m === "object" &&
        m !== null &&
        typeof (m as MentionItem).id === "string" &&
        typeof (m as MentionItem).label === "string" &&
        typeof (m as MentionItem).text === "string",
    )
  );
}

/** Puts `text` in place of the field's selection through the engine, so undo takes it back; as an input event where
 * the engine can't (happy-dom). */
function insert(field: HTMLTextAreaElement, text: string): void {
  const doc = field.ownerDocument;
  const was = field.value;
  const ok = typeof doc.execCommand === "function" && doc.execCommand("insertText", false, text);
  if (!ok || field.value === was) {
    field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

/** A copy or cut of a selection that holds chips: the clipboard gets the words as they go (each chip its `@` token)
 * and the papers, so a paste in a field brings the chips back. True when it took the event; a selection with no
 * chip is the browser's own. */
export function copyPapers(
  e: { clipboardData: DataTransfer | null; preventDefault: () => void },
  field: HTMLTextAreaElement,
  papers: FieldPapers,
  cut: boolean,
): boolean {
  const picked = field.value.slice(field.selectionStart, field.selectionEnd);
  const found = papers.inText(picked);
  if (found.length === 0 || e.clipboardData === null) return false;
  e.preventDefault();
  e.clipboardData.setData("text/plain", papers.toWire(picked));
  e.clipboardData.setData(PAPERS_TYPE, JSON.stringify(found));
  if (cut) insert(field, "");
  return true;
}

/** A paste into the field: words copied with chips (their papers beside them, or `@` tokens of papers this field
 * already knows) go in as those chips, and `after` is told once they are in. A paper carried from elsewhere (another
 * matter's field, or a list since renamed or moved) is a chip only when this matter has a paper at its path now, read
 * from `mentions`, and then as this matter's paper; otherwise its `@` token stays plain words, as no paper goes with
 * it. True when it took the event; any other paste is the composer's own. */
export function pastePapers(
  e: { clipboardData: DataTransfer | null; preventDefault: () => void },
  field: HTMLTextAreaElement,
  papers: FieldPapers,
  mentions: Mentions | undefined,
  after: () => void,
): boolean {
  const data = e.clipboardData;
  if (data === null) return false;
  const text = data.getData("text/plain");
  let carried: MentionItem[] = [];
  try {
    const raw = data.getData(PAPERS_TYPE);
    const parsed: unknown = raw === "" ? null : JSON.parse(raw);
    if (papersOf(parsed)) carried = parsed;
  } catch {
    carried = [];
  }
  const known = [...papers.known.current.values()];
  // a paper picked in this field is one of this matter's: its chip comes back at once
  const foreign = carried.filter((m) => !known.some((k) => k.id === m.id && k.text === m.text));
  if (foreign.length === 0 || mentions === undefined) {
    const shown = papers.toChips(text, known);
    if (shown === text) return false;
    e.preventDefault();
    insert(field, shown);
    after();
    return true;
  }
  e.preventDefault();
  const at = { start: field.selectionStart, end: field.selectionEnd, value: field.value };
  void mentions
    .load()
    .then(
      (list) => list.items,
      () => [],
    )
    .then((items) => {
      const byPath = new Map(items.map((item) => [item.text, item]));
      const here = foreign.flatMap((m) => {
        const item = byPath.get(m.text);
        return item === undefined ? [] : [item];
      });
      if (!field.isConnected) return;
      if (field.ownerDocument.activeElement !== field) field.focus();
      // where the paste was made, unless the words changed while the papers were read
      if (field.value === at.value) field.setSelectionRange(at.start, at.end);
      insert(field, papers.toChips(text, [...here, ...known]));
      after();
    });
  return true;
}
