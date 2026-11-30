// A view's versions in its thread: every entry of the same name, latest first, each undone when its turn's step was
// undone (the step entry's `undone`, or a step_undone marker for that turn). The latest is the highest version not
// undone. Store picks: each keeps what it found while the stream's ids are the same array, so a flush of streamed
// text costs a lookup per version, never a walk of the thread.
import type { StreamView } from "../../store/view.ts";
import type { EntryId } from "../../transport/protocol.ts";
import { viewOf } from "./beside.ts";
import type { InteractiveViewEntry } from "./entry.ts";

export type ViewVersion = { id: EntryId; entry: InteractiveViewEntry; undone: boolean };

/** How one entry stands among its name's versions. */
export type Standing = "latest" | "older" | "undone";

/** The entry's id, as the view's table builds it: `interactive_view:<view>`. */
export const viewEntryId = (entry: InteractiveViewEntry): EntryId =>
  `interactive_view:${entry.view}`;

type Found = { ids: readonly EntryId[]; mine: ViewVersion[]; markers: ReadonlySet<string> };

/** The entries of `name` in the view and the turns a marker undid, read once per ids array. */
function scan(view: StreamView, name: string): Found {
  const mine: ViewVersion[] = [];
  const markers = new Set<string>();
  for (const id of view.ids) {
    const e = view.entries.get(id);
    const v = viewOf(e);
    if (v?.name === name) mine.push({ id, entry: v, undone: false });
    const undone = e?.marker?.kind.step_undone;
    if (undone !== undefined) markers.add(undone.turn);
  }
  return { ids: view.ids, mine, markers };
}

const undoneIn = (view: StreamView | undefined, markers: ReadonlySet<string>, turn: string) =>
  markers.has(turn) || view?.entries.get(`step:${turn}`)?.step?.undone === true;

const byVersion = (a: ViewVersion, b: ViewVersion) =>
  b.entry.version - a.entry.version || b.entry.order - a.entry.order;

/** A pick of every version of `name`, latest first; `extra`: an entry from an older page the window lacks. The same
 * array while nothing in it changed. */
export function versionsPick(
  name: string,
  extra?: InteractiveViewEntry,
): (view: StreamView | undefined) => readonly ViewVersion[] {
  let found: Found | null = null;
  let last: readonly ViewVersion[] = [];
  return (view) => {
    if (view !== undefined && found?.ids !== view.ids) found = scan(view, name);
    const all = [...(found?.mine ?? [])];
    if (extra !== undefined && !all.some((v) => v.entry.view === extra.view))
      all.push({ id: viewEntryId(extra), entry: extra, undone: false });
    const next = all
      .map((v) => ({ ...v, undone: undoneIn(view, found?.markers ?? new Set(), v.entry.turn) }))
      .sort(byVersion);
    const same =
      next.length === last.length &&
      next.every((v, i) => v.entry === last[i]?.entry && v.undone === last[i]?.undone);
    if (!same) last = next;
    return last;
  };
}

/** The latest version: the first not undone. */
export const latestOf = (versions: readonly ViewVersion[]): ViewVersion | undefined =>
  versions.find((v) => !v.undone);

/** How `entry` stands among its versions. */
export function standingOf(
  versions: readonly ViewVersion[],
  entry: InteractiveViewEntry,
): Standing {
  const mine = versions.find((v) => v.entry.view === entry.view);
  if (mine?.undone === true) return "undone";
  return latestOf(versions)?.entry.view === entry.view ? "latest" : "older";
}
