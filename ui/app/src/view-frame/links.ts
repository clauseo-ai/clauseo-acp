// Where a link in a view goes, by its href as written (the starter routes every trusted click on one): a place on the
// page scrolls, a web address goes to the room as `link` (it opens in the computer's browser after Clauseo asks), and a
// relative path names a paper of the matter, which the room opens as `open` (the paper, never at a page). Anything else
// goes nowhere. Pure.
import { LIMITS } from "./protocol.ts";

export type Route =
  | { kind: "scroll"; id: string }
  | { kind: "link"; url: string }
  | { kind: "open"; path: string }
  | { kind: "none" };

/** Percent-decoding that never throws: a bad escape stays as written. */
function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** A paper's matter-relative path from a relative href: no query, no fragment, `./` and leading `/` gone. A page in the
 * fragment (`#page=3`) is dropped: the room opens a paper, never at a page. */
export function paperOf(href: string): { path: string } | null {
  const hash = href.indexOf("#");
  let path = hash < 0 ? href : href.slice(0, hash);
  const query = path.indexOf("?");
  if (query >= 0) path = path.slice(0, query);
  path = decode(path).replaceAll("\\", "/");
  while (path.startsWith("./") || path.startsWith("/"))
    path = path.slice(path.startsWith("/") ? 1 : 2);
  return path === "" || path.length > LIMITS.pathMax ? null : { path };
}

/** Where `href` goes. */
export function routeOf(href: string | null): Route {
  const raw = (href ?? "").trim();
  if (raw === "") return { kind: "none" };
  if (raw.startsWith("#")) return { kind: "scroll", id: decode(raw.slice(1)) };
  if (raw.startsWith("//") || /^https?:/i.test(raw)) {
    try {
      const url = new URL(raw, "https://invalid.example").href;
      return url.length <= LIMITS.urlMax ? { kind: "link", url } : { kind: "none" };
    } catch {
      return { kind: "none" };
    }
  }
  if (SCHEME.test(raw)) return { kind: "none" };
  const paper = paperOf(raw);
  return paper === null ? { kind: "none" } : { kind: "open", ...paper };
}
