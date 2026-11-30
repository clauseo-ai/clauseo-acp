// The document the frame's starter writes: DNS prefetching off, the design tokens' own sheet (tokens.css, built from
// ui/components' token files, vite.view.config.ts), the lent live values over it, the kit's sheet, Clauseo's faces,
// the kit, d3 where the page uses it, then the agent's page, cleaned (clean.ts). <html> carries the room's light and
// language as the token files key on them (data-theme="night", lang="hi"), so with no lent values (check mode) the page
// still looks like Clauseo at the default size. Pure: it makes a string.
import type { CleanPage } from "./clean.ts";
import type { ViewLang, ViewTheme } from "./protocol.ts";
import { VIEW_TOKENS } from "./tokens.ts";

const LENT: ReadonlySet<string> = new Set(VIEW_TOKENS);

/** `"`, `&`, `<` and `>` as an attribute value in double quotes may carry them. */
export const attr = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/** A token's value as a declaration may hold it: nothing that would end the declaration, the rule or the sheet. */
const SAFE_VALUE = /^[^;{}<>\\]*$/;

/** The lent tokens' selector: :root three times over, so the live values win over every :root rule of tokens.css
 * (its night, Hindi and text size rules are :root with one attribute or :lang more). */
const LENT_ROOT = ":root:root:root";

/** The token files' own word for a light: "night" for dark, "day" for light (ui/components lib/display.ts). */
export const themeAttr = (theme: ViewTheme): string => (theme === "dark" ? "night" : "day");

/** The lent tokens as one rule over tokens.css; a name off the list, or a value that could break out, is left out. */
export function tokenRule(tokens: Readonly<Record<string, string>>): string {
  const lines: string[] = [];
  for (const [name, value] of Object.entries(tokens)) {
    if (!LENT.has(name) || typeof value !== "string" || !SAFE_VALUE.test(value)) continue;
    lines.push(`${name}:${value.trim()}`);
  }
  return `${LENT_ROOT}{${lines.join(";")}}`;
}

/** Clauseo's @font-face rules (fonts.css, their one home), each face's file at the page's own address. */
export const fontRules = (fontsCss: string, origin: string): string =>
  fontsCss.replaceAll('url("/fonts/', `url("${origin}/fonts/`);

/** Whether the page uses d3: `d3.` (or `d3[`) anywhere in its markup, its scripts and handlers among it. */
export const usesD3 = (page: CleanPage): boolean =>
  /\bd3\s*[.[]/.test(page.head + page.body + page.bodyAttrs.map(([, v]) => v).join(" "));

export type Compose = {
  page: CleanPage;
  tokens: Readonly<Record<string, string>>;
  theme: ViewTheme;
  lang: ViewLang;
  /** The page's origin, `clauseo-page://localhost` or `https://clauseo-page.localhost`. */
  origin: string;
  /** fonts.css's text. */
  fontsCss: string;
};

export function compose({ page, tokens, theme, lang, origin, fontsCss }: Compose): string {
  const htmlAttrs = page.htmlAttrs
    .filter(([name]) => name !== "lang" && name !== "data-theme")
    .map(([name, value]) => ` ${name}="${attr(value)}"`)
    .join("");
  const bodyAttrs = page.bodyAttrs.map(([name, value]) => ` ${name}="${attr(value)}"`).join("");
  const style = (css: string, mark = "") => `<style${mark}>${css.replaceAll("</", "<\\/")}</style>`;
  return [
    `<!doctype html><html lang="${lang}" data-theme="${themeAttr(theme)}"${htmlAttrs}><head>`,
    '<meta charset="utf-8">',
    // no DNS lookups ahead of a link: a page's hrefs and hostnames never leave the computer that way
    '<meta http-equiv="x-dns-prefetch-control" content="off">',
    `<link rel="stylesheet" href="${attr(origin)}/view/tokens.css">`,
    // the lent live values over the design's own, marked so the starter finds them again for a change of light
    style(tokenRule(tokens), ' data-clauseo="tokens"'),
    `<link rel="stylesheet" href="${attr(origin)}/view/kit.css">`,
    style(fontRules(fontsCss, origin)),
    `<script src="${attr(origin)}/view/kit.js"></script>`,
    // d3 (280 KB) only for a page that uses it: reopening a thread with many views pays for it once per view that does
    ...(usesD3(page) ? [`<script src="${attr(origin)}/view/d3.js"></script>`] : []),
    page.head,
    `</head><body${bodyAttrs}>`,
    page.body,
    "</body></html>",
  ].join("");
}
