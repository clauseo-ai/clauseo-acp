// Bringing a file or folder from elsewhere on the computer into the open matter, as the room drives it: the line over
// the composer (bring-in-line.tsx) shows this model's view. The words in the field offer it for a path they hold
// (paths.ts), or hint at how for a place named with no path; a drop of files on the window (the desktop's
// `clauseo-drop`, crates/desktop/src/bring_in.rs) brings them in at once. Either way the host previews the paths
// (`preview_bring_in`: what each is, where its copy goes, or why it can't come in) and `bring_in` copies what is ready,
// after the desktop's own native confirm, which the lawyer answers; nothing here can copy without it. The composer's
// Attach files asks the host to open the native file picker instead (`pick_bring_in`): the host previews what the
// lawyer chose there, and copies it with no second confirm (decision record 0067); a closed picker changes nothing. A
// typed path's copy takes its place in the field, by its name in the matter; a drop's and an attachment's copies go at
// the field's end as `@` tokens, as the `@` menu's picks do, each paper found by its path in the matter's list (a
// folder, or a paper the list doesn't name yet, by its quoted name).
import type { ErrorCode } from "@clauseo/components/lib/words-errors.ts";
import { internalError, toHostError, type HostTransport } from "../../transport/host-transport.ts";
import type { MentionItem } from "@clauseo/components/clauseo/composer.tsx";
import type {
  BringInItem,
  BringInPicked,
  BringInPreview,
  BringInRefusal,
  HostQuery,
  MatterId,
} from "../../transport/protocol.ts";
import { pathsIn, namesComputerPlace, type Candidate, type FoundPath } from "./paths.ts";

/** The most paths one drop brings in: the preview's own limit. */
export const DROP_MAX = 20;

/** One item that can't come in, and why. */
export type Refused = { name: string; why: BringInRefusal };

/** What the folders brought in left out, by why: hidden or a program's, over the size cap, a name a matter can't hold. */
export type LeftOut = { hidden: number; big: number; names: number };

/** Nothing left out. */
export const NONE_LEFT_OUT: LeftOut = { hidden: 0, big: 0, names: 0 };

/** What the line shows. */
export type BringInView =
  /** Nothing. */
  | { kind: "idle" }
  /** The field holds a path: the offer names it when it can tell its name (offerName), else says "this path". */
  | { kind: "offer"; name: string | null }
  /** The field names a place on the computer with no path. */
  | { kind: "hint" }
  /** Files are dragged over the window. */
  | { kind: "drag" }
  /** Files were dropped with no matter open, or more than DROP_MAX dropped or attached at once. */
  | { kind: "no_matter" }
  | { kind: "too_many"; via: "drop" | "attach" }
  | { kind: "checking" }
  | { kind: "bringing" }
  /** What came in (its names in the matter), what a folder left out, and what couldn't come in. */
  | { kind: "done"; names: readonly string[]; leftOut: LeftOut; refused: readonly Refused[] }
  /** The copy failed part way: what came in before (its names in the matter) of how many, and what couldn't come in. */
  | { kind: "partial"; placed: readonly string[]; of: number; refused: readonly Refused[] }
  /** Nothing could come in. */
  | { kind: "refused"; refused: readonly Refused[] }
  /** The copy failed or the preview went stale, by the host's code. */
  | { kind: "failed"; code: ErrorCode };

const IDLE: BringInView = { kind: "idle" };
const DRAG: BringInView = { kind: "drag" };

/** What the model needs of the composer's field: its typed words, read and set again. */
export type Field = {
  typed: () => string;
  /** Puts `typed` in the field's typed words, keeping its long pastes. */
  setTyped: (typed: string) => void;
  /** Adds `text` at the field's end. */
  append: (text: string) => void;
  /** Puts papers at the field's end as `@` tokens. */
  mention: (items: readonly MentionItem[]) => void;
};

/** The matter's papers among `paths` (paths in the matter folder), as `@` mentions, in the order of `paths`; a path
 * the matter's list doesn't hold is left out. */
export type PapersOf = (
  matter: MatterId,
  paths: readonly string[],
) => Promise<readonly MentionItem[]>;

type Transport = Pick<HostTransport, "query" | "dispatch">;

/** What the line reads of the model: its view, and its two presses. */
export type BringInLineModel = Pick<BringIn, "view" | "subscribe" | "dismiss" | "bringTyped">;

/** A model that shows `view` and does nothing, for the copy review's states. */
export const fixedModel = (view: BringInView): BringInLineModel => ({
  view: () => view,
  subscribe: () => () => {},
  dismiss: () => {},
  bringTyped: async () => {},
});

/** A name as the field and the line give it: in curly quotes. */
export const quoted = (name: string): string => `“${name}”`;

export class BringIn {
  /** What the line shows with no drag over the window. */
  #base: BringInView = IDLE;
  /** What the field's words ask for, shown while nothing else is. */
  #typed: BringInView = IDLE;
  /** The path the field holds, for the offer's press. */
  #found: FoundPath | null = null;
  #dragging = false;
  #busy = false;
  #listeners = new Set<() => void>();
  #matter: MatterId | null = null;

  constructor(
    private readonly transport: Transport,
    private readonly field: Field,
    private readonly papersOf: PapersOf | null = null,
  ) {}

  /** The open matter, which copies go into; null with none open. */
  setMatter(matter: MatterId | null): void {
    this.#matter = matter;
  }

  /** The drop zone while files are over the window, else the line under it. */
  view = (): BringInView => (this.#dragging ? DRAG : this.#base);

  subscribe = (on: () => void): (() => void) => {
    this.#listeners.add(on);
    return () => this.#listeners.delete(on);
  };

  #emit(): void {
    for (const on of this.#listeners) on();
  }

  /** The line under any drag: an action's own, else what the words ask for. */
  #settle(action?: BringInView): void {
    const next = action ?? this.#typed;
    if (next === this.#base) return;
    this.#base = next;
    this.#emit();
  }

  /** The field's typed words changed: the offer or the hint follows them, unless a line of an action stands. */
  typed(text: string): void {
    const found = pathsIn(text)[0] ?? null;
    this.#found = found;
    const next: BringInView =
      found !== null
        ? { kind: "offer", name: offerName(found) }
        : namesComputerPlace(text)
          ? { kind: "hint" }
          : IDLE;
    const same =
      next.kind === this.#typed.kind &&
      (next.kind !== "offer" || this.#typed.kind !== "offer" || next.name === this.#typed.name);
    if (!same) this.#typed = next;
    if (this.#busy || this.#acting()) return;
    this.#settle();
  }

  /** Whether an action's line stands (until dismissed or a new action). */
  #acting(): boolean {
    const k = this.#base.kind;
    return (
      k === "done" ||
      k === "partial" ||
      k === "refused" ||
      k === "failed" ||
      k === "no_matter" ||
      k === "too_many"
    );
  }

  /** The line's close: back to what the words ask for. */
  dismiss = (): void => {
    if (this.#busy) return;
    this.#settle(this.#typed);
  };

  /** Files dragged over the window, or away again: the drop zone stands over the line, which comes back after. */
  dragging(over: boolean): void {
    if (over === this.#dragging) return;
    this.#dragging = over;
    this.#emit();
  }

  /** The offer's press: the longest candidate that exists, previewed on its own, then brought in. */
  bringTyped = async (): Promise<void> => {
    const found = this.#found;
    const matter = this.#matter;
    if (found === null || matter === null || this.#busy) return;
    const before = this.field.typed();
    await this.#run(async () => {
      const all = await preview(
        this.transport,
        matter,
        found.candidates.map((c) => c.path),
      );
      const index = all.items.findIndex((item) => refusal(item) !== "not_found");
      const chosen = found.candidates[index === -1 ? found.candidates.length - 1 : index];
      const item = all.items[index === -1 ? all.items.length - 1 : index];
      if (chosen === undefined || item === undefined) return this.#settle(IDLE);
      const why = refusal(item);
      if (why !== null)
        return this.#settle({ kind: "refused", refused: [{ name: item.name, why }] });
      // the preview of every candidate holds them all: this one alone is what comes in
      const one = await preview(this.transport, matter, [chosen.path]);
      const done = await this.#bring(matter, one);
      if (done !== null) this.#replace(before, chosen, done.names[0]);
    });
  };

  /** A drop on the window: each path previewed, what is ready brought in, and named at the field's end. */
  dropped = async (paths: readonly string[]): Promise<void> => {
    this.dragging(false);
    const matter = this.#matter;
    if (this.#busy) return;
    if (matter === null) return this.#settle({ kind: "no_matter" });
    if (paths.length === 0) return this.#settle();
    if (paths.length > DROP_MAX) return this.#settle({ kind: "too_many", via: "drop" });
    await this.#run(async () => {
      const done = await this.#bring(matter, await preview(this.transport, matter, paths));
      if (done !== null) await this.#name(matter, done.names);
    });
  };

  /** Attach files: the host's native picker, then what the lawyer chose there brought in with no second confirm, and
   * named at the field's end. A closed picker leaves everything as it was; no line stands while the picker is open. */
  attach = async (): Promise<void> => {
    const matter = this.#matter;
    if (this.#busy) return;
    if (matter === null) return this.#settle({ kind: "no_matter" });
    this.#busy = true;
    let picked: BringInPicked;
    try {
      picked = await pick(this.transport, matter);
    } catch (error) {
      const code = toHostError(error).code as ErrorCode;
      // another picker open already, or none wired: nothing to say over the one the lawyer has
      this.#settle(code === "matter.bring_in_declined" ? undefined : { kind: "failed", code });
      return;
    } finally {
      this.#busy = false;
    }
    if (picked === "cancelled") return;
    if ("too_many" in picked) return this.#settle({ kind: "too_many", via: "attach" });
    const chosen = picked.picked;
    await this.#run(async () => {
      const done = await this.#bring(matter, chosen);
      if (done !== null) await this.#name(matter, done.names);
    });
  };

  /** The copies `names` (paths in the matter folder) at the field's end: each paper the matter's list holds as an `@`
   * token, the rest (a folder, a paper not listed yet, or all of them when the list can't be read) by quoted name. */
  async #name(matter: MatterId, names: readonly string[]): Promise<void> {
    if (names.length === 0) return;
    let papers: readonly MentionItem[] = [];
    try {
      papers = (await this.papersOf?.(matter, names)) ?? [];
    } catch {
      papers = [];
    }
    const listed = new Set(papers.map((p) => p.text));
    const rest = names.filter((name) => !listed.has(name));
    if (papers.length > 0) this.field.mention(papers);
    if (rest.length > 0) this.field.append(rest.map(quoted).join(", "));
  }

  /** Runs `work` as the one action at a time, a host refusal showing as its code. */
  async #run(work: () => Promise<void>): Promise<void> {
    this.#busy = true;
    this.#settle({ kind: "checking" });
    try {
      await work();
    } catch (error) {
      const code = toHostError(error).code as ErrorCode;
      // a Cancel in the native confirm says nothing: the lawyer chose it
      this.#settle(code === "matter.bring_in_declined" ? this.#typed : { kind: "failed", code });
    } finally {
      this.#busy = false;
    }
  }

  /** Brings in what `p` found ready, showing the line for it; the names in the matter, or null when none came in. A
   * copy that failed part way names what came in before it (the host's `files`), so a retry is no blind one. */
  async #bring(matter: MatterId, p: BringInPreview): Promise<{ names: readonly string[] } | null> {
    const refused: Refused[] = [];
    const names: string[] = [];
    const leftOut = { ...NONE_LEFT_OUT };
    for (const item of p.items) {
      const why = refusal(item);
      if (why !== null) refused.push({ name: item.name, why });
      else if ("ready" in item.plan && item.plan.ready !== undefined) {
        const ready = item.plan.ready;
        names.push(ready.to);
        leftOut.hidden += ready.left_out;
        leftOut.big += ready.left_out_big;
        leftOut.names += ready.left_out_names;
      }
    }
    if (p.token === undefined || names.length === 0) {
      this.#settle({ kind: "refused", refused });
      return null;
    }
    this.#settle({ kind: "bringing" });
    try {
      await this.transport.dispatch({
        command_id: crypto.randomUUID(),
        command: { bring_in: { matter, token: p.token } },
      });
    } catch (error) {
      const failed = toHostError(error);
      const placed = failed.code === "matter.bring_in_failed" ? (failed.files ?? []) : [];
      if (placed.length === 0) throw error;
      this.#settle({ kind: "partial", placed, of: names.length, refused });
      return { names: placed };
    }
    this.#settle({ kind: "done", names, leftOut, refused });
    return { names };
  }

  /** The candidate's run of the field's words, as the copy's name in the matter; when the words changed since the
   * press (`before`), the name goes at the field's end instead. */
  #replace(before: string, chosen: Candidate, name: string | undefined): void {
    if (name === undefined) return;
    const typed = this.field.typed();
    if (typed !== before) {
      this.field.append(quoted(name));
      return;
    }
    this.field.setTyped(`${typed.slice(0, chosen.from)}${quoted(name)}${typed.slice(chosen.to)}`);
  }
}

type PreviewQuery = Extract<HostQuery, { preview_bring_in: unknown }>;
type PickQuery = Extract<HostQuery, { pick_bring_in: unknown }>;

/** The host's native file picker for `matter`, and what the lawyer did in it. */
async function pick(transport: Transport, matter: MatterId): Promise<BringInPicked> {
  const query: PickQuery = { pick_bring_in: { matter } };
  const answer = await transport.query(query);
  if (
    typeof answer !== "object" ||
    !("bring_in_picked" in answer) ||
    answer.bring_in_picked === undefined
  )
    throw internalError("pick_bring_in answered something else");
  return answer.bring_in_picked;
}

/** The host's preview of `from` for `matter`. */
async function preview(
  transport: Transport,
  matter: MatterId,
  from: readonly string[],
): Promise<BringInPreview> {
  const query: PreviewQuery = { preview_bring_in: { matter, from: [...from] } };
  const answer = await transport.query(query);
  if (
    typeof answer !== "object" ||
    !("bring_in_preview" in answer) ||
    answer.bring_in_preview === undefined
  )
    throw internalError("preview_bring_in answered something else");
  return answer.bring_in_preview;
}

/** Why `item` can't come in, or null when it can. */
function refusal(item: BringInItem): BringInRefusal | null {
  return "refused" in item.plan && item.plan.refused !== undefined ? item.plan.refused.why : null;
}

/** The name the offer gives a found path before the host has looked: a quoted path's (one candidate) last part, else
 * the longest candidate's that ends in a file's extension ("Lease.pdf" of "…/Lease.pdf please"); null when no
 * candidate tells (a folder with a space in its name: the words can't say where it ends). */
export function offerName(found: FoundPath): string | null {
  if (found.candidates.length === 1) return lastPart(found.candidates[0]?.path ?? "") || null;
  const named = found.candidates.find((c) => /\.[A-Za-z0-9]{1,5}$/.test(lastPart(c.path)));
  return named === undefined ? null : lastPart(named.path);
}

/** A path's last part, `/` or `\` separated. */
export function lastPart(path: string): string {
  const parts = path.split(/[\\/]+/).filter((p) => p !== "");
  return parts[parts.length - 1] ?? path;
}
