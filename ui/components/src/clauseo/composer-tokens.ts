// The composer's tokens on the page: the ranges composer-tokens-logic.ts keeps, held to the field as it changes, and
// the overlay that draws a box behind each. It loads with the `/` menu's chunk, which makes the tokens (a pick), and
// lives as long as the menu does. Nothing here renders through React: a keystroke changes the overlay in place.
// - Backspace right after a token, or Delete right before one, selects it and deletes it through the engine
//   (execCommand("delete")), so one undo brings it back. Left at a token's end goes to its start, Right at its start
//   to its end; a caret put inside one any other way (a press, Up or Down) goes to its nearer edge, and a selection
//   grows to whole tokens. Never while an input method composes, and never with Ctrl, Cmd or Alt held.
// - A replacement the system makes in a token (macOS's smart quotes on a quoted paper's closing `"`) is refused at
//   beforeinput; one at or after a token's end (Tamil99's vowel signs) is let be.
// - Undo and redo read the value again for the tokens' texts (the agent's commands, the papers picked here), so a
//   token they bring back is one again.
// - The overlay is a copy of the field behind it: the field's face, padding, line height and transform (the
//   Devanagari nudge) copied, its client width (a scrollbar can't move the wrapping), its scroll followed. It holds the
//   value as one text node, drawn transparent, so its words shape as one run as the field's do (a box around a token
//   would split the run, and kerning across the split moved the words after it: the spike's M3), and draws only the
//   boxes, each placed from a Range over the token's characters. Built with text nodes and createElement only.
import { FACE } from "./composer-menu-logic.ts";
import { isChipText } from "./composer-papers.ts";
import {
  scanTokens,
  shiftTokens,
  snapped,
  standing,
  stillListed,
  tokenEndingAt,
  tokenStartingAt,
  withPick,
  wordDelete,
  type Token,
} from "./composer-tokens-logic.ts";

/** The straight quote each curly one macOS's smart quotes put in replaces. */
const STRAIGHT: Readonly<Record<string, string>> = {
  "\u201c": '"',
  "\u201d": '"',
  "\u2018": "'",
  "\u2019": "'",
};

/** Where one paper's chip stands (composer-papers.ts): its range in the field, its text, and the box of each line its
 * characters stand on, in px from the overlay's top left as it shows (its scroll taken off). */
export type ChipPlace = {
  start: number;
  end: number;
  text: string;
  rects: readonly { left: number; top: number; width: number; height: number }[];
};

/** The chips of a draw, and the overlay's box they stand in (px from the field's box), for the layer over the words
 * to take. */
export type ChipLayout = {
  box: { left: number; top: number; width: number; height: number };
  places: readonly ChipPlace[];
};

/** A chip's box stands this far inside its line's, top and bottom, so a chip reads as a chip, not a highlight. */
const CHIP_INSET = 2;

export type Tokens = {
  /** The tokens that count now, in order: those standing alone (one typed against is plain text while it is). */
  now: () => readonly Token[];
  /** Every token held, typed against or not: a trigger at one's start is still no trigger. */
  held: () => readonly Token[];
  /** A pick about to put `text` in at `start`: the edit that does it makes it a token. */
  expect: (start: number, text: string) => void;
  /** The tokens' texts changed (`/review` for each of the agent's commands, `@Notice.pdf` for each paper picked): a
   * token whose text has gone is plain text, and undo finds the new ones. */
  texts: (texts: readonly string[]) => void;
  /** The field changed with no input event of its own (the composer set its value in place): read it again. */
  sync: () => void;
  /** Words put in that hold tokens' texts (papers attached, composer.tsx's mention): read the field again and find
   * them, as after an undo. */
  rescan: () => void;
  /** Takes the listeners off and empties the overlay. */
  stop: () => void;
  /** Deletes the range through the engine, so undo brings it back: a chip's ×. */
  remove: (range: { start: number; end: number }) => void;
};

type Box = { left: number; top: number; width: number; height: number };
const sameBox = (a: Box, b: Box) =>
  a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;

/** Whether two draws put the chips in the same places: field by field, as a keystroke draws again. */
function sameLayout(a: ChipLayout, b: ChipLayout): boolean {
  if (!sameBox(a.box, b.box) || a.places.length !== b.places.length) return false;
  return a.places.every((p, i) => {
    const q = b.places[i];
    return (
      q !== undefined &&
      p.start === q.start &&
      p.end === q.end &&
      p.text === q.text &&
      p.rects.length === q.rects.length &&
      p.rects.every((r, j) => {
        const o = q.rects[j];
        return o !== undefined && sameBox(r, o);
      })
    );
  });
}

const px = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

/** Holds the field's tokens and draws them on `overlay`, an element beside the field in its positioned box. */
export function holdTokens(
  field: HTMLTextAreaElement,
  overlay: HTMLElement,
  composing: { readonly current: boolean },
  texts: readonly string[],
  onChips?: (layout: ChipLayout) => void,
): Tokens {
  const doc = field.ownerDocument;
  const view = doc.defaultView;
  let listed = texts;
  let value = field.value;
  // what the field held as the menu's chunk arrived: a command standing alone is a token, as after an undo
  let tokens: Token[] = scanTokens(value, listed, []);
  let pending: Token | null = null;
  const text = doc.createTextNode("");
  // the chips last told, so a draw that moves none tells nothing; null before the first
  let told: ChipLayout | null = null;
  const tell = (places: ChipPlace[]) => {
    const box = {
      left: field.offsetLeft,
      top: field.offsetTop,
      width: overlay.offsetWidth,
      height: overlay.offsetHeight,
    };
    const layout = { box, places };
    if (
      told !== null &&
      (places.length === 0 ? told.places.length === 0 : sameLayout(told, layout))
    )
      return;
    told = layout;
    onChips?.(layout);
  };

  /** The overlay laid over the field, the field's words in it, and a box behind each token. */
  const draw = () => {
    const shown = standing(value, tokens);
    if (shown.length === 0) {
      if (overlay.firstChild !== null) overlay.replaceChildren();
      tell([]);
      return;
    }
    const style = view?.getComputedStyle(field);
    if (style !== undefined) {
      for (const p of FACE) overlay.style[p] = style[p];
      overlay.style.transform = style.transform;
    }
    // as a textarea keeps them: line breaks and runs of spaces stand, so a box after Shift+Enter or two spaces is
    // drawn where the words are (the stylesheet says so too)
    overlay.style.whiteSpace = "pre-wrap";
    const bx = px(style?.borderLeftWidth ?? "") + px(style?.borderRightWidth ?? "");
    const by = px(style?.borderTopWidth ?? "") + px(style?.borderBottomWidth ?? "");
    overlay.style.left = `${field.offsetLeft}px`;
    overlay.style.top = `${field.offsetTop}px`;
    overlay.style.width = `${field.clientWidth + bx}px`;
    overlay.style.height = `${field.clientHeight + by}px`;
    // the trailing mark keeps a last empty line, as the field has one after a line break
    text.data = `${value}\u200b`;
    if (text.parentNode !== overlay) overlay.replaceChildren(text);
    overlay.scrollTop = field.scrollTop;
    const base = overlay.getBoundingClientRect();
    const left = base.left + overlay.clientLeft - overlay.scrollLeft;
    const top = base.top + overlay.clientTop - overlay.scrollTop;
    const boxes: HTMLElement[] = [];
    const places: ChipPlace[] = [];
    for (const t of shown) {
      if (t.end > value.length) continue;
      const range = doc.createRange();
      range.setStart(text, t.start);
      range.setEnd(text, t.end);
      const chip = isChipText(t.text);
      const rects: ChipPlace["rects"][number][] = [];
      // one box for each line the token's characters stand on; a paper's chip set inside its line
      for (const r of range.getClientRects()) {
        const inset = chip && r.height > 4 * CHIP_INSET ? CHIP_INSET : 0;
        const box = doc.createElement("span");
        box.className = "room-token";
        if (chip) box.dataset["paper"] = "";
        // a chip's box a pixel in from each side too, so two chips a space apart read as two
        const side = inset === 0 ? 0 : 1;
        box.style.left = `${r.left - left + side}px`;
        box.style.top = `${r.top - top + inset}px`;
        box.style.width = `${r.width - 2 * side}px`;
        box.style.height = `${r.height - 2 * inset}px`;
        boxes.push(box);
        if (chip)
          rects.push({
            left: r.left - base.left,
            top: r.top - base.top + inset,
            width: r.width,
            height: r.height - 2 * inset,
          });
      }
      if (chip) places.push({ start: t.start, end: t.end, text: t.text, rects });
    }
    overlay.replaceChildren(...boxes, text);
    overlay.scrollTop = field.scrollTop;
    tell(places);
  };

  /** The field's value read again: the tokens moved across the edit, a pick's made, and after undo or redo, the
   * tokens' texts found again. */
  const read = (history: boolean) => {
    const next = field.value;
    if (next === value && pending === null && !history) return;
    let moved = shiftTokens(value, next, tokens);
    value = next;
    if (pending !== null) {
      moved = withPick(next, moved, pending);
      pending = null;
    }
    tokens = history ? scanTokens(next, listed, moved) : moved;
    draw();
  };

  const onInput = (e: Event) => {
    const kind = (e as InputEvent).inputType ?? "";
    read(kind === "historyUndo" || kind === "historyRedo");
  };

  /** A replacement the system makes in a token is refused: macOS's smart quotes turn a quoted paper's closing `"`
   * into `”` as the pick puts it in, inside the pick's own insertText, or when a word is typed against it, and the
   * token is lost (WKWebView, #117 M5).
   * The range isn't read from target ranges (a textarea's are no offsets in its value, and the run logged none): while
   * the pick's words stand in the field unread, a replacement can only be in them; otherwise it is the selection, as
   * WebKit selects what it replaces (Tamil99's vowel signs, a spelling fix). One that starts at or after a token's end is let be. */
  const onBeforeInput = (e: Event) => {
    const ev = e as InputEvent;
    // Not composing.current: WebKit's smart quotes come after the composition's words are in and before its
    // compositionend, flagged as no composition (the M5-hi log, step 10). An input method's own is flagged.
    if (ev.inputType !== "insertReplacementText" || ev.isComposing) return;
    const p = pending;
    if (p !== null && field.value.slice(p.start, p.end) === p.text) {
      e.preventDefault();
      return;
    }
    const start = field.selectionStart;
    const end = field.selectionEnd;
    if (field.value !== value) read(false);
    if (start === end) {
      // A collapsed caret: WebKit's smart quotes ask with the caret after the words, not on the quote they replace
      // (the M5-hi log: the quote at 37, the caret at [39, 39] after a space, or at [47, 47] after a word typed against
      // it). A curly quote replaces the last straight one before the caret: refused when that one is a token's. Any
      // other replacement at a collapsed caret is let be (Tamil99's vowel signs, a spelling fix, the lawyer's own quotes).
      const straight = STRAIGHT[ev.data ?? ""];
      const at =
        straight === undefined || start === 0 ? -1 : field.value.lastIndexOf(straight, start - 1);
      if (at >= 0 && tokens.some((t) => t.start <= at && at < t.end)) e.preventDefault();
      return;
    }
    if (tokens.some((t) => start < t.end && end > t.start)) e.preventDefault();
  };

  /** Selects the range and deletes it through the engine, so undo brings it back. */
  const remove = (
    t: { start: number; end: number },
    kind: "deleteContentBackward" | "deleteContentForward",
  ) => {
    const was = field.value;
    field.setSelectionRange(t.start, t.end);
    const ok = typeof doc.execCommand === "function" && doc.execCommand("delete");
    if (!ok || field.value === was) {
      // no undo-keeping edit in this engine (happy-dom): take the words out, and tell the field's listeners
      field.setRangeText("", t.start, t.end, "end");
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: kind }));
    }
  };
  const mac = /Mac|iPhone|iPad/.test(view?.navigator.platform ?? "");

  const onKey = (e: KeyboardEvent) => {
    if (composing.current || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
    const at = field.selectionStart;
    if (at !== field.selectionEnd) return;
    const live = standing(value, tokens);
    // a word delete, Option or Ctrl with Backspace or Delete, that would cut into a token takes it whole, as
    // Backspace does; macOS's Ctrl+H is Backspace. Cmd with Backspace deletes to the line's start, whole tokens only
    if ((e.altKey || e.ctrlKey) && !e.metaKey && (e.key === "Backspace" || e.key === "Delete")) {
      const forward = e.key === "Delete";
      const r = wordDelete(value, live, at, forward);
      if (r === null) return;
      e.preventDefault();
      remove(r, forward ? "deleteContentForward" : "deleteContentBackward");
      return;
    }
    const ctrlH = mac && e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === "h";
    if (ctrlH) {
      const t = tokenEndingAt(live, at);
      if (t !== undefined) {
        e.preventDefault();
        remove(t, "deleteContentBackward");
      }
      return;
    }
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    const before = tokenEndingAt(live, at);
    const after = tokenStartingAt(live, at);
    if (e.key === "Backspace" && before !== undefined) {
      e.preventDefault();
      remove(before, "deleteContentBackward");
    } else if (e.key === "Delete" && after !== undefined) {
      e.preventDefault();
      remove(after, "deleteContentForward");
    } else if (e.key === "ArrowLeft" && !e.shiftKey && before !== undefined) {
      e.preventDefault();
      field.setSelectionRange(before.start, before.start);
    } else if (e.key === "ArrowRight" && !e.shiftKey && after !== undefined) {
      e.preventDefault();
      field.setSelectionRange(after.end, after.end);
    }
  };

  // the selection as it last rested, so an end that moves into a token goes on the way it was going
  let last: { start: number; end: number } | null = null;
  /** The caret out of any token it stands in, a selection's ends out of tokens the way they travelled. */
  const snap = () => {
    if (composing.current || doc.activeElement !== field) return;
    if (tokens.length > 0) {
      // a selection change can come before the input event that moved the words under it
      if (field.value !== value) read(false);
      const to = snapped(standing(value, tokens), field.selectionStart, field.selectionEnd, last);
      if (to !== null)
        field.setSelectionRange(to.start, to.end, field.selectionDirection ?? undefined);
    }
    last = { start: field.selectionStart, end: field.selectionEnd };
  };

  const onScroll = () => {
    if (tokens.length === 0) return;
    overlay.scrollTop = field.scrollTop;
    // a chip's icon and × stand outside the overlay's own scroll: drawn again where the chip now shows
    if (told !== null && told.places.length > 0) draw();
  };
  const resized = typeof ResizeObserver === "function" ? new ResizeObserver(() => draw()) : null;
  resized?.observe(field);
  const fonts = (doc as Document & { fonts?: FontFaceSet }).fonts;

  field.addEventListener("beforeinput", onBeforeInput);
  field.addEventListener("input", onInput);
  field.addEventListener("keydown", onKey);
  field.addEventListener("keyup", snap);
  field.addEventListener("pointerup", snap);
  field.addEventListener("scroll", onScroll);
  doc.addEventListener("selectionchange", snap);
  fonts?.addEventListener?.("loadingdone", draw);
  draw();

  return {
    now: () => standing(value, tokens),
    held: () => tokens,
    expect: (start, t) => {
      pending = { start, end: start + t.length, text: t };
    },
    texts: (next) => {
      listed = next;
      const kept = stillListed(tokens, next);
      if (kept.length === tokens.length) return;
      tokens = kept;
      draw();
    },
    sync: () => read(false),
    rescan: () => read(true),
    remove: (range) => remove(range, "deleteContentBackward"),
    stop: () => {
      field.removeEventListener("beforeinput", onBeforeInput);
      field.removeEventListener("input", onInput);
      field.removeEventListener("keydown", onKey);
      field.removeEventListener("keyup", snap);
      field.removeEventListener("pointerup", snap);
      field.removeEventListener("scroll", onScroll);
      doc.removeEventListener("selectionchange", snap);
      fonts?.removeEventListener?.("loadingdone", draw);
      resized?.disconnect();
      overlay.replaceChildren();
    },
  };
}

/** A chip's × pressed: the chip that stands now, its place read from the field again, as the layout it was pressed on
 * can be a draw behind the words (a change with no draw yet); the one of its text nearest where it showed. None when
 * the chip has gone. */
export function removeChip(tokens: Tokens | null, place: { start: number; text: string }): void {
  if (tokens === null) return;
  tokens.sync();
  let best: Token | null = null;
  for (const t of tokens.now())
    if (
      t.text === place.text &&
      (best === null || Math.abs(t.start - place.start) < Math.abs(best.start - place.start))
    )
      best = t;
  if (best !== null) tokens.remove(best);
}
