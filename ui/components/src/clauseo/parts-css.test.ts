import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const here = new URL("./", import.meta.url);

test("parts.css imports every stylesheet of Clauseo's parts, once", () => {
  const sheets = readdirSync(here).filter((f) => f.endsWith(".css") && f !== "parts.css");
  const imported = [
    ...readFileSync(new URL("parts.css", here), "utf8").matchAll(/@import "\.\/([\w-]+\.css)";/g),
  ].map((m) => m[1]);
  expect(sheets.length).toBeGreaterThan(10);
  expect([...imported].sort((a, b) => (a ?? "").localeCompare(b ?? ""))).toEqual(
    sheets.sort((a, b) => a.localeCompare(b)),
  );
});

test("on a lit tile, every line of its face takes the tile's ink, never the quiet tone", () => {
  const wall = readFileSync(new URL("wall.css", here), "utf8");
  const inked = (part: string) =>
    new RegExp(
      `\\.tile:not\\(\\[data-state="uncited"\\]\\) \\.${part} \\{[^}]*color: currentColor;`,
    ).test(wall);
  for (const part of ["tile-num", "tile-title", "tile-to"]) expect(inked(part), part).toBe(true);
  expect(inked("tile-nothing")).toBe(false);
});

test("on a phone's width a list of dates and the room's band stack each label over its words, and the reader's bar wraps", () => {
  const page = readFileSync(new URL("version-page.css", here), "utf8");
  const narrow = page.slice(page.indexOf("@variant max-narrow"));
  expect(narrow).toMatch(/\.ver-date-row \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
  expect(page.indexOf("@variant max-narrow")).toBeGreaterThan(page.indexOf(".ver-date-row {"));
  const limits = readFileSync(new URL("limits.css", here), "utf8");
  expect(limits.slice(limits.indexOf("@variant max-narrow"))).toMatch(
    /\.lim-band-rows \{[^}]*grid-template-columns: minmax\(0, 1fr\);/,
  );
  const reader = readFileSync(new URL("reader.css", here), "utf8");
  expect(reader).toMatch(/\.rd-what \{[^}]*flex-wrap: wrap;/);
  expect(reader).not.toMatch(/\.rd-what \{[^}]*flex-wrap: nowrap;/);
  const phone = reader.slice(reader.indexOf("@variant max-narrow"));
  expect(phone).toMatch(/\.rd-bar \{[^}]*flex-wrap: wrap;/);
  expect(phone).toMatch(/\.rd-what \{[^}]*flex-basis: 100%;/);
});

test("Linux takes Windows' chrome: the toolbar's rules for the caption buttons key on any platform but the Mac", () => {
  const sheets = readdirSync(here).filter((f) => f.endsWith(".css"));
  const keyed = sheets.flatMap((f) =>
    [...readFileSync(new URL(f, here), "utf8").matchAll(/\[data-platform="(\w+)"\]/g)].map(
      (m) => `${f}: ${m[0]}`,
    ),
  );
  expect(keyed.length).toBeGreaterThan(0);
  for (const k of keyed) expect(k).toMatch(/\[data-platform="mac"\]$/);
  const shell = readFileSync(new URL("shell.css", here), "utf8");
  // at full width the lead holds the sidebar's toggle alone, as wide as it, never gone: the toggle brings the rail back
  const lead =
    /\.room-top:not\(\[data-platform="mac"\]\) \.room-lead \{([^}]*)\}/.exec(shell)?.[1] ?? "";
  expect(lead).toContain("width: auto;");
  expect(lead).not.toContain("display: none");
});

test("a hidden sidebar or papers widen the work's margins, never the reading column's measure, centred in the window", () => {
  const shell = readFileSync(new URL("shell.css", here), "utf8");
  const responsive = readFileSync(new URL("responsive.css", here), "utf8");
  const versions = readFileSync(new URL("versions.css", here), "utf8");
  // the window works the gutters out from its own columns, the measure fixed
  const win = /\.room-window \{([^}]*)\}/.exec(shell)?.[1] ?? "";
  expect(win).toMatch(/--work-w: calc\(\s*var\(--view-w\) - var\(--rail-col\) - var\(--pane-w\)/);
  // the column's start: the window's centring less where the work starts, held inside the work by --thread-pad
  expect(win).toMatch(
    /--gutter-start: clamp\(\s*var\(--thread-pad\),\s*calc\(\(var\(--view-w\) - var\(--measure\)\) \/ 2 - var\(--work-x\)\),\s*calc\(var\(--work-w\) - var\(--measure\) - var\(--thread-pad\)\)\s*\);/,
  );
  expect(win).toMatch(
    /--gutter-end: max\(\s*var\(--thread-pad\),\s*calc\(var\(--work-w\) - var\(--measure\) - var\(--gutter-start\)\)\s*\);/,
  );
  // nothing reads the old one-sided gutter
  expect(`${shell}${responsive}${versions}`).not.toMatch(/var\(--gutter\)/);
  // Versions sets only its column, and the window's own --work-w follows it
  expect(versions).not.toMatch(/\[data-panel\] \{[^}]*--work-w/);
  // hidden papers: gone at every width, outside any variant; their column nothing from 1000 px
  const away = responsive.slice(responsive.indexOf("the sidebar and the papers, each hidden"));
  expect(away).toMatch(/^\.room-window\[data-wall="hidden"\] \.room-pane \{\s*display: none;/m);
  const mid = away.slice(away.indexOf("@variant mid"));
  expect(mid).toMatch(/\.room-window\[data-wall="hidden"\] \{\s*--pane-w: 0px;/);
  // the hidden sidebar, from 1200 px only, and never over Versions' timeline
  const wide = away.slice(away.indexOf("@variant wide"));
  expect(wide).toMatch(
    /\.room-window\[data-rail="hidden"\]:not\(\[data-panel\]\) \{\s*--rail-col: 0px;[^}]*grid-template-columns: 0 minmax\(0, 1fr\) var\(--pane-w\);/,
  );
  expect(wide).toMatch(
    /\[data-rail="hidden"\]:not\(\[data-panel\]\) \.room-rail \{\s*display: none;/,
  );
  // no animation on either: a panel goes at once
  expect(away.slice(0, away.indexOf("@variant max-mid"))).not.toMatch(/transition|animation/);
});

test("every facade modifier wall.css styles is one a part draws: none stands unused", () => {
  const wall = readFileSync(new URL("wall.css", here), "utf8");
  const styled = new Set([...wall.matchAll(/\.(facade-[a-z-]+)/g)].map((m) => m[1] ?? ""));
  // the parts here, and the app's screens that draw them
  const drawn = [here, new URL("../../../app/src/", here)]
    .flatMap((dir) =>
      readdirSync(dir, { recursive: true })
        .map(String)
        .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
        .map((f) => readFileSync(new URL(f, dir), "utf8")),
    )
    .join("\n");
  expect(styled.size).toBeGreaterThan(0);
  for (const name of styled) expect(drawn, name).toMatch(new RegExp(`["\\s]${name}["\\s]`));
});

test("the versions' wall is a list in the papers pane, a line per paper across it, never three tiles a row", () => {
  const wall = readFileSync(new URL("wall.css", here), "utf8");
  expect(wall).toMatch(/\.facade \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  expect(wall).toMatch(/\.facade-list \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
  // the line's parts stand in a row: its page, its title (wrapping, never clipped: the test below), its chip at its end
  expect(wall).toMatch(
    /\.facade-list \.tile\[data-state\] \.tile-face \{[^}]*flex-direction: row;/,
  );
  expect(wall).toMatch(/\.facade-list \.tile \.tile-title \{[^}]*flex: 1 1 auto;/);
  expect(wall).toMatch(/\.facade-list \.tile \.tile-foot \{[^}]*position: static;/);
});

test("the folded rail opens from the window's top, just under Matters, and an empty one draws no panel", () => {
  const responsive = readFileSync(new URL("responsive.css", here), "utf8");
  const folded = responsive.slice(
    responsive.indexOf("@variant rail-folded"),
    responsive.indexOf("@variant max-mid"),
  );
  expect(folded).toMatch(/\.room-rail \{[^}]*top: var\(--rail-panel-top\);/);
  // an absolutely placed grid item counts its top from its grid area unless it has none
  expect(folded).toMatch(/\.room-rail \{\s*grid-area: auto;\s*\}/);
  const empty = /\.room-rail:empty \{([^}]*)\}/.exec(folded)?.[1] ?? "";
  expect(empty).toContain("background: transparent;");
  expect(empty).toContain("box-shadow: none;");
  expect(empty).toContain("pointer-events: none;");
  expect(folded.indexOf(".room-rail:empty")).toBeGreaterThan(
    folded.indexOf("box-shadow: var(--e3)"),
  );
});

test("a tile's title, a long Devanagari name too, wraps anywhere a long name needs and is never clamped or clipped", () => {
  // Devanagari words run long (a compound with no space, a name filed without spaces): the title wraps, as the
  // engine's line breaker allows, which keeps a syllable whole; the row grows with it (.facade's grid-auto-rows). No
  // clamp, ellipsis or hidden overflow cuts a name, so no syllable is ever half drawn. The real engines' line breaks
  // are measured on the probe's ?papers=hindi wall (scripts/webkit-probe.swift).
  const wall = readFileSync(new URL("wall.css", here), "utf8");
  const rules = [...wall.matchAll(/([^{}]*\.tile-title[^{}]*)\{([^}]*)\}/g)];
  expect(rules.length).toBeGreaterThan(0);
  const base = rules.find((r) => r[1]?.trim() === ".tile-title")?.[2] ?? "";
  expect(base).toMatch(/overflow-wrap: anywhere;/);
  expect(base).toMatch(/display: block;/);
  for (const [, selector, body] of rules) {
    expect(body, selector).not.toMatch(
      /line-clamp|text-overflow|overflow: hidden|white-space: nowrap|max-height/,
    );
  }
  expect(wall).toMatch(/\.facade \{[^}]*grid-auto-rows: minmax\(var\(--tile-h\), auto\);/);
});

test("the toolbar never draws its tools over each other: the title gives way, the plan drops its reset, all on one line", () => {
  const shell = readFileSync(new URL("shell.css", here), "utf8");
  const block = (sel: string) =>
    new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(shell)?.[1] ??
    "";
  // the tools keep their whole width at every size, the plan's lines never wrap
  expect(block("  .room-tools")).toContain("min-width: min-content;");
  expect(block("  .room-tools > .room-plan")).toContain("white-space: nowrap;");
  // the title takes what is left, on one line ending in an ellipsis, never under the tools; the toolbar keeps a least
  // height, never a fixed one, so a larger text size grows it rather than clipping the title
  expect(block("  .room-matter")).toContain("flex: 1 1 0;");
  expect(block("  .room-matter")).toContain("min-width: 0;");
  expect(block("  .room-matter")).toContain("min-height: var(--lead-h);");
  expect(block("  .room-matter")).toContain("justify-content: center;");
  expect(block("  .room-title")).toContain("white-space: nowrap;");
  expect(block("  .room-title")).toContain("text-overflow: ellipsis;");
  // a toolbar under 1400 px leaves the reset's sentence to the plan's card and name
  expect(shell).toMatch(/@variant toolbar-tight \{\s*\.room-plan-reset \{\s*display: none;/);
  const theme = readFileSync(new URL("../styles/tokens-theme.css", here), "utf8");
  expect(theme).toContain(
    "@custom-variant toolbar-tight (@container room-top (max-width: 1400px));",
  );
  // one line through the bar: the lockup no longer drops to the title's row
  const brand = readFileSync(new URL("rail-brand.css", here), "utf8");
  expect(brand).not.toMatch(/margin-top: calc\(var\(--toolbar\) - var\(--lead-h\)\)/);
  expect(block("  .room-matter")).toContain("min-height: var(--lead-h);");
});
