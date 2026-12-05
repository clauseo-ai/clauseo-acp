// The papers a sent question names, drawn in its words as chips (asked-papers.tsx), as the composer showed them: each
// `@` token the composer wrote for a paper (`@"Lease deed.pdf"`, `@Pleadings/Notice.pdf`; composer-papers.ts) that
// stands alone and names one of the question's attached documents is that document's chip; any other `@` word stays as
// written. The token's path is in the matter folder and the link's is the whole path: the link at the matter folder
// and that path is the one, and with the folder unknown (or written another way than the links), the link nearest the
// folder's top whose path ends in the token's, so `@Notice.pdf` never takes `Pleadings/Notice.pdf` when both went. A document drawn this way needs no "Attached"
// line of its own under the question; one the words don't name keeps it. Pure: rows.tsx reads it per question.
import type { ContentBlock } from "../../transport/protocol.ts";

/** One run of a question's words: plain words, or a paper's chip, by its path in the matter and the name it shows. */
export type AskedRun = { text: string } | { paper: { path: string; name: string } };

const TOKEN = /@"([^"\n]+)"|@(\S+)/gu;
const WS = /\s/u;

/** A resource link's path as the host wrote it (a file URI), its escapes read; the URI itself when it reads no way. */
function pathOf(uri: string): string {
  try {
    return decodeURIComponent(uri.replace(/^file:\/\//u, ""));
  } catch {
    return uri;
  }
}

/** The link of `links` that `path`, a path in the matter folder, names. With `folder` (the matter's folder for display,
 * MatterSummary's folder_display: below the home folder the part after it, elsewhere the whole path) written as the
 * links write it, only the link at that folder and path; else the shortest link whose path ends in it, the one nearest
 * the folder's top. None when no link fits. */
function linkOf<L extends { path: string }>(
  links: readonly L[],
  path: string,
  folder: string | null,
): L | undefined {
  const tail = `/${path}`;
  if (folder !== null && folder !== "") {
    const base = folder.replaceAll("\\", "/").replace(/\/+$/u, "");
    const at = base.startsWith("/") ? base : `/${base}`;
    if (links.some((l) => l.path.startsWith(`${base}/`) || l.path.includes(`${at}/`)))
      return links.find((l) => l.path === `${base}${tail}` || l.path.endsWith(`${at}${tail}`));
  }
  let best: L | undefined;
  for (const l of links)
    if (
      (l.path === path || l.path.endsWith(tail)) &&
      (best === undefined || l.path.length < best.path.length)
    )
      best = l;
  return best;
}

/** The question's words as runs, and the indexes of the content blocks a chip in them draws. `folder` is the open
 * matter's folder for display, null when unknown. */
export function askedRuns(
  text: string,
  content: readonly ContentBlock[],
  folder: string | null = null,
): { runs: AskedRun[]; drawn: ReadonlySet<number> } {
  const links = content.flatMap((block, i) =>
    block.resource_link === undefined
      ? []
      : [
          {
            i,
            path: pathOf(block.resource_link.uri),
            name: block.resource_link.title ?? block.resource_link.name,
          },
        ],
  );
  const drawn = new Set<number>();
  if (links.length === 0 || !text.includes("@")) return { runs: [{ text }], drawn };
  const runs: AskedRun[] = [];
  let from = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index;
    const end = at + m[0].length;
    const alone =
      (at === 0 || WS.test(text[at - 1] ?? "")) && (end >= text.length || WS.test(text[end] ?? ""));
    const path = m[1] ?? m[2] ?? "";
    const link = alone ? linkOf(links, path, folder) : undefined;
    if (link === undefined) continue;
    if (at > from) runs.push({ text: text.slice(from, at) });
    runs.push({ paper: { path, name: link.name } });
    drawn.add(link.i);
    from = end;
  }
  if (from < text.length) runs.push({ text: text.slice(from) });
  return { runs, drawn };
}
