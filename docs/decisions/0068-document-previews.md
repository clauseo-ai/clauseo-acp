# 0068: Document previews

## Context

A lawyer's papers opened outside Clauseo: a press on a PDF or a Word document started the
computer's program for it (decision record 0026), so reading a clause the answer named meant
leaving the conversation, finding the page and coming back. The previews show a matter's PDFs (and,
when the Word view joins, its Word documents) inside the room, beside the conversation, at the
place the answer points to.

What forced the shape:

- A paper is many megabytes. The window's `ipc::Channel` carries 8 KB messages under a byte cap
  (0019) and Tauri's events reach every webview; neither may carry a file. A command that reads a
  file into the page by its path would be a way for a page to read any file.
- The app's CSP (`tauri.conf.json`) has `script-src 'self'` with no `'wasm-unsafe-eval'`, a
  `connect-src` with no `'self'`, Trusted Types required for scripts, and `style-src 'self'`. pdf.js
  by default starts its worker from a `blob:` URL when it reads the page's origin as `null`
  (`tauri://localhost`), fetches its CMaps and standard fonts, and decodes JPEG 2000, JBIG2 and
  ICC colour with WebAssembly.
- A 1,000-page PDF must open without the whole file being read, and a file the agent edits, or the
  lawyer saves from another program, changes on disk while it is open.
- Rohan's bar: no jank. Every page stands at its size before it draws, nothing moves after first
  paint, a change on disk updates in place, and the blank app stays blank.

## Decision

### Where a paper's bytes come from (`crates/desktop/src/paper_scheme.rs`)

A custom URI scheme, `clauseo-paper`, registered with `register_asynchronous_uri_scheme_protocol`:
no plugin, no command, no permission. It answers the `main` webview alone, and a request only when
its `Origin` is exactly the app's (`browser_scheme::from_app`, the rule `clauseo-browser` keeps).

- `GET /file?ref=<file ref>[&tag=<tag>]`, with or without one `Range: bytes=...`. A paper is named
  by the file ref the matter's papers list gave it, as `open_file` names one, never by a path. The
  host refuses a ref it did not issue (`locate_file`); the file must still be inside its matter's
  folder (both resolved, symlinks followed: `open::check_document`), the folder still the matter's
  (its marker), and of a type that previews (`PREVIEW_TYPES`: `pdf`, `docx`). Each refusal of that
  kind is the same empty 404.
- One range is answered 206 with `Content-Range`, at most 16 MiB; several ranges, or one outside
  the file, 416. No range is the whole file, up to 64 MiB (a Word document is read whole), else 413.
- Every answer carries `ETag`: the file's length and modification time. A request with `tag` that
  no longer matches is 412, so a reader never joins bytes of two versions of a file.
- The reads run on a thread of their own for at most `FOLDER_WAIT` (a share that does not answer is
  503), never on the async runtime. Nothing is logged.
- The CSP names the scheme in `connect-src` only (`clauseo-paper: https://clauseo-paper.localhost`).

The window learns that a file changed from the papers list, which live papers already keeps
current (0055): a tab's version is the paper's size and time as listed, and a new version reads the
file again.

### pdf.js under the CSP (`ui/app/src/room/preview/pdf/engine.ts`)

pdfjs-dist 6, in the PDF view's own lazy chunk with its stylesheet.

- The parser is a module worker of the app's origin, started through the `clauseo-sanitize`
  Trusted Types policy (its URL is one of the policy's `SCRIPTS`) and handed to pdf.js as its port.
- The file's bytes come in ranges through a `PDFDataRangeTransport` over `clauseo-paper`: the head
  (256 KiB) first, with the length and the tag, then 256 KiB chunks at that tag; pdf.js reads ahead
  nothing (`disableAutoFetch`).
- The CMaps and the standard fonts are bundled as modules, one per file, loaded on first need
  (Vite's `?bytes`), and handed over by a `BinaryDataFactory`, so pdf.js fetches nothing and
  `connect-src` gains no `'self'`. Fonts a file does not embed are drawn from the standard fonts,
  never the computer's, so a page draws the same everywhere and no `@font-face` is written.
- WebAssembly is off. JPEG 2000 and JBIG2 decode with pdf.js's JavaScript decoders, served as two
  files of the app (`assets/pdfjs/`, by name, as pdf.js imports them). ICC colour profiles are not
  applied (pdf.js's colour management is WebAssembly only): a calibrated image shows with the
  default conversion. PDF scripting and XFA forms are off.

### The view (`ui/app/src/room/preview/pdf/`)

pdf.js's own `PDFViewer` in a scroll box: continuous pages, drawn as they near the screen at the
screen's density, the last drawing kept and scaled while a new zoom draws, text layers for choosing
and copying words, link layers for links inside the file. On top of it:

- Every page's box takes its own size (mixed sizes, turned pages) in a pass right after the first
  page draws, the page in view held in place while boxes above it change.
- Fit width fits the widest page, with a gutter, and follows the box's width (the pane, Expand, the
  window, a scroll bar coming); pdf.js's own fits the page in view, so a wider page further on
  would spill sideways.
- The place is a page and how far down it, kept by the tab while it is open.
- A changed file is opened again behind the one shown, at the same place, and takes its place once
  its page has drawn: nothing flashes, nothing moves.
- The bar: "Page 6 of 18" with previous and next, the zoom (minus, its percent or Fit width, plus),
  Find, Open (the program, as the line did before), Expand. Over the whole window a page opens at a
  reading size (its widest page 900 CSS px, centred on the desk), not blown up to the window's
  width; Fit width is one press away, and a zoom set by hand stays as it is in both places. Command or Control with F finds while
  the focus is in the view; Escape closes the find, then leaves the whole window. Find marks every
  hit, counts them and steps through them; a file whose pages hold no words says it is a scan.
- A password is asked in the pane, and a wrong one says so. A damaged file, a paper gone from the
  folder or a folder that did not answer is a sentence with a way on.
- A link in the file to the web or mail goes through `open_external`, as an answer's link does.
- Colours keep their meanings: yellow is the lawyer's to act on, red and green a change's, and none
  of them marks words here. The words an answer pointed to take the relied tone (the reader's
  `--relied-mark` tint and `--relied` line, the light look's, since paper is white in both looks);
  Find's hits a cool grey-blue, the one in hand deeper and ringed. The text layer is multiplied into
  the page, so every tint lies under the drawn words.
- Chosen words raise "Ask about this | Copy". Ask about this calls the tab's callback, which the
  room does not give yet: the composer's quote of a document comes when the Word view joins, so
  today the control offers Copy alone.

### Tabs (`ui/app/src/room/preview/doc-tabs.ts`, `room-pane.tsx`)

- A press on a paper that previews opens it as a tab of the right-hand pane beside Documents and the
  Browser: a line of the Documents list (and Space on it, a button's own key), a change note's
  paper, a file link or a paper reference in an answer, a paper Find found (in its own matter's tabs).
  The pane shows where it was hidden. Every
  other type opens as before. `which.ts` is the one switch point: a type, the view it opens in.
- A document's tab is a wide tab, as the browser's is: the pane widens and the conversation's
  column stays centred in the work. From 640 to 999 px, and in a portrait window, it stands in the
  wide panel over the work, as the browser does. Expand gives it the whole window (the view stands
  fixed over the window, in place, so nothing is mounted again), with the way back to the
  conversation; Escape goes back.
- A tab has its type's icon, its name cut in the middle, and a close a pointer presses; the head's
  close closes the tab in front, with the document's name, for the keyboard. Documents stays at
  the row's start however far the tabs scroll, the tab in front stays in view beside it as the row
  narrows, and while the row holds more than it shows, a menu at its end lists every open document.
- Tabs are kept per matter, in memory: another matter shows its own, and coming back shows these
  again. A new start of the app opens none. At most 10 tabs: one more closes the one longest out of
  the front. The 3 tabs most recently in front stay drawn (each holds its file and its pages); a tab
  further back is taken off the page and comes back at its kept place when pressed.

### A link that points into a file (`ui/components/src/markdown/paper-point.ts`)

A file link's fragment may name a page and words: `Lease%20deed.pdf#page=6&text=not%20less%20than`.
The grammar is tolerant: `page=`, `p=` or a bare `page6`; `text=`, `search=`, `quote=`, `words=`
or `highlight=`; a text fragment's `:~:text=` start; parts joined by `&` or `;`. The PDF opens at
the page and marks the words when that page holds them (quotes, dashes, line breaks and a
line-end hyphen compared loosely); otherwise at the page, or the top, with nothing marked. Clauseo's
legal instructions ask the agent for that form (`crates/profile/assets/instructions/legal.md`).

### A view's props (`ui/app/src/room/preview/view.ts`)

A view is a lazily loaded component with plain props, nothing from the room's contexts: `reader`
(the paper's head, ranges and whole file), `version`, `name`, `path`, `expanded`, `onExpand`,
`onCollapse`, `onOpenOutside`, `at` (a page, words, or a .docx's first change), `kept` and
`onKeep` (its own place, kept by the tab), `onLinkOut`, `onAsk` (optional), and `revisions` (a
.docx's `Revisions`, the path that exists). The Word view joins with one line in `which.ts` and
one in `doc-tab.tsx`'s views.

## Consequences

- New door (`docs/threat-model.md`): the scheme, the main window's own origin only, papers by
  issued file ref only.
- Nothing new is stored or logged. Tabs and places live in memory.
- The first PDF opened loads the view's chunk (pdf.js about 200 KB gzip, its stylesheet 24 KB
  gzip), and the parser's worker (about 1.2 MB) starts; the blank app loads none of it. The tab
  draws a blank page where the first page will stand while the chunk loads.
- Pages draw on the main thread. pdf.js 6's drawing worker (`pdf.renderer`) was tried in the real
  app and pdf.js fell back to the main thread in WKWebView; measured there, main-thread drawing held
  the frame rate (see the pull request's Performance), so the worker is not shipped.
- Limits: ICC-calibrated colour is not applied; PDF forms show their stored appearance and are not
  fillable; scripts in a PDF never run. A document with one landscape page among portrait ones fits
  the landscape page's width at fit width, so the portrait pages stand narrower than they would
  alone. A paper chip in a sent question does not open a preview yet (its chips belong to the
  composer's work in progress); the join adds it.
- A later change must keep: papers named by file ref, never a path; the scheme to the main
  window's origin; pdf.js fetching nothing and evaluating nothing; one switch point for which papers
  preview.

## Status

proposed

## Date

2026-12-05
