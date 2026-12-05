// What a PDF link shows the lawyer (stage.ts hands it with the link's address to the confirm that compares the two):
// a PDF link is a rectangle over the page, usually with no words of its own.

/** The most of a link's shown words handed on: the confirm compares them with where the link goes. */
const SHOWN_MAX = 200;

/** The words a PDF link shows the lawyer: the page's own words under the link's rectangle (a PDF link is a region
 * over the page, usually with no words of its own), else its own text; blank when neither can be read, which makes
 * the app ask before opening it (open::ask's needs_confirm). */
export function wordsUnder(link: HTMLElement): string {
  const page = link.closest(".page");
  const area = link.getBoundingClientRect();
  const words: string[] = [];
  if (page !== null && area.width > 0 && area.height > 0)
    for (const span of page.querySelectorAll<HTMLElement>(".textLayer span")) {
      const r = span.getBoundingClientRect();
      const across = Math.min(r.right, area.right) - Math.max(r.left, area.left);
      const down = Math.min(r.bottom, area.bottom) - Math.max(r.top, area.top);
      // the span stands mostly inside the link's rectangle
      if (across > 0 && down > 0 && across * down >= 0.5 * r.width * r.height)
        words.push(span.textContent ?? "");
    }
  const under = words.join(" ").replace(/\s+/gu, " ").trim();
  const own = (link.textContent ?? "").replace(/\s+/gu, " ").trim();
  return (under || own).slice(0, SHOWN_MAX);
}
