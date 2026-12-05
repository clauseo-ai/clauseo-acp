// The Hindi of words-preview.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-preview.ts imports this file's type alone. The Hindi is to come (null:
// the English shows).
import type { Hindi } from "./words-core.ts";

export const HI = {
  // a document's tab: the pane's close for it, and the row of tabs' name while documents are open
  "Close {name}": null,
  "Documents and open files": null,
  // the PDF's bar
  "Page {n} of {count}": null,
  "Previous page": null,
  "Next page": null,
  "Zoom out": null,
  "Zoom in": null,
  "Fit width": null,
  Find: null,
  Open: null,
  // the find's row
  "Find in this document": null,
  "{n} of {count}": null,
  "No matches": null,
  "Previous match": null,
  "Next match": null,
  "Close find": null,
  "A scan: its words can't be searched.": null,
  // the pages down the side, over the whole window
  Pages: null,
  "Page {n}": null,
  // opening, and a password
  "Opening {name}": null,
  "This document is locked with a password.": null,
  Password: null,
  "Open it": null,
  "That password didn't open it. Try again.": null,
  // what went wrong, and the way on
  "This PDF is damaged, so Clauseo can't show it. Another program may still open it.": null,
  "This document is no longer in the matter's folder.": null,
  "The matter's folder didn't answer in time.": null,
  "Clauseo couldn't show this document.": null,
  "Try again": null,
  // words chosen in a document
  "Ask about this": null,
  Copy: null,
} satisfies Hindi<string>;
