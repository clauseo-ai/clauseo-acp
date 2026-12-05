// The Hindi of words-browser.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-browser.ts imports this file's type alone. Provisional (3 Dec): the
// formal आप, the danda, English names in Latin script.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // the pane's tab while the agent's browser runs, and the row of tabs' name with it
  Browser: "ब्राउज़र",
  "Documents and the browser": "दस्तावेज़ और ब्राउज़र",
  // Clauseo (the agent) holds the browser: the tag on the page, and the button that takes it
  "Clauseo is browsing": "Clauseo ब्राउज़ कर रहा है",
  "Take over": "कंट्रोल लें",
  // the request's card in the conversation, and its button, which opens the browser over the window
  "Clauseo needs you in the browser": "Clauseo को ब्राउज़र में आपकी ज़रूरत है",
  "Open the browser": "ब्राउज़र खोलें",
  "Clauseo can't see what you type there.": "आप वहाँ जो टाइप करते हैं, वह Clauseo नहीं देख सकता।",
  // the request over the browser in the whole window
  "Clauseo needs you": "Clauseo को आपकी ज़रूरत है",
  "Type straight into the page. Clauseo can't see what you type here.":
    "सीधे पेज में टाइप करें। आप यहाँ जो टाइप करते हैं, वह Clauseo नहीं देख सकता।",
  // the lawyer holds the browser without being asked: the card's heading, and what Clauseo does meanwhile
  "You have the browser": "ब्राउज़र आपके पास है",
  "Clauseo waits until you're done.": "जब तक आपका काम पूरा नहीं होता, Clauseo रुका रहता है।",
  // the lawyer's two ways out: back to the conversation with the browser still theirs, or hand it back
  "Not now": "अभी नहीं",
  "Clauseo will wait.": "Clauseo इंतज़ार करेगा।",
  "Done, carry on": "हो गया, आगे बढ़ें",
  // the tag on the page while the lawyer holds the browser
  "You're in control": "कंट्रोल आपके पास है",
  // the composer's working line while the open conversation's browser waits on the lawyer
  "Waiting for you in the browser.": "ब्राउज़र में आपका इंतज़ार है।",
  // a page's own question (alert, confirm, prompt), and its buttons
  "This page asks:": "यह पेज पूछ रहा है:",
  // the page asks before it is left (beforeunload), with no text of its own
  "Leave this page?": "यह पेज छोड़ें?",
  OK: "ठीक है",
  Cancel: "रद्द करें",
  // the page's controls while the lawyer holds the browser, each an icon with its name
  Back: "वापस",
  Forward: "आगे",
  Reload: "फिर से लोड करें",
  // the browser over the whole window, and the way back to the conversation from it
  Expand: "बड़ा करें",
  Conversation: "बातचीत",
  // before the first picture of the page arrives
  "Waiting for the page": "पेज का इंतज़ार",
  // the browser's open pages, a page with no title, the address line's name for assistive technology, and its
  // padlock's
  "Pages in this browser": "इस ब्राउज़र के पेज",
  "Untitled page": "बिना शीर्षक का पेज",
  "Page address": "पेज का पता",
  "Secure connection": "सुरक्षित कनेक्शन",
} satisfies Hindi<string>;
