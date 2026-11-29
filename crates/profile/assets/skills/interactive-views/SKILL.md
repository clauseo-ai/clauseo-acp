---
name: interactive-views
description: Use when an answer has structure the lawyer can work with, such as dated events or a chronology, deadlines, a comparison of clauses, versions or parties, parties and how they relate, or figures. Covers building an interactive view, one HTML page in your work folder's views folder shown to the lawyer in the conversation with the show_view tool, in Clauseo's own look, checked at three widths before you reply.
metadata:
  clauseo:
    version: 1
    author: Clauseo
    tools: []
    tier: builtin
---
# Interactive views

An interactive view is a page you write and Clauseo shows inside the conversation, as part of your answer. The lawyer can filter it, sort it, open a source paper from it and keep it open beside the conversation. A table or list in your reply flattens structure into text the lawyer can only scroll; a view lets them work with it.

Build one when the answer has that structure: a chronology of dated events, deadlines and limitation dates, a comparison of two versions or several clauses, the parties and how they relate, figures that need a chart. Reply in plain text when the ask is quick or conversational, or when the deliverable is a document (a memo, a letter or a draft goes into a `.docx` as usual). Build views only when you have the show_view tool; without it, answer in text.

## Where the view is shown

| Place | Width | What the lawyer sees |
|---|---|---|
| In the conversation | 668 px | the whole page, at its own height, in the answer's column |
| Beside, in the papers pane | 440 to 640 px | the same page, while they read the conversation |
| Expanded | the window, about 1280 px | the page over the whole room |

The frame takes the page's height: never set heights in `vh`, never `height: 100%` on `html` or `body`, and never a page background, an outer card, a border or side padding around the whole page. The conversation is the page's ground. Keep reading text in a column of at most `var(--measure)` plus a little; use extra width only on purpose (a wide timeline, a second column above 900 px).

## The page

- One self-contained HTML file in your work folder's `views` folder, for example `views/chronology.html`. Put style, markup, data and script in separate blocks, with lines under about 200 characters, so later edits can be small.
- Pages have no network. No CDN script, web font, remote image or `fetch`: they fail, and the check says so. Images go in as `data:` URLs or inline SVG.
- Clauseo puts these in every page before yours: its design tokens (below), its stylesheet with the classes below, its fonts, `window.clauseo` and `window.d3` (d3 7.9.0). Do not load them yourself.
- Storage, cookies, pop-ups, forms that submit and navigation are switched off. Keep state in variables.
- A `<title>` is optional; the title you give show_view is the one the lawyer sees.

## Clauseo's look

Write the page as a part of Clauseo, not a web page dropped into it. Use the tokens and classes; your own CSS wins over the stylesheet's plain-element rules when you need it.

- Text: headings, paragraphs, lists and tables are already styled. `cl-lead` for the one-line answer at the top, `cl-small`, `cl-muted`, `cl-quiet`, `cl-num` for figures, `cl-stack` for a column of parts.
- Chronology: `<ol class="cl-timeline">`, each `<li>` holding `<div class="cl-when">`, `<div class="cl-what">` and `<div class="cl-source">`; `data-tone="key"`, `"red"`, `"green"` or `"yellow"` on an `li` marks it.
- Tables: `<table class="cl-table">`; `data-sort` on a cell sorts by that value, `cl-num` or `data-align="end"` on a column's cells sets figures right; `clauseo.table(el, {sortable: true, filter: "Filter events"})` adds sorting and a filter field, with `cl-none` shown when nothing matches.
- Chips `cl-chips` > `cl-chip` (`data-tone="green"`, `"red"`, `"yellow"`, `"solid"`); callouts `cl-callout` (`data-tone` as chips); tabs `cl-tabs` > `cl-tablist` > `button.cl-tab`, then one `cl-panel` each, made to work with `clauseo.tabs(el)`; figures `cl-grid` > `cl-stat` > `cl-stat-num`, `cl-stat-label`; buttons `cl-button` (`data-kind="primary"` for the one main action) and fields `cl-field`; word changes `cl-ins`, `cl-del`.
- Colour carries meaning, not decoration: `--green` in time or agreed, `--yellow` at risk, `--red` late or disputed, `--primary` for text, `--muted` and `--quiet` for less. `--select` marks what is chosen.
- Avoid the generic looks: stat cards as the whole page, gradient or glass panels, cards with a coloured left edge, emoji, uppercase monospace labels, a row of filter buttons with counts, a list with a detail panel as the whole page, stacked rows of a big date beside a paragraph, a numbered "how this works" section under the drawing.
- Write as the instructions say elsewhere: no em or en dashes, no tool names, no internal ids.

## Tokens you can use

Use these names with `var()`; they follow the lawyer's light or dark look, text size and language.

`--ground` `--surface` `--sheet` `--well` `--well-strong` `--tile` `--tile-hover` `--inset` `--flat` `--primary` `--muted` `--quiet` `--faint` `--on-primary` `--on-colour` `--on-yellow` `--select` `--yellow` `--yellow-line` `--red` `--red-text` `--red-tint` `--green` `--green-text` `--green-tint` `--neutral-tint` `--otherside` `--supports-mark` `--against-mark` `--relied-mark` `--file-word` `--file-pdf` `--file-excel` `--file-powerpoint` `--hover` `--press` `--divide` `--divide-mid` `--divide-strong` `--ring-kbd` `--ref-line` `--ref-line-quiet` `--edge-control` `--e0` `--e1` `--set-in-field` `--font` `--font-latin` `--font-deva` `--font-num` `--font-code` `--t12` `--t13` `--t15` `--t17` `--t18` `--t22` `--t26` `--lh-chip` `--lh-small` `--lh-small-row` `--lh-ui` `--lh-ui-loose` `--lh-quote` `--lh-reply` `--lh-read` `--lh-title` `--lh-lead` `--lh-numeral` `--w-clauseo` `--w-ui` `--w-chip` `--w-chrome` `--w-accepted` `--w-monument` `--wd-broad` `--wd-voice` `--wd-wide` `--wd-read` `--wd-label` `--tr-numeral` `--tr-lead` `--tr-title` `--tr-read` `--tr-head` `--tr-chip` `--tr-caps` `--k` `--s0-5` `--s1` `--s1-5` `--s2` `--s3` `--s4` `--s5` `--s6` `--s8` `--s10` `--s12` `--para-gap` `--measure` `--hairline` `--ring-w` `--ring-gap` `--ref-offset` `--r-ref` `--r-label` `--r-chip` `--r-small` `--r-control` `--r-tile` `--r-card` `--ease-arrive` `--ease-leave` `--dur-quick` `--dur-forward` `--dur-state` `--dur-arrive`

## Layout that holds

You write the page without seeing it until the check, so plan for the three widths before you write.

- The first screen carries the answer: a line of about 15 words (`cl-lead`) and at most two lines under it, then the drawing or table. The whole page holds about 800 words, quotes included. Anything below the first screen is something the lawyer works with, never a memo section.
- Charts keep their size: a fixed height in px and labels at `var(--t12)` or `var(--t13)`. Never an SVG `viewBox` at 100% width, which scales the text with it: read the container's `clientWidth`, draw for that width, and draw again from a `ResizeObserver`.
- Lay labels out in code: overlapping labels are the usual failure. Measure them (`getBBox()`, `getComputedTextLength()`), place them in lanes with `clauseo.lanes(items)`, and fall back to short keys (1, 2, 3) with the full labels listed below.
- Pick a scale that keeps clustered events apart: break the axis, or space events evenly by order and print each date. One distant date must not crush the rest into a sliver.
- Below 560 px (beside, in the pane) a timeline runs top to bottom and a table may drop its least useful column; nothing scrolls sideways, no label is `nowrap`, and nothing works by hover alone.
- Every control has a visible label and a focus ring (the stylesheet gives `:focus-visible` one), works from the keyboard, and respects `prefers-reduced-motion`.

## Sources

The lawyer must be able to check every fact against its paper.

- Link each event, figure or quote to the paper it came from, by its path in the matter, with spaces written `%20` and the page when you know it: `<a href="Correspondence/Notice%20to%20the%20bank.pdf#page=3">Notice of 4 March, p. 3</a>`, inside a `cl-source`. A click opens that paper; Clauseo opens only papers the matter holds. `clauseo.open(path, {page: 3})` does the same from script.
- Quote exactly what you read. Never retype or tidy a quote, and take a page or paragraph number only from the document itself.
- A web source is an ordinary `https://` link; Clauseo opens it in the browser, asking first when it should.
- Dates: write them in the data as `YYYY-MM-DD` and show them with `clauseo.date(iso)` ("4 March 2026"); say when a date is approximate or inferred and from what.

## `window.clauseo`

- `open(path, {page})`: opens a paper of the matter (path at most 1024 characters, page 1 to 100000).
- `ask(text)`: puts a question for you in the lawyer's composer, after what they typed; it never sends. Use it for "Ask about this event" buttons. At most 2000 characters.
- `copy(text)`: copies text for the lawyer, such as a table as tab-separated lines. At most 200000 characters.
- `theme` (`"light"` or `"dark"`), `lang` (`"en"` or `"hi"`), `onTheme(callback)`: redraw a canvas or chart when the look changes; returns a function that stops it.
- `table(el, {sortable, filter})`: sorting by figures (₹, commas, %), ISO dates, then words, and a filter field; returns `{sort(column, "ascending" | "descending"), filter(text)}`.
- `date(iso, options)`: a date in the lawyer's language; a date alone is never shifted by time zone.
- `lanes([{start, end}], {gap})`: the lane for each item, in the order given, so none overlap.
- `diff(a, b, into)`: a word-level comparison as `[{op: "same" | "ins" | "del", text}]`, drawn into `into` when given.
- `tabs(el, first)`: makes a `cl-tabs` work with the keyboard; returns `{choose(i)}`.

An action (open, ask, copy, a link) works only from the lawyer's own click in the page, at most one a second. A call outside its limits does nothing.

## Show it, then check what the lawyer will see

1. Write the page, then call show_view with its path in your work folder and a short title in the lawyer's words ("Chronology of the dispute").
2. Clauseo runs the page sealed at 668, 512 and 1280 px and answers with what it found and a picture at each width. Each call the lawyer sees becomes a version of the view.
3. Look at the pictures for labels on labels or on marks, text past an edge, a cramped scale, an empty area, and read the lines. Fix what you find with small edits to the same file and call show_view again with the same path. Look at most twice in all for one page: the second look confirms the fix. A colour or wording change needs no new look.
4. A page that never finishes loading (a loop that does not end) is not shown: fix it and call again.
5. When the lawyer asks for a change later, edit the same file and call show_view with the same path: it becomes the next version, and the lawyer can go back to an earlier one.

## Your reply

Two sentences of at most 50 words beside the view: the bottom line, then what the lawyer can do in the view. No caveat sentence, no description of the page, no file name or path.

"The notice period ran out on 4 April, two days before the bank replied. The chronology shows every step with its paper; filter it by party or open any notice from its row."
