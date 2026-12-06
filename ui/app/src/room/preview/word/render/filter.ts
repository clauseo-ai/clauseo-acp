// The page under a filter by person (word-view.tsx's `only`): that person's changes and comments marked as ever, and
// nothing of anyone else's in the Changes view: their changes' words read plain (data-off: inserted words and rows as
// words, deleted ones gone, a paragraph they deleted whole gone: data-gone-off), no margin bar for a paragraph or table holding only theirs (data-bar-off), a bar shared with
// the person in the person's ink, and no tint or mark on words only their comments cover (data-cm-off). Final and
// Original never read these (word-view.css scopes them to Changes). Run again after every drawing: blocks built later
// are marked too.
import type { Doc } from "@clauseo/components/docx/model.ts";

const set = (el: HTMLElement, key: string, on: boolean) => {
  if (on) el.dataset[key] = "";
  else delete el.dataset[key];
};

export function markOnly(
  sheet: HTMLElement,
  doc: Doc,
  only: string | null,
  ink: (author: string) => number,
  own: (author: string) => boolean,
): void {
  const at = new Map(doc.changes.map((c, i) => [c.key, i]));
  const authorOf = (key: string) => doc.changes[at.get(key) ?? -1]?.author;
  const mine = (author: string | undefined) => only === null || author === only;
  // (a list number's data-c is its label in Changes, not a change)
  for (const el of sheet.querySelectorAll<HTMLElement>("[data-c]:not(.wn)"))
    set(el, "off", !mine(authorOf(el.dataset["c"] ?? "")));
  for (const el of sheet.querySelectorAll<HTMLElement>(".wp[data-gone~='final'][data-ck]"))
    set(el, "goneOff", !(el.dataset["ck"] ?? "").split(" ").some((k) => mine(authorOf(k))));
  // a bar in the ink of the first change it stands for that the filter shows, yellow where one is Clauseo's own
  for (const el of sheet.querySelectorAll<HTMLElement>("[data-cs]")) {
    const authors = (el.dataset["cs"] ?? "")
      .split(" ")
      .map(authorOf)
      .filter((a): a is string => a !== undefined);
    if (authors.length === 0) continue;
    const shown = authors.filter(mine);
    set(el, "barOff", shown.length === 0);
    if (shown.length === 0) continue;
    el.dataset["ch"] = String(ink(shown[0]!));
    set(el, "own", shown.some(own));
  }
  // a comment is the thread's: its first comment's author says whose
  const threadAuthor = new Map(
    doc.comments.map((c) => [c.id, (c.parent === null ? c : doc.comments[c.parent])?.author]),
  );
  for (const el of sheet.querySelectorAll<HTMLElement>("[data-cm]"))
    set(el, "cmOff", !(el.dataset["cm"] ?? "").split(" ").some((id) => mine(threadAuthor.get(id))));
  for (const el of sheet.querySelectorAll<HTMLElement>("[data-cm-at]"))
    set(el, "cmOff", !mine(threadAuthor.get(el.dataset["cmAt"] ?? "")));
}
