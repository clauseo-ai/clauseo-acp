// The changes the lawyer can decide now, the one source every step, count and decision takes its changes from.
// There are none at all until the page of the version the tab names is whole (from the moment a newer version is
// known, through its whole fill): never the drawing before, never the new model's before it is drawn. Then a step is
// a change whose own words are seen now (render/drawn.ts's visibleKeys, read after the filter marked the page), all
// of whose authors pass the filter, joined with every other such change sharing an id with it or grouped with it by
// the host's revisions, so one step is everything one decision decides. Beside them, what is counted and never decided: everyone else's changes
// the page marks, under the filter (`others`), and every other change pending in the file, by anyone, not a step
// here (`unshown`: in a part the page doesn't draw, or the person's own with its words hidden). Together with the
// steps' changes they are every change in the file, so the bar never says none are left while one is. `missing`: the
// filtered person's (or, unfiltered, anyone's) changes that are no step here: Accept all names its whole set to the
// host, which refuses it unless every one was shown, so the page offers it only where none is missing. Not a
// component: word-view.tsx uses it.
import { useMemo, useState } from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";

/** One step: the change the bar names, and every change one decision on it decides (itself among them). */
export type Step = { c: Change; i: number; members: readonly { c: Change; i: number }[] };

/** The keys seen on this file's page under this filter (`keys`), and every key it marks at all (`marks`), read
 * after the drawing numbered `n` was whole. */
export type Shown = {
  doc: Doc;
  only: string | null;
  n: number;
  keys: ReadonlySet<string>;
  marks: ReadonlySet<string>;
};

export function useSteps(o: {
  doc: Doc | null;
  only: string | null;
  /** The host's grouping of change ids, as its revisions list them. */
  revisions: readonly (readonly number[])[] | null | undefined;
  /** The version the tab names, the version whose page is whole, and how many drawings have been whole. */
  version: string;
  drawn: string | null;
  arrived: number;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const { doc, only, revisions, version, drawn, arrived } = o;
  // the grouping by what it says, not by which array holds it: a tab that builds it afresh each render is no change
  const groups = JSON.stringify(revisions ?? null);
  return useMemo(() => {
    const ready =
      doc !== null &&
      shown !== null &&
      shown.doc === doc &&
      shown.only === only &&
      shown.n === arrived &&
      drawn === version;
    if (!ready || doc === null || shown === null)
      return {
        shown,
        setShown,
        ready: false,
        steps: [] as Step[],
        others: 0,
        unshown: 0,
        missing: 0,
      };
    const seen = (c: Change) => shown.keys.has(c.key);
    const mine = (c: Change) => only === null || (c.authors ?? [c.author]).every((a) => a === only);
    // the host's group of each id, so changes it decides together are one step
    const groupOf = new Map<number, number>();
    ((JSON.parse(groups) as number[][] | null) ?? []).forEach((g, gi) => {
      for (const id of g) groupOf.set(id, gi);
    });
    // what joins changes into one step: the host's group of an id, else the id itself (the host decides an id
    // wherever it is used, so two changes sharing one, in two parts, are one decision)
    const joinOf = (id: number) => {
      const g = groupOf.get(id);
      return g === undefined ? `i${id}` : `g${g}`;
    };
    let steps: Step[] = [];
    const byJoin = new Map<string, Step>();
    doc.changes.forEach((c, i) => {
      if (!seen(c) || !mine(c)) return;
      const joins = c.ids.map(joinOf);
      const met = [...new Set(joins.map((j) => byJoin.get(j)).filter((s) => s !== undefined))];
      const step: Step = met[0] ?? { c, i, members: [] };
      if (met.length === 0) steps.push(step);
      const members = step.members as { c: Change; i: number }[];
      // a change joining two steps makes them one
      for (const s of met.slice(1)) {
        members.push(...s.members);
        steps = steps.filter((x) => x !== s);
        for (const [j, x] of byJoin) if (x === s) byJoin.set(j, step);
      }
      members.push({ c, i });
      members.sort((x, y) => x.i - y.i);
      // the step is named by its first change in the file
      Object.assign(step, members[0]);
      for (const j of joins) byJoin.set(j, step);
    });
    steps.sort((x, y) => x.i - y.i);
    const stepped = new Set(steps.flatMap((s) => s.members.map((m) => m.c)));
    const other = (c: Change) => !mine(c) && shown.marks.has(c.key);
    const others = doc.changes.filter(other).length;
    const unshown = doc.changes.filter((c) => !stepped.has(c) && !other(c)).length;
    // by the host's rule for Accept all's set: a change is the person's by its first author, as stetdoc lists it
    const theirs = (c: Change) => only === null || c.author === only;
    const missing = doc.changes.filter((c) => !stepped.has(c) && theirs(c)).length;
    return { shown, setShown, ready: true, steps, others, unshown, missing };
  }, [doc, only, groups, version, drawn, arrived, shown]);
}
