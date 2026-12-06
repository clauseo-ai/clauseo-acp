// The Hindi of words-preview.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-preview.ts imports this file's type alone. Provisional (5 Dec): the
// formal आप, the danda, English names in Latin script.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // a document's tab: the pane's close for it, and the row of tabs' name while documents are open
  "Close {name}": "{name} बंद करें",
  "Documents and open files": "दस्तावेज़ और खुली फ़ाइलें",
  // the menu at the row's end while it holds more tabs than it shows
  "All open documents": "सभी खुले दस्तावेज़",
  // the PDF's bar
  "Page {n} of {count}": "पेज {n} / {count}",
  "Previous page": "पिछला पेज",
  "Next page": "अगला पेज",
  "Zoom out": "ज़ूम आउट करें",
  "Zoom in": "ज़ूम इन करें",
  "Fit width": "चौड़ाई में फ़िट करें",
  Find: "खोजें",
  Open: "खोलें",
  // the find's row
  "Find in this document": "इस दस्तावेज़ में खोजें",
  "{n} of {count}": "{n} / {count}",
  "No matches": "कुछ नहीं मिला",
  "Previous match": "पिछला मिलान",
  "Next match": "अगला मिलान",
  "Close find": "खोज बंद करें",
  "A scan: its words can't be searched.": "यह स्कैन है: इसके शब्द खोजे नहीं जा सकते।",
  // the pages down the side, over the whole window
  Pages: "पेज",
  "Page {n}": "पेज {n}",
  // opening, and a password
  "Opening {name}": "{name} खुल रहा है",
  "This document is locked with a password.": "यह दस्तावेज़ पासवर्ड से बंद है।",
  Password: "पासवर्ड",
  "Open it": "खोलें",
  "That password didn't open it. Try again.": "उस पासवर्ड से यह नहीं खुला। फिर से प्रयास करें।",
  // what went wrong, and the way on
  "This PDF is damaged, so Clauseo can't show it. Another program may still open it.":
    "यह PDF ख़राब है, इसलिए Clauseo इसे नहीं दिखा सकता। कोई दूसरा प्रोग्राम शायद इसे खोल ले।",
  "This document is no longer in the matter's folder.": "यह दस्तावेज़ अब मामले के फ़ोल्डर में नहीं है।",
  "The matter's folder didn't answer in time.": "मामले के फ़ोल्डर ने समय पर जवाब नहीं दिया।",
  "Clauseo couldn't show this document.": "Clauseo यह दस्तावेज़ नहीं दिखा सका।",
  "Try again": "फिर से प्रयास करें",
  // a reply, a resolve or an Undo of one, written to a Word file that changed since it was shown (word-tab.tsx)
  "This file changed after it was shown, so nothing was written. It now shows the file as it is.":
    null,
  // words chosen in a document
  "Ask about this": "इसके बारे में पूछें",
  Copy: "कॉपी करें",
  // a numbered passage an answer links, drawn over the document: its number goes back to the answer's sentence
  "Back to the answer, passage {n}": "उत्तर पर वापस, अंश {n}",
} satisfies Hindi<string>;
