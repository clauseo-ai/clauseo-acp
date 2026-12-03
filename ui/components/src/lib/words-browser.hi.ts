// The Hindi of words-browser.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-browser.ts imports this file's type alone. Provisional (3 Dec): the
// formal आप, the danda, English names in Latin script.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // the pane's tab while the agent's browser runs, and the row of tabs' name with it
  Browser: "ब्राउज़र",
  "Documents and the browser": "दस्तावेज़ और ब्राउज़र",
  // the line over the page while Clauseo (the agent) holds the browser, and the button that takes it
  "Clauseo is using this browser.": "Clauseo इस ब्राउज़र का इस्तेमाल कर रहा है।",
  "Take over": "कंट्रोल लें",
  // Clauseo asked the lawyer to act in the page (its reason in its own words), and what the lawyer may do there
  "Clauseo asks: {reason}": "Clauseo कहता है: {reason}",
  "Type straight into the page. What you type stays out of the conversation.":
    "सीधे पेज में टाइप करें। आप जो टाइप करते हैं, वह बातचीत में नहीं जाता।",
  // the lawyer holds the browser without being asked
  "You have the browser. Clauseo waits until you hand it back.":
    "ब्राउज़र आपके पास है। जब तक आप इसे वापस नहीं देते, Clauseo रुका रहता है।",
  "Hand back": "वापस दें",
  // a page's own question (alert, confirm, prompt), and its buttons
  "This page asks:": "यह पेज पूछ रहा है:",
  // the page asks before it is left (beforeunload), with no text of its own
  "Leave this page?": "यह पेज छोड़ें?",
  OK: "ठीक है",
  Cancel: "रद्द करें",
  // the page's controls while the lawyer holds the browser
  Back: "वापस",
  Forward: "आगे",
  Reload: "फिर से लोड करें",
  // the panel over the whole window, and back to the pane
  Expand: "बड़ा करें",
  "Back to the conversation": "बातचीत पर लौटें",
  // before the first picture of the page arrives
  "Waiting for the page": "पेज का इंतज़ार",
  // the browser's open pages, a page with no title, and the address line's name for assistive technology
  "Pages in this browser": "इस ब्राउज़र के पेज",
  "Untitled page": "बिना शीर्षक का पेज",
  "Page address": "पेज का पता",
} satisfies Hindi<string>;
