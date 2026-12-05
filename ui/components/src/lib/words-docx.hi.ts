// The Hindi of words-docx.ts, keyed by its English. Loaded only for a Hindi display (words-hi.ts gathers every words
// file's Hindi into one lazy chunk). Provisional (5 Dec): the formal आप, the danda, English names in Latin script.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // the bar: the three views, and what stands beside them
  "How the document reads": "दस्तावेज़ किस रूप में दिखे",
  Final: "अंतिम",
  Original: "मूल",
  Find: "खोजें",
  Expand: "बड़ा करें",
  Conversation: "बातचीत",
  Everyone: "सभी",
  "Changes by": "बदलाव किसके",
  "Zoom out": "ज़ूम आउट करें",
  "Zoom in": "ज़ूम इन करें",
  "Fit the width": "चौड़ाई में फ़िट करें",
  // Find within the document
  "Find in this document": "इस दस्तावेज़ में खोजें",
  "{n} of {total}": "{total} में से {n}",
  "Not found": "नहीं मिला",
  "Previous match": "पिछला मिलान",
  "Next match": "अगला मिलान",
  "Close Find": "खोज बंद करें",
  // the review bar at the page's foot
  "Change {n} of {total}": "{total} में से बदलाव {n}",
  "Previous change": "पिछला बदलाव",
  "Next change": "अगला बदलाव",
  "Accepted. {n} changes left": "स्वीकार किया गया। {n} बदलाव बाक़ी",
  "Rejected. {n} changes left": "अस्वीकार किया गया। {n} बदलाव बाक़ी",
  "Accepted. No changes left": "स्वीकार किया गया। कोई बदलाव बाक़ी नहीं",
  "Rejected. No changes left": "अस्वीकार किया गया। कोई बदलाव बाक़ी नहीं",
  Undo: "पूर्ववत करें",
  "Word has this file open": "यह फ़ाइल Word में खुली है",
  // the margin: comments, and the change in hand
  Comments: "टिप्पणियाँ",
  Resolved: "हल हो गई",
  "Unknown author": "अज्ञात लेखक",
  // selected words
  "Ask about this": "इसके बारे में पूछें",
  Copy: "कॉपी करें",
  // opening, and a file that can't be drawn
  "Opening {file}": "{file} खुल रही है",
  "Clauseo couldn't open this file.": "Clauseo यह फ़ाइल नहीं खोल सका।",
  "This file isn't a Word document Clauseo can read.":
    "यह फ़ाइल ऐसा Word दस्तावेज़ नहीं है जिसे Clauseo पढ़ सके।",
  "This document is protected with a password. Open it in Word to read it.":
    "यह दस्तावेज़ पासवर्ड से सुरक्षित है। इसे पढ़ने के लिए Word में खोलें।",
  "This document is too large to show here. Open it in Word to read it.":
    "यह दस्तावेज़ यहाँ दिखाने के लिए बहुत बड़ा है। इसे पढ़ने के लिए Word में खोलें।",
  "This document is damaged, so Clauseo can't show it. Word may still open it.":
    "यह दस्तावेज़ ख़राब है, इसलिए Clauseo इसे नहीं दिखा सकता। Word शायद फिर भी इसे खोल सके।",
  "Try again": "फिर से प्रयास करें",
  // what the page writes in place of what it can't draw
  Picture: "चित्र",
  Chart: "चार्ट",
  "SmartArt diagram": "SmartArt आरेख",
  // a file the preview draws that Word calls damaged
  "Word will offer to repair this file when it opens it.":
    "इसे खोलते समय Word इस फ़ाइल की मरम्मत करने की पेशकश करेगा।",
  // a numbered mark over quoted words
  "Mark {n}": "चिह्न {n}",
  // a comment thread's controls, where the host can write them
  Reply: "जवाब दें",
  Resolve: "हल करें",
  Reopen: "फिर से खोलें",
  "Reply to {name}": "{name} को जवाब दें",
  "Clauseo couldn't add your reply. Try again.": "Clauseo आपका जवाब नहीं जोड़ सका। फिर से प्रयास करें।",
  "Clauseo couldn't resolve this comment. Try again.":
    "Clauseo यह टिप्पणी हल नहीं कर सका। फिर से प्रयास करें।",
  "Clauseo couldn't reopen this comment. Try again.":
    "Clauseo यह टिप्पणी फिर से नहीं खोल सका। फिर से प्रयास करें।",
  // Accept all while the changes are filtered to one person: that person's only
  "Accept all {n} from {name}": "{name} के सभी {n} स्वीकार करें",
  "Clauseo couldn't undo that. Try again.": "Clauseo इसे पूर्ववत नहीं कर सका। फिर से प्रयास करें।",
  // changes in parts the view doesn't draw (a first-page header, a comment's words): never stepped through here
  "Changes not shown here: {n}": "यहाँ न दिखाए गए बदलाव: {n}",
} satisfies Hindi<string>;
