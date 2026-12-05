import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { Button } from "../ui/button.tsx";
import { IconArrowUp, IconAttach, IconStop } from "../icons/icons.tsx";
import { motionAllowed, useDisplay } from "../lib/display.ts";
import { late } from "../lib/late.ts";
import { useThreadWords } from "../lib/words-thread.ts";
import type { Paper } from "./matter.ts";
import { dur, ease } from "./motion.ts";
import { mayTakeFocus, pressOwn, replaceAll } from "./composer-edit.ts";
import { copyPapers, FieldPapers, pastePapers } from "./composer-papers.ts";
import { useFieldFit } from "./composer-fit.ts";
import { sendsOnEnter } from "./composer-keys.ts";
import type { MenuShown } from "./composer-menu.tsx";
import { useRoom } from "./room-scope.ts";
import { PaperChips } from "./paper-chips.tsx";
import { PasteChips } from "./paste-chips.tsx";
import { usePasteChips } from "./paste-chips-state.ts";
import { chipOf, EMPTY_DRAFT, joinDrafts, sentOf, type Draft } from "./paste-chips-logic.ts";
import { chipsFor, draftIn, pasteLong, undone } from "./composer-paste.ts";
import type { ComposerHandle } from "./composer-handle.ts";
import { SafeWorkspaceLine } from "./safe-workspace-line.tsx";
import { Say } from "./say.tsx";
import { StatusLine, type ConfigMenu, type PlanChoice, type StatusBack } from "./status-line.tsx";
import type { ReadyHint } from "./status-line.tsx";
import { WorkingLine, WorkingSaid, WorkingTime, type WorkingState } from "./working-line.tsx";

export type { ConfigMenu, PlanChoice, ReadyHint, StatusBack } from "./status-line.tsx";
export type { Draft } from "./paste-chips-logic.ts";
export type { ComposerHandle } from "./composer-handle.ts";

/** One of the agent's commands, as ACP's `available_commands_update` lists it and the session's header carries it
 * (`HeaderEntry.commands`, passed as it is): its name without the slash, what it does, and a hint for its input. */
export type SlashCommand = { name: string; description: string; input_hint?: string };

/** One thing `@` can mention, as the room gives it: a paper of the matter. `id` is what a send names it by (the
 * paper's FileRefId), `label` the row's first line (its file name), `detail` its second (its folder), and `text` what
 * the token reads after its `@` (its path in the matter folder), quoted when it holds a space, a bracket or a quote.
 * The composer knows nothing more of it. */
export type MentionItem = { id: string; label: string; detail?: string | undefined; text: string };

/** What a load gives: the things, and whether the list stops short of all there are (H8's 2,000 cap). */
export type MentionList = { items: readonly MentionItem[]; partial?: boolean | undefined };

/** Where the `@` menu's things come from. `load` is called each time `@` opens the menu; the room caches, so a call
 * may answer at once. Until the first answer the menu says it is loading; a rejection, with nothing loaded before,
 * says the list couldn't be read. */
export type Mentions = { load: () => Promise<MentionList> };

/** The `/` and `@` menus, their filtering and caret measurement, and the tokens: one late chunk, loaded as the
 * field is first focused. */
const ComposerMenu = lazy(() =>
  late(import("./composer-menu.tsx").then((m) => ({ default: m.ComposerMenu }))),
);

const NO_COMMANDS: readonly SlashCommand[] = [];

/** A paper added to the question, as a small raised pill on the field's well: the paper book page glyph, its short
 * title and page, and a press to take it off again. */
export type QuestionPaper = Pick<Paper, "id" | "title" | "pb">;

/** The working line opens upward from the field in 240 ms on the spring: the well grows from the field's own
 * height to take the row, whose words are already on it. Once, as Clauseo starts; its words change in place after. */
function useOpening(ref: RefObject<HTMLDivElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const node = ref.current;
    const row = node?.firstElementChild;
    if (node == null || !(row instanceof HTMLElement) || !on || !motionAllowed()) return;
    const r = getComputedStyle(node).borderTopLeftRadius;
    const h = Math.round(row.offsetHeight);
    node.animate(
      [{ clipPath: `inset(${h}px 0 0 0 round ${r})` }, { clipPath: `inset(0 0 0 0 round ${r})` }],
      { duration: dur("grow"), easing: ease("spring") },
    );
    row.animate([{ transform: "translateY(14px)" }, { transform: "none" }], {
      duration: dur("grow"),
      easing: ease("spring"),
    });
  }, [ref, on]);
}

export type ComposerProps<V extends string = string> = {
  /** "Took 38 seconds" once an answer is done, or nothing before the first. */
  took: string | null;
  plan: string;
  hint: ReadyHint | null;
  /** While Clauseo works, or while an error or a wait stands: the working line, the well's top row. With nothing
   * running it stands in the status line's place; while an answer runs the status line stays over it. */
  working?: WorkingState | null;
  /** Whether the working line opens with its motion, as it does when Clauseo starts. */
  opening?: boolean;
  /** Clauseo is answering: Stop stands where Ask stood. */
  busy?: boolean;
  onStop?: () => void;
  /** What the composer starts with, such as the conversation's draft: a string is typed words for the field (as
   * setText takes them), and a Draft brings its chips too. Read once, as the field mounts: key the composer to start
   * it again with other words. */
  initialText?: string | Draft;
  /** Hears what the composer holds after each change, an input method's composing included: the field's words and
   * the long pastes' texts apart (a Draft), and whether it holds no words at all. Read `empty` rather than trimming:
   * a trim of a long paste would copy it on every keystroke. */
  onInput?: (draft: Draft, empty: boolean) => void;
  /** The handle: focus, the field's words, and setting or clearing them so undo survives. */
  ref?: Ref<ComposerHandle>;
  papers?: readonly QuestionPaper[];
  onRemovePaper?: (id: string) => void;
  choice?: PlanChoice<V>;
  /** The agent's model and effort on the status line, after the plan; none by default. */
  menus?: readonly ConfigMenu[] | undefined;
  /** The way back from a plan held for the next message, on the status line; none by default. */
  back?: StatusBack | null;
  /** Keys the field passes on first, before its own Enter. True when one was taken, and its default is prevented.
   * While an input method composes it hears nothing: every key is the input method's then. */
  onKeyCommand?: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** The field's id, unique on the page. */
  id?: string;
  /** The one act left before the field can take a question, such as signing in to a plan: it stands in the field's
   * row in place of the words, Attach files and Ask, on the same well. */
  gate?: ReactNode;
  /** Words in the room's line's place, such as the fine print before signing in; false for no line at all. */
  line?: ReactNode | false;
  /** The Safe workspace line says Clauseo changes the matter's files without asking: set by the host's D2d signal. */
  worksOnItsOwn?: boolean;
  /** No matter open: the field, Attach files and Ask take nothing. */
  disabled?: boolean;
  /** data-testid on the field, Ask, Stop, the working line's row, and the `/` or `@` menu and each of its rows. */
  testIds?: {
    field?: string;
    ask?: string;
    stop?: string;
    working?: string;
    menu?: string;
    menuItem?: string;
  };
  /** The agent's commands, for the `/` menu: `/` at the field's start or after a space opens it at the caret, and a
   * list replaced while it is open is read again. Without them `/` is only a character. */
  commands?: readonly SlashCommand[];
  /** The things `@` can mention, for the `@` menu: `@` at the field's start or after a space opens it at the caret,
   * loading them then. A pick is a token, and `mentioned` on the handle says which stand in the field. Without them
   * `@` is only a character. */
  mentions?: Mentions | undefined;
  /** Questions drawn from the matter's papers, offered over an empty field: a press puts one in the field. */
  prompts?: { label: string; items: readonly { text: string }[] };
  /** A quiet note under the field, above the room's line, such as the plan running low. Optional. */
  notice?: ReactNode;
  /** What waits above the composer, such as the messages queued while Clauseo works. */
  queue?: ReactNode;
  /** The line above the field, with its own acts at its right end, such as what Send now does with Send now and Queue
   * while Clauseo works. The field's row holds only Attach files and Ask, or Stop in Ask's place, so the field never
   * changes width. */
  acts?: ReactNode;
  /** The field's placeholder and name, where the room isn't a matter's: the scratch matter's "Ask a quick question". */
  placeholder?: string;
  /** Ask, pressed, or Enter with nothing composing, with what the field holds. Enter is always the composer's: it
   * never breaks the line (Shift+Enter does), even when busy or empty; whether anything goes is the caller's call. */
  onAsk?: (text: string) => void;
  /** Attach files, pressed: the paperclip at the field's start, which brings files from the computer into the matter.
   * It shows only when given. */
  onAttach?: () => void;
  /** Attach files can't be pressed now (an answer runs, and the matter takes no copy until it ends); it stays in
   * place, so the field never moves. */
  attachDisabled?: boolean;
};

/** The composer: the status line or the working line, then a field set into the work's surface, Attach files as a
 * quiet icon button, the lawyer's own words at 17 on 26 at 600, and Ask, or Stop while Clauseo works; then the
 * room's line under it, with the lock. */
export function Composer<V extends string = string>({
  took,
  plan,
  hint,
  working = null,
  opening = false,
  busy = false,
  onStop,
  initialText = "",
  onInput,
  ref,
  papers = [],
  onRemovePaper,
  choice,
  menus,
  back = null,
  onKeyCommand,
  id = "ask",
  gate,
  line,
  worksOnItsOwn = false,
  disabled = false,
  testIds,
  commands,
  mentions,
  prompts,
  notice,
  queue,
  acts,
  placeholder,
  onAsk,
  onAttach,
  attachDisabled = false,
}: ComposerProps<V>) {
  const w = useThreadWords();
  const room = useRoom();
  // the one thing the composer draws from the words: whether there are any, for Ask and the questions to ask. It
  // changes only when the field fills or empties, so a keystroke renders nothing
  // pinned at mount: React writes a textarea's defaultValue (its text child) on every commit, and the caller's draft
  // changes as the lawyer types, so passing the prop through would rewrite the field's child mid-composition
  // a draft's long pastes come back as their chips (paste-chips.tsx), as they were, and its typed words into the field
  const [start] = useState(() => draftIn(initialText));
  // the field's papers, each shown as a chip and going as its `@` token (composer-papers.ts)
  const [fieldPapers] = useState(() => new FieldPapers());
  const initial = fieldPapers.toChips(start.typed, start.papers);
  const chips = usePasteChips(start.pastes.map(chipOf));
  const [boxEmpty, setEmpty] = useState(() => initial.trim() === "");
  const empty = boxEmpty && chips.list.length === 0;
  const area = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  // what the composer holds, its words and chips apart: per keystroke, with no copy of a long paste
  // chips go as their papers' `@` tokens, with the papers beside the words; a field with none reads as it is
  const draft = (): Draft => {
    const value = area.current?.value ?? "";
    const named = fieldPapers.inText(value);
    const typed = fieldPapers.toWire(value);
    return named.length === 0
      ? { typed, pastes: chips.pastes() }
      : { typed, pastes: chips.pastes(), papers: named };
  };
  // all the composer holds as the one string it goes as: built only to send, or to check what was sent
  const asked = () => sentOf(draft());
  // a clear asked for while an input method composed: what the field held then, cleared at the composition's end
  // only if the field still holds it
  const clearAfter = useRef<string | null>(null);
  // a fill asked for while an input method composed: put in at the composition's end, if the field is empty then
  const fillAfter = useRef<string | Draft | null>(null);
  // words to add asked for while an input method composed: added at the composition's end
  const appendAfter = useRef<Draft | null>(null);
  // fits the field to its words; `grow` after an input event, when words only put in can only keep or grow it
  const fitRef = useRef<(grow?: boolean, kind?: string) => void>(() => {});
  // the words as the field was last fitted to them
  const fitted = useRef(initial);
  // the menu's chunk is asked for as the field is first focused with commands to list, with what the field held
  // then, so a `/` typed before it lands is read as it lands; the chunk reads it once
  const [armed, setArmed] = useState<HTMLTextAreaElement | null>(null);
  const held = useRef<string | null>(null);
  const [shown, setShown] = useState<MenuShown>(null);
  // the menu's chunk reads the field again through this after an edit made in place, so its tokens follow
  const tokenSync = useRef<(() => void) | null>(null);
  // the menu's chunk answers the handle's `mentioned` through this; before it lands there are no tokens
  const picks = useRef<(() => readonly MentionItem[]) | null>(null);
  // how the menu's chunk, once it has landed, finds the chips of papers the handle put in
  const rescan = useRef<(() => void) | null>(null);
  const hasCommands = commands !== undefined && commands.length > 0;
  const hasMenu = hasCommands || mentions !== undefined;
  // commands that arrive while the field already has the focus arm it too, but with nothing to read as the chunk
  // lands: a `/re` run typed before the list came is old words, and only the next insertion opens the menu
  useEffect(() => {
    const a = area.current;
    if (hasMenu && a !== null && a.ownerDocument.activeElement === a) setArmed((was) => was ?? a);
  }, [hasMenu]);
  const gated = gate !== undefined;
  // the room's field is the one the lawyer can see: hidden under a gate, it is no field for the room's keys or focus
  const fieldRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      area.current = node;
      if (node === null || gated) return;
      return room.nodes.slot("field")(node);
    },
    [room, gated],
  );
  const entry = useRef<HTMLDivElement>(null);
  // the field's drawn box: the menu stands 4 px clear of it
  const frameRef = useRef<HTMLDivElement>(null);
  const fieldId = room.id(id);
  const isWorking = working !== null;
  useOpening(entry, isWorking && opening);
  const { lang, textSize, platform } = useDisplay();
  useFieldFit(area, fitted, fitRef, lang, textSize);
  // the field takes a second line, and more, when what it holds needs one, the placeholder too: on a narrow window or
  // at a large text size the words wrap rather than hide. At one line it keeps the stylesheet's own height.
  // after every change to the words, typed, composed, undone or set through the handle: fit the field to them, say
  // whether it holds any, and tell the room
  const changed = (typed = false, kind?: string) => {
    const a = area.current;
    if (a === null) return;
    fitRef.current(typed, kind);
    tokenSync.current?.();
    const none = a.value.trim() === "";
    setEmpty(none);
    onInput?.(draft(), none && !chips.has());
  };
  // the field's words and the chips together set to `next`, as it holds them apart: the chips first, so the field's
  // input event reads them, and one undo step for both (usePasteChips); a field the engine left as it was is told here
  const replace = (a: HTMLTextAreaElement, next: Draft, focus: boolean, inPlace = false) => {
    const typed = fieldPapers.toChips(next.typed, next.papers);
    const was = a.value;
    const step = chips.set(chipsFor(chips.now(), next.pastes), typed);
    if (inPlace) a.value = typed;
    const engine = !inPlace && replaceAll(a, typed, focus);
    if (step !== null) step.engine = engine && was !== typed;
    if (!engine || was === typed) changed();
    // words given back with their papers: the tokens find their chips
    if ((next.papers?.length ?? 0) > 0) rescan.current?.();
  };
  const put = (next: string | Draft) => {
    const a = area.current;
    if (a === null) return;
    replace(a, draftIn(next), true);
    a.focus();
  };
  const clear = (only?: string, inPlace = false) => {
    const a = area.current;
    if (a === null || (only !== undefined && asked() !== only)) return;
    if (composing.current) {
      // select-all and delete inside a composition would break it: wait for its end
      clearAfter.current = asked();
      return;
    }
    replace(a, EMPTY_DRAFT, mayTakeFocus(a), inPlace);
    // an accepted send: its chips went, and no undo brings them back to go twice
    if (only !== undefined) chips.forget();
  };
  const fill = (text: string | Draft, inPlace = false) => {
    const a = area.current;
    if (a === null) return;
    if (composing.current) {
      // inserting inside a composition would break it: wait for its end
      fillAfter.current = text;
      return;
    }
    if (a.value !== "" || chips.has()) return;
    replace(a, draftIn(text), mayTakeFocus(a), inPlace);
  };
  // words added after what the field holds, a blank line between, the caret and the focus left where they are: through
  // the engine at the field's end while the lawyer is in it (one undo step), in place otherwise; into an empty field as
  // fill puts them. While an input method composes it waits for the composition's end.
  const append = (text: string | Draft, inPlace = false) => {
    const a = area.current;
    if (a === null) return;
    const next = draftIn(text);
    if (composing.current) {
      const held = appendAfter.current;
      appendAfter.current = held === null ? next : joinDrafts(held, next, "\n\n");
      return;
    }
    if (a.value === "" && !chips.has()) {
      replace(a, next, mayTakeFocus(a), inPlace);
      return;
    }
    // in the field's own words: its chips as chips, and the words added with theirs
    const shownNext = { ...next, typed: fieldPapers.toChips(next.typed, next.papers) };
    const joined = joinDrafts({ typed: a.value, pastes: chips.pastes() }, shownNext, "\n\n");
    const { selectionStart, selectionEnd, selectionDirection } = a;
    const focused = a.ownerDocument.activeElement === a;
    const step = chips.set(chipsFor(chips.now(), joined.pastes), joined.typed);
    const tail = joined.typed.slice(a.value.length);
    let engine = false;
    if (!inPlace && focused && tail !== "" && typeof a.ownerDocument.execCommand === "function") {
      a.setSelectionRange(a.value.length, a.value.length);
      engine = a.ownerDocument.execCommand("insertText", false, tail) && a.value === joined.typed;
    }
    if (!engine) a.value = joined.typed;
    a.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    if (step !== null) step.engine = engine;
    if (!engine) changed();
    if ((next.papers?.length ?? 0) > 0) rescan.current?.();
  };
  // the held clear, fill and append, once the composition is over; in place when the field is losing focus, which it
  // never takes back
  const settle = (inPlace: boolean) => {
    const held = clearAfter.current;
    clearAfter.current = null;
    if (held !== null) clear(held, inPlace);
    const filling = fillAfter.current;
    fillAfter.current = null;
    if (filling !== null) fill(filling, inPlace);
    const adding = appendAfter.current;
    appendAfter.current = null;
    if (adding !== null) append(adding, inPlace);
  };
  // papers put in as tokens at the field's end, a space before them unless the words end in one; through the engine,
  // so one undo takes them back. The focus comes to the field, which arms the menu's chunk: it finds them as it lands
  const mention = (items: readonly MentionItem[]) => {
    const a = area.current;
    if (a === null || items.length === 0 || composing.current) return;
    const words = `${a.value === "" || /\s$/u.test(a.value) ? "" : " "}${items
      .map((item) => fieldPapers.textOf(item))
      .join(" ")} `;
    a.focus();
    const at = a.value.length;
    a.setSelectionRange(at, at);
    const was = a.value;
    const doc = a.ownerDocument;
    const ok = typeof doc.execCommand === "function" && doc.execCommand("insertText", false, words);
    const put = a.value.slice(at, at + words.length);
    if (!ok || a.value === was || put !== words) {
      // no undo-keeping edit in this engine (happy-dom), or the system changed the words as they went in (macOS's
      // smart quotes turn a quoted paper's closing `"` into `”`, and the token is lost): put them in as they are, and
      // tell the field's listeners
      const end = ok && a.value !== was ? at + put.length : at;
      a.setRangeText(words, at, end, "end");
      a.dispatchEvent(new Event("input", { bubbles: true }));
    }
    rescan.current?.();
  };
  // made anew each render, as changed reads the caller's onInput: the composer renders rarely, never per keystroke
  useImperativeHandle(ref, () => ({
    focus: () => area.current?.focus(),
    text: asked,
    draft,
    setText: put,
    clear: (only) => clear(only),
    fill: (text) => fill(text),
    append: (text) => append(text),
    mentioned: () => picks.current?.() ?? fieldPapers.inText(area.current?.value ?? ""),
    mention,
  }));
  // the room keeps the composer's height, so what scrolls into view on a phone stands above it, and the turned page
  // stands clear of it
  useEffect(() => {
    const form = room.nodes.get("composer");
    const win = room.nodes.get("window");
    if (form === null || win === null) return;
    let h = -1;
    const ro = new ResizeObserver(() => {
      const next = Math.round(form.offsetHeight);
      if (next === h) return;
      h = next;
      win.style.setProperty("--composer-h", `${next}px`);
    });
    ro.observe(form);
    return () => ro.disconnect();
  }, [room]);
  // the status line: what the last answer took, the plan, the hint, the plan choice, the menus or the way back
  const said = took !== null || plan !== "" || hint !== null;
  const status = said || choice !== undefined || (menus?.length ?? 0) > 0 || back !== null;
  return (
    <form
      ref={room.nodes.slot("composer")}
      className="room-composer"
      data-composer=""
      onSubmit={(e) => {
        e.preventDefault();
        onAsk?.(asked());
      }}
    >
      {queue}
      {prompts !== undefined && prompts.items.length > 0 && empty && gate === undefined && (
        <ul className="room-prompts" aria-label={prompts.label}>
          {prompts.items.map((p) => (
            <li key={p.text}>
              <button type="button" className="room-prompt" onClick={() => put(p.text)}>
                <Say>{p.text}</Say>
              </button>
            </li>
          ))}
        </ul>
      )}
      {acts}
      {/* a status line with nothing to say isn't drawn: no time yet, no plan, no choice and no hint. While an
          answer runs it stays over the working line, so the model and effort in use stay named and can be changed
          for the next message; an error, a wait or a stopped line with nothing running takes its place */}
      {status && (
        <StatusLine
          {...{ took, plan, hint, choice, menus, back }}
          hidden={working !== null && !busy}
        />
      )}
      {/* while Clauseo works the working line is the well's top row, and the field its foot: one set-in region */}
      <div className="room-entry" ref={entry} data-working={working !== null ? "" : undefined}>
        {/* what assistive technology hears of the working line: one status region, mounted as long as the composer
            is and empty while nothing stands, so a line that comes, changes or goes is said once, in place */}
        <span className="sr-only" role="status">
          {working !== null && <WorkingSaid state={working} />}
        </span>
        {working !== null && <WorkingLine state={working} testId={testIds?.working} />}
        <div
          ref={frameRef}
          className="room-field"
          data-papers={papers.length > 0 || chips.list.length > 0 ? "" : undefined}
          data-gate={gate !== undefined ? "" : undefined}
          onPointerDown={(e) => {
            // the whole field takes the pointer, not just its one line of text
            if (gate !== undefined || pressOwn(e.target, e.currentTarget)) return;
            e.preventDefault();
            area.current?.focus();
          }}
        >
          {gate}
          {gate === undefined && (
            <>
              {papers.length > 0 && <PaperChips papers={papers} onRemove={onRemovePaper} />}
              {chips.list.length > 0 && (
                <PasteChips
                  chips={chips.list}
                  onRemove={(id) => {
                    chips.remove(id, area.current?.value ?? "");
                    changed();
                  }}
                  onEmptied={() => area.current?.focus()}
                  onKeyDown={(e) => {
                    // Cmd/Ctrl+Z on a chip's button, as after a remove whose focus went to the next chip: the
                    // chip comes back
                    const a = area.current;
                    if (a !== null)
                      undone(e, chips.undo(e, platform === "mac", a.value, false), a, changed);
                  }}
                />
              )}
              <label className="sr-only" htmlFor={fieldId}>
                {placeholder ?? w.t("Ask about this matter")}
              </label>
            </>
          )}
          {/* under a gate the field stays, hidden, so the words typed and the engine's undo for them are there
              again when the gate goes */}
          <textarea
            hidden={gate !== undefined}
            id={fieldId}
            ref={fieldRef}
            rows={1}
            defaultValue={initial}
            disabled={disabled}
            data-testid={testIds?.field}
            placeholder={placeholder ?? w.t("Ask about this matter")}
            // the `/` and `@` menus: a textarea takes no combobox role and no aria-expanded (ARIA in HTML; axe's
            // aria-allowed-role and aria-allowed-attr), so it says it has a list and, while open, which row is lit
            aria-autocomplete={hasMenu ? "list" : undefined}
            aria-haspopup={hasMenu ? "listbox" : undefined}
            aria-controls={shown?.list}
            aria-activedescendant={shown?.active}
            data-menu={shown !== null ? "" : undefined}
            onFocus={(e) => {
              if (armed !== null || !hasMenu) return;
              held.current = e.currentTarget.value;
              setArmed(e.currentTarget);
            }}
            onInput={(e) => changed(true, (e.nativeEvent as InputEvent).inputType)}
            onPaste={(e) => {
              if (composing.current) return;
              // words copied with chips come back as those chips
              if (pastePapers(e, e.currentTarget, fieldPapers)) {
                rescan.current?.();
                return;
              }
              pasteLong(e, chips, changed);
            }}
            onCopy={(e) => copyPapers(e, e.currentTarget, fieldPapers, false)}
            onCut={(e) => copyPapers(e, e.currentTarget, fieldPapers, true)}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
              // a clear held for the composition runs once the engine has settled the value, as the spike's
              // triggers do
              if (
                clearAfter.current !== null ||
                fillAfter.current !== null ||
                appendAfter.current !== null
              )
                setTimeout(() => settle(false), 0);
            }}
            onBlur={() => {
              // a composition the engine ended without its compositionend must not hold Enter, or a clear, for
              // good
              composing.current = false;
              settle(true);
            }}
            onKeyDown={(e) => {
              // Cmd/Ctrl+Z taking back a clear, fill or set takes its chips back too; a chip removed comes back, and
              // a chip just pasted goes
              const a = e.currentTarget;
              if (undone(e, chips.undo(e, platform === "mac", a.value, true), a, changed)) return;
              const key = {
                key: e.key,
                shiftKey: e.shiftKey,
                isComposing: composing.current || e.nativeEvent.isComposing,
                keyCode: e.keyCode,
              };
              // while an input method composes, every key is its own: an Enter commits its candidate. A key the open
              // menu took (its listener on the field runs first) is the menu's
              if (key.isComposing || key.keyCode === 229 || e.nativeEvent.defaultPrevented) return;
              if (onKeyCommand?.(e) === true) {
                e.preventDefault();
                return;
              }
              if (!sendsOnEnter(key)) return;
              e.preventDefault();
              onAsk?.(asked());
            }}
          />
          {armed !== null && hasMenu && !gated && !disabled && (
            <Suspense fallback={null}>
              <ComposerMenu
                field={armed}
                commands={commands ?? NO_COMMANDS}
                mentions={mentions}
                composing={composing}
                held={held}
                onShown={setShown}
                sync={tokenSync}
                picks={picks}
                papers={fieldPapers}
                rescan={rescan}
                testIds={{ menu: testIds?.menu, item: testIds?.menuItem }}
                frame={frameRef}
              />
            </Suspense>
          )}
          {gate === undefined && (
            <>
              {onAttach !== undefined && (
                <Button
                  kind="quiet"
                  shape="icon"
                  className="room-field-add"
                  aria-label={w.th("Attach files")}
                  title={w.th("Attach files")}
                  disabled={disabled || attachDisabled}
                  onClick={onAttach}
                  data-testid="attach"
                >
                  <IconAttach size={16} />
                </Button>
              )}
              {working !== null && <WorkingTime state={working} />}
              {busy ? (
                <Button
                  kind="tone"
                  className="room-field-ask"
                  aria-label={w.th("Stop the answer")}
                  onClick={onStop}
                  data-testid={testIds?.stop}
                >
                  <IconStop size={16} />
                  <span className="deva-nudge">{w.t("Stop")}</span>
                </Button>
              ) : (
                <Button
                  kind="primary"
                  type="submit"
                  className="room-field-ask"
                  disabled={disabled || empty}
                  data-testid={testIds?.ask}
                >
                  <IconArrowUp size={16} />
                  {w.t("Ask")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      {notice}
      {line !== false && (
        <p className="room-line">{line ?? <SafeWorkspaceLine worksOnItsOwn={worksOnItsOwn} />}</p>
      )}
    </form>
  );
}
