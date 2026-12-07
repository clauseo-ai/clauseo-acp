# 0068: Document previews

## Context

A lawyer's papers opened outside Clauseo: a press on a PDF or a Word document started the
computer's program for it (decision record 0026), so reading a clause the answer named meant
leaving the conversation, finding the page and coming back. The previews show a matter's PDFs and
Word documents inside the room, beside the conversation, at the place the answer points to.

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
  host refuses a ref it did not issue (`locate_file`). The folder, its marker and the file are
  opened once and checked on what was opened (`paper_scheme/held.rs`): on Unix the marker and each
  part of the file's path are opened through the folder's handle with `O_NOFOLLOW`, `..` refused,
  so nothing outside the folder is read whatever is swapped in meanwhile; on Windows the same by
  handle: the folder opened with `FILE_FLAG_BACKUP_SEMANTICS`, the marker and each part opened
  relative to the handle above (`NtCreateFile`), a junction or symbolic link refused, a cloud
  placeholder (`OneDrive`, `iCloud`) opened through its filter and held to the same file. A marker that cannot be read, or names
  another matter, is a refusal (the opener lets an unreadable one through; this scheme does not).
  The file must be of a type that previews (`PREVIEW_TYPES`: `pdf`, `docx`). Each refusal of that
  kind is the same empty 404.
- One range is answered 206 with `Content-Range`, at most 16 MiB; several ranges, or one outside
  the file, 416. No range is the whole file, up to 64 MiB (a Word document is read whole), else 413.
- Every answer carries `ETag`: the open file's identity, on Unix its device, inode, length and its
  modification and change times in nanoseconds (no program can set a change time, so other bytes
  of the same length with a kept time are another tag, and a replacement is another inode), read
  from the handle before the bytes and again after them. A request with `tag` that no longer
  matches, or a read the file changed under, is 412, so a reader never joins bytes of two versions
  of a file. Measured per range on the mini: two fstat 0.9 µs; a SHA-256 of a 4.2 MB PDF, the other
  identity weighed, 1.3 ms.
  Reading a file leaves its change time alone; an extended attribute written to it moves it
  (measured on the mini: `xattr -w` moved it, `cat` and `mdls` did not). So the scheme's own reads
  never retag a file; an attribute LaunchServices writes when Open in Word or `open_file` opens it,
  or one a sync client writes, changes the tag once, and an open PDF reads the file again once.
  Not seen on a sync folder (iCloud Drive, OneDrive, Dropbox, Google Drive): none was tried here.
- A hard link in the matter's folder to a file elsewhere is served: it is a name of that file in
  the folder, as the papers list and `open_file` take it, and whoever made it could read the file
  already; the scheme adds no reach. A symbolic link or a junction is refused.
- The reads run on a thread of their own, never on the async runtime, at most four at once in one
  matter's folder, each counted until its thread ends, so a stalled share holds up only its own
  matter. A request past them waits its turn (pdf.js asks for several ranges together); the wait
  and the read share one bound, `FOLDER_WAIT`, past which the answer is 503 (the folder did not
  answer). One past 64 waiting in a folder is 429 at once. The window tries a 429 or a 503 again
  with growing waits before a read fails, and an open PDF whose folder stops answering keeps its
  drawn pages, reads the file again, and after the last try says so with Try again over them.
  Nothing is logged.
- The scheme answers a CORS preflight (`OPTIONS`) from the app's own page with `GET` and `Range`
  allowed and nothing else; a one-range `Range` is a safe header in the Fetch standard, so no
  WebView should need one.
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
- pdf.js runs as its legacy build (`pdf/pdfjs.ts` and `pdfjs-viewer.ts` on the page, the parser's
  `components/src/lib/pdf-parser-worker.ts`), which polyfills the newer built-ins the modern build
  calls, among them Map's `getOrInsertComputed` (WebKit has it from Safari 26.2) and Uint8Array's
  `toHex` (18.2). Three it uses unguarded and does not supply are set in both threads by
  `components/src/lib/pdf-builtins.ts`: `Promise.withResolvers` and `AbortSignal.any` (Safari
  17.4, Chromium 119 and 116) and ArrayBuffer's `transferToFixedLength` (17.4, Chromium 114; the
  parser calls it on every font it sends). `pdf/old-webview.test.ts` deletes those and the ones the
  legacy build supplies before pdf.js loads, and still opens, shows and reads a PDF. Its syntax
  still needs Safari 17.0 and Chromium 112 (a regular expression with the `v` flag in the viewer;
  class static blocks need 16.4), short of the app's floors (macOS 13.0, whose Safari 16.1 a Mac
  without Safari updates keeps; WebView2 111): there the view's code fails to load and the tab says
  it couldn't show the document, with Open (`pdf/unopened.tsx`), and a parser that cannot start
  fails its opens the same way rather than leave them waiting. Neither has run on such a webview.
  Cost, measured: the view's code 164.4 KB brotli before, 184.1 KB after, the parser 303.1 KB and
  317.4 KB; press to first page on the mini, warm medians, 133 and 137 ms for the 1,000-page file,
  86.5 and 84 ms for a 130-page report (cold, about 550 and 450 ms both ways).

### The view (`ui/app/src/room/preview/pdf/`)

pdf.js's own `PDFViewer` in a scroll box: continuous pages, drawn as they near the screen at the
screen's density, the last drawing kept and scaled while a new zoom draws, text layers for choosing
and copying words, link layers for links inside the file. On top of it:

- Every page's size is read before the first page shows (in batches of 32, so a folder's queue
  never fills), and every page's box takes its own size (mixed sizes, turned pages). Measured on
  the mini, press to first page: a 60 MB 300-page scan 421/418/191 ms with sizes up to the opening
  page against 437/204/418 ms with every size; the 1,000-page file 91/97/86 against 98/94/96. A
  file whose sizes take more than 1 s to read (a large file on a slow share) shows at the widest
  page sized by then; the rest are sized after without changing the zoom, so a wider page found
  later scrolls sideways rather than move what the reader sees.
- Fit width fits the widest page, with a gutter, and follows the box's width (the pane, Expand, the
  window, a scroll bar coming); the zoom is set once, before the first page is seen, and nothing
  moves after. pdf.js's own fits the page in view, so a wider page further on would spill sideways.
- The place is a page and how far down it, kept by the tab while it is open.
- A changed file is opened again behind the one shown, at the same place, and takes its place once
  its page has drawn: nothing flashes, nothing moves.
- Text layers are emptied one node at a time (`stage.ts`). WebKit keeps the spans, line breaks and
  words that a `replaceChildren` (with or without new children) or a `textContent = ""` takes out,
  through any collection, until its low-memory handler runs; taken out one at a time, or with their
  parent, they go with the next collection. In a bare WKWebView, 600 layers of 30 lines emptied in
  one go kept all 18,000 spans (153 MB); emptied one at a time, none (64 MB). pdf.js empties a
  page's layer in one go when the page scrolls out of the few it keeps drawn and when the file
  closes: twenty opens of the 1,000-page file read to page 34 kept 22,934 spans in the app before,
  85 after. The emptying wraps pdf.js's own clearing of a layer (`TextLayerBuilder`'s `cancel`):
  a pdf.js without that method is left unwrapped and its PDFs open as before, without the emptying,
  which the console says once, and `stage.test.ts` fails on such an upgrade. The wrap is marked, so
  a module evaluated again never wraps it twice. Detaching a layer and letting pdf.js clear it off
  the page keeps the same nodes (300 layers of 400 spans: 33,200 held, as with no detaching).
  Emptying node by node costs the frame a close falls in about 1 to 3 ms (median 29 ms before, 30.5
  after, a 130-page report closed with ten pages drawn) and nothing measurable while scrolling. A
  closed file's page views are destroyed once its box is off the page, so their canvases are
  zeroed then, not at WebKit's next collection.
- The bar: "Page 6 of 18" with previous and next, the zoom (minus, its percent or Fit width, plus),
  Find, Open (the program, as the line did before), Expand. Over the whole window a page opens at a
  reading size (its widest page 900 CSS px, centred on the desk), not blown up to the window's
  width; Fit width is one press away, and a zoom set by hand stays as it is in both places. Command or Control with F finds while
  the focus is in the view; Escape closes the find, then leaves the whole window. Find marks every
  hit, counts them and steps through them; a file whose pages hold no words says it is a scan.
- A password is asked in the pane, and a wrong one says so. A damaged file, a paper gone from the
  folder or a folder that did not answer is a sentence with a way on.
- A link in the file to the web or mail goes through `open_external`, as an answer's link does. A
  Word link carries the words it shows, which the confirm compares with where it goes. A PDF link
  always asks, naming the site: what a PDF shows cannot be read from it. A font's ToUnicode map
  can make "secure-bank.com" on the page read as "secure-bank com" (tried with a crafted file:
  pdf.js's text layer read exactly that), and words drawn as an image or as paths are not in the
  text at all, so no words taken from the page can be trusted to name the site the lawyer saw.
- Colours keep their meanings: yellow is the lawyer's to act on, red and green a change's, and none
  of them marks words here. The words an answer pointed to take the relied tone (the reader's
  `--relied-mark` tint and `--relied` line, the light look's, since paper is white in both looks);
  Find's hits a cool grey-blue, the one in hand deeper and ringed. The text layer is multiplied into
  the page, so every tint lies under the drawn words.
- Chosen words raise "Ask about this | Copy". Ask about this puts the words in the open
  conversation's composer (below); with no composer to take them (none open, or an archived
  conversation) the control offers Copy alone.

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
line-end hyphen compared loosely); otherwise at the page, or the top, with nothing marked. A Word
document takes the words alone (`Reply.docx#text=two%20months`). Clauseo's legal instructions ask
the agent for that form, for both (`crates/profile/assets/instructions/legal.md`).

### Marks from an answer (`ui/app/src/room/preview/answer-marks.ts`, `pdf/marks.ts`)

Pressing an answer's link into a paper brings every link that answer (its row, by entry id) makes
into the same paper: each passage numbered once, in the order the answer first links it, the
pressed link's in hand. A link with no words is no passage. The answer's links carry their paper
and place as `data-paper`, `data-page` and `data-words` (`markdown/link.tsx`), and
`MarkdownHost.openPath` takes the link pressed. The PDF view draws the passages over the page in
its own layer, never in the file: the relied tone, lighter for those not in hand, the one in hand
full with the relied line, each with its number when there are two or more. A passage is found in
the page's text layer loosely, character by character so each kept character knows its node; one
the layer can't find falls back to the find's single mark. A number pressed goes back to the
answer's first link to that passage, scrolled to the middle and focused; pressing a sentence's link
holds its passage in hand. The Word view takes the same list (`marks`, the one in hand, `onMark`)
as it does in a PDF.

### Ask about this (`ui/app/src/room/preview/ask-quote.ts`, `components/src/clauseo/quote-text.ts`)

Words chosen in a preview go into the open conversation's composer as a quote: plain text, one
home for its form, `From page 6 of "Leases/Lease deed.pdf":` (a Word file's head has no page) and
each line of the words after `> `. The composer holds it as one of its paste chips, drawn as the
quote's chip (the file's icon, its name, the page and the words on one line), so the field and its
keystroke path are untouched; it goes after what the field holds, the field takes the focus, and
nothing is sent. A sent question draws the quotes at its head as the same chip, and a stopped
question given back to the field brings them back as chips. Pressing a quote's chip in a sent
question opens the document at its words; pressing a paper's chip opens its preview, as an
answer's link does. The agent reads only the text. A quote's chip says its words came from that
file through Ask about this, so only Ask about this makes one: text pasted, dropped or typed in a
quote's form (an email's, a web page's) gets a word joiner (U+2060, which shows nothing) before
it and stays the plain text it is, in the composer and once sent (`quote-text.ts` `plain`).

### Word documents (`ui/app/src/room/preview/word-tab.tsx`)

`which.ts` lists `.docx` beside `.pdf`. The Word view (its own folder, `preview/word/`, and the
reader in `components/src/docx/`) is bound by the tab: the whole file from the reader, the version,
Expand and the way back, Open in Word, links out, Ask about this, and the tracked changes through
the path that exists (`room/word/revisions.ts`): Accept, Reject, Accept all and Undo, the Word
lock's dialog, and Clauseo's own changes named by `CLAUSEO_AUTHOR` (the profile's default author).
The wall's Tracked changes and the change note open the preview at the first change; a window with
no way to a paper's bytes opens papers with their programs, as before.

**Off in 0.1.1: the page reads only.** Deciding changes and answering comments from inside the page
was built and switched off by one constant, `preview/word-writes.ts`'s `WORD_PAGE_WRITES`, because a
third review of the page's paths from a press to a write still found ways a press could decide or
answer something other than what was on screen. Off, the tab gives the view no `review`, no
`comments` and no `redrawing`, and a lawyer decides in the tracked-changes list of 0.1.0
(`room/word/changes-pane.tsx`).

*Amended 2026-12-07 (0.1.2, the page writes again):* `WORD_PAGE_WRITES` is on. What makes it safe is
the host, not more view code: the page no longer chooses what is written from its own model of the
file, it says what it showed, and the host decides only where the file holds exactly that.

- **What a write carries.** `DecideRevisions` names its changes as `shown`, one `ShownChange` per
  change: the w:ids its drawn, unhidden marks carry (each mark carries its own w:id, `Rev.w`, so a
  change drawn in part names only the part drawn), its kind, author and part, and its own words as
  drawn (not a change's inside it, a move's landing side only, none for formatting; at most
  `MAX_SHOWN_TEXT_CHARS`). The page reads it from its own elements at the press
  (`preview/word/render/shown.ts`), never from its model: a mark counts only where it is drawn,
  not hidden by the view or the filter, has a size, and lies whole inside every box on the page
  that clips what it holds (an exact-height row, a box whose overflow is hidden), so words the
  lawyer cannot see are never sent as shown; a mark scrolled out of view still counts. Accept all adds `whole`: everyone's set,
  or one person's. `WriteComment` adds `shown`, a `ShownThread`: the first comment's author, date
  and words (paragraphs joined by ` / `) and the words it is anchored to on the page. The
  tracked-changes list sends its entries as the host listed them: there the host compares its own
  listing with the file again, which catches only a file changed in between, as the list shows the
  host's own reading.
- **Where the host checks it.** `crates/host/src/revisions/shown.rs`, in `decide` and
  `write_comment`, after the version check and before stetdoc's edit, against stetdoc's `check`
  and ledger of the same bytes, both kept by their `DocVersion` (`revisions/checks.rs`), so a
  decision after its list runs no stetdoc read. Every change of stetdoc's that a shown id belongs
  to must be covered exactly by the shown ids (several entries may make up one change, never one
  entry two), with the same kind, author and part, and the same words without their spacing
  (where stetdoc cut its words at 1,000 characters with `…`, they must begin the page's). With
  `whole`, the set stetdoc lists for everyone, or for that author, must be the set shown. A thread
  must be the one stetdoc lists for the comment: its first comment's author, day and words, and
  its anchor (stetdoc cuts an anchor at 100 characters; a cut one must begin the page's). Anything
  else refuses the whole write with `word.not_as_shown`, and the file stays byte for byte as it was.
  After stetdoc's edit and before anything is written, the host checks the edited copy too: it
  must hold every change of the file less exactly the ones named. stetdoc takes another person's
  deletion inside a rejected insertion with it, and a note's changes with a deleted reference;
  such an edit is refused the same way. That check of the edited bytes is kept by their version,
  so the list read after the decision runs no stetdoc check.
- **What the lawyer sees.** The bar, or the thread's card, says "What this page showed isn't what
  the file holds now, so nothing was written. The page now shows the file as it is."; the tab reads
  the file again and the page draws it, with nothing in hand.
- **What the page no longer does.** It does not decide which ids may be sent (the host does), and
  it does not look for the change in hand again after a reload by likeness: a reload that leaves
  every change as it was keeps the change in hand; after the lawyer's own decision the next change
  is put in hand only where it is the same change by key and content, and the page scrolls to it;
  any other reload leaves nothing in hand. Pointing at a change no longer takes it in hand; a press
  does. While a page is being drawn no reply field takes words, as a card may show another
  thread once the page is whole. Accept all is offered only while every change of its set is drawn here. A page that is
  being drawn again is no drawing's whole page, whatever its version, until it is whole.

What the host cannot tell apart: two changes the same in every way it compares (the same words by
the same person in the same part, under the ids the page names). The page keeps such a pair apart
by not restoring the change in hand across a reload that changed the changes. Words the page draws
otherwise than stetdoc reads them (a symbol font mapped, a field's result) make a change the page
cannot decide; it is refused, never written, and the tracked-changes list decides it.

The view draws what Word draws as far as a continuous page can: each section's header stands at its
start and its footer at its end, once, never repeated per page: the preview is one continuous page,
not a print layout. Calibri and Cambria exist on a Mac only inside Office, so the view carries their
metric-compatible stand-ins, Carlito and Caladea (SIL Open Font License, `ui/app/public/fonts`,
`LICENSES/`), declared in the view's own sheet and fetched by the webview only when a document's text
asks for them; the blank app and the room's first load carry none of them. Pictures in EMF, WMF and
TIFF, which the webview can't draw, are drawn by the view's own decoders. The tab binds the view's
numbered marks (`marks`, `hand`, `onMark`), its kept place (`kept`, `onKeep`), its comment threads
(`comments`, through `room/word/comments.ts`) and the host's refusal (`review.refused`); Expand is
the view's own.

### Comment threads (`HostCommand::WriteComment`, `crates/host/src/revisions/comment.rs`)

A reply, a resolve or a reopen of a Word file's comment thread goes as a decision of tracked
changes does: one stetdoc edit of a private copy, the copy's version checked first
(`word.revisions_stale`), then that the file holds the comment (`command.invalid`), then that Word
does not hold the file (`matter.file_locked`), and the file written between an outside-edits
checkpoint and a `comments` one. A comment is named by Word's own id (`w:id`), which stetdoc names
`c<id>`. A reply is under the lawyer's name as the profile gives stetdoc. The window's writer is
`room/word/comments.ts`, bound to the Word view's `comments`.

Every write names the bytes it was made from. The Word tab hashes each load's bytes as the host
hashes a file (SHA-256, `DocVersion`), the view says which load it drew (`onDrawn`), and a decision
or a comment write carries that load's hash: the host refuses it (`word.revisions_stale`) when the
file is not those bytes, so ids drawn from one file never land on a newer one's changes or comments,
whatever list was read since. The host's grouping of ids reaches the view only while it was read
from the same bytes. A write answers what it came to (done, refused, cancelled at the lock, never
sent); none answers success unsent. Word holding the file leaves the write waiting on the lock's
dialog: Try again sends it with the same version, Cancel answers cancelled, and a Try again refused
for another reason closes the dialog and is said. A decision's or a comment write's answer names
the version of the bytes it wrote (`left`); Undo sends `UndoWordEdit`, which restores the file from
the write's `before` only while the file is still those bytes, checked on the matter's thread
before anything is recorded or written (the wall's tracked-changes list, which restored by
`RestoreVersion` alone, had the same hole and now sends the same). A decision names its changes by
id, always, each as it was shown (see the amendment above): Accept all names the changes the view
shows, as its whole set, under a filter that person's; the wall's list names the changes it lists. `DecideRevisions` has no "every change in
the file" any more, so nothing can decide a change the lawyer was not shown. A decision may name up
to 10,000 ids, given to stetdoc 500 an edit (a change's ids in one) in one write. The ids of the
changes are read with stetdoc's `check`, which the list read runs; a decision on the same bytes
reuses it, kept by their version (`revisions/checks.rs`), instead of running it again (20 to 50 ms
each on the kit's 143-change Credit Agreement). A change's id is unique in a file by the standard
(ECMA-376); a file that reuses one in two parts (the body and a header), as a tool or a hand edit
can leave it, has two changes that stetdoc decides together by that id, and it cannot confine an
edit to one part, so a decision naming such an id is refused before the edit
(`word.change_id_shared`). What Word itself writes was not seen: no file at hand has changes in two
parts, and Word here cannot save. The `revisions` and `comments` checkpoints name the Word file and
what was done (`CheckpointRecorded`'s optional `word`: accepted, rejected, replied, resolved,
reopened), so the Versions list says "You replied to a comment in Reply to the bank.docx"; one an
older Clauseo recorded names nothing and shows its time alone.

### A view's props (`ui/app/src/room/preview/view.ts`)

A view is a lazily loaded component with plain props, nothing from the room's contexts: `reader`
(the paper's head, ranges and whole file), `version`, `name`, `path`, `expanded`, `onExpand`,
`onCollapse`, `onOpenOutside`, `at` (a page, words, or a .docx's first change), `kept` and
`onKeep` (its own place, kept by the tab), `onLinkOut`, `onAsk` (optional), and `host` (the
transport and the matter, from which a .docx's tab reads and decides its tracked changes). `at`
also carries an answer's marks. A view joins with one line in `which.ts` and one in
`doc-tab.tsx`'s views.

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
  alone. A Word document's headers and footers stand at its sections' starts and ends, not repeated
  on each page.
- Not yet emptied one node at a time: the Word view's pages on a reload that builds them again,
  its notes, page marks and comment pins (`word/render/page.ts`, `word/render/marks.ts`), and the
  composer's token boxes (`components/src/clauseo/composer-tokens.ts`). Each keeps what its
  `replaceChildren` takes out until WebKit's low-memory handler runs.
- The Word reader's worker unzips a file with `DecompressionStream("deflate-raw")`, which WebKit
  has from Safari 16.4, without a test for it; the rest of the Word view's code uses nothing newer
  than Safari 16.4 that is not guarded (scanned against the same list as pdf.js).
- WebKit keeps one font face per PDF opened, through its low-memory release (WebCore's FontFace
  objects: 20, 40 and 60 after 20, 40 and 60 opens of the 1,000-page file; none in Chromium), its
  size not measured; its cache of the fonts drawn levels off (about 990, 944, 922 entries). pdf.js's
  `disableFontFace` (glyphs drawn as paths) avoids both; its cost to drawing is not measured, so it
  stays off.
- A later change must keep: papers named by file ref, never a path; the scheme to the main
  window's origin; pdf.js fetching nothing and evaluating nothing; one switch point for which papers
  preview.

## Status

proposed

## Date

2026-12-05
