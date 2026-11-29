// The Hindi of words-views.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-views.ts imports this file's type alone. The sealed frame's kit
// (ui/app/src/view-frame/kit.ts) bundles this list too: inside the frame there is no chunk to load it from.
// Every Hindi line here is provisional, for a Hindi-speaking lawyer to read.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // an interactive view in an answer, while its frame starts
  "Building the view…": "व्यू बन रहा है…",
  // the frame never said it was ready, or its page couldn't be read
  "The view didn't open.": "व्यू नहीं खुला।",
  // under a view, when the clipboard refused the words the view asked to copy
  "Nothing was copied from the view.": "व्यू से कुछ कॉपी नहीं हुआ।",
  // the line under a view: its title, then its version when it has had more than one
  "Version {n}": "संस्करण {n}",
  // puts the view in the papers' place, beside the conversation
  "Open beside": "बगल में खोलें",
  // fills the window with the view; Esc comes back
  Expand: "बड़ा करें",
  // an earlier version, folded to one line: "Chronology, version 1"
  "{title}, version {n}": "{title}, संस्करण {n}",
  Show: "दिखाएँ",
  Hide: "छिपाएँ",
  // a version whose step was undone
  Undone: "पूर्ववत किया गया",
  // the version shown last, in the picker beside
  Latest: "नवीनतम",
  // the picker's heading, beside
  "Versions of this view": "इस व्यू के संस्करण",
  // the expanded view's way back, with Esc
  Close: "बंद करें",
  // the pane beside: back to the papers
  Back: "वापस",
  // the kit's filter over a table, inside a view: its field's label, and the line when nothing matches
  Filter: "छाँटें",
  "No rows match.": "कोई पंक्ति मेल नहीं खाती।",
  // Settings, beside the browser: the switch and its one line
  "Interactive views in answers": "उत्तरों में इंटरैक्टिव व्यू",
  "Chronologies, charts and tables you can sort, in the answer. Sealed off from the web.":
    "उत्तर में घटनाक्रम, चार्ट और तालिकाएँ जिन्हें आप क्रम में लगा सकते हैं। वेब से पूरी तरह अलग।",
} as const satisfies Hindi<string>;
