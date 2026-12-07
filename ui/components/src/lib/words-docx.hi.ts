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
  // the filter by person: it hides the others' changes and their comments alike, as Word's Specific People does
  "Changes and comments by": "बदलाव और टिप्पणियाँ किसकी",
  // a write refused because the file changed: never "Try again"
  "This file changed after it was shown, so nothing was written. The page now shows it as it is.":
    "यह फ़ाइल दिखाए जाने के बाद बदल गई, इसलिए कुछ नहीं लिखा गया। पेज अब इसे वैसा ही दिखाता है जैसी यह अभी है।",
  // filtered to one person: what is left is theirs, and the others' are counted apart
  "Accepted. {n} left from {name}": "स्वीकार किया गया। {name} के {n} बाक़ी",
  "Rejected. {n} left from {name}": "अस्वीकार किया गया। {name} के {n} बाक़ी",
  "Accepted. No changes left from {name}. {n} from others.":
    "स्वीकार किया गया। {name} का कोई बदलाव बाक़ी नहीं। दूसरों के {n}।",
  "Rejected. No changes left from {name}. {n} from others.":
    "अस्वीकार किया गया। {name} का कोई बदलाव बाक़ी नहीं। दूसरों के {n}।",
  "No changes left from {name}. {n} from others.": "{name} का कोई बदलाव बाक़ी नहीं। दूसरों के {n}।",
  "Show everyone's changes": "सबके बदलाव दिखाएँ",
  // a write the host refused: trying again would be refused the same way
  "Clauseo couldn't add your reply.": "Clauseo आपका जवाब नहीं जोड़ सका।",
  "Clauseo couldn't resolve this comment.": "Clauseo यह टिप्पणी हल नहीं कर सका।",
  "Clauseo couldn't reopen this comment.": "Clauseo यह टिप्पणी फिर से नहीं खोल सका।",
  "Clauseo couldn't undo that.": "Clauseo इसे पूर्ववत नहीं कर सका।",
  // the expanded view's name, heard as the focus moves into it
  "{file}, expanded": "{file}, बड़ा किया गया",
  // a change whose host revision reaches one the view doesn't show: never decided here
  "This change is tied to changes not shown here. Open the file in Word to decide it.":
    "यह बदलाव उन बदलावों से जुड़ा है जो यहाँ नहीं दिखते। इसे तय करने के लिए फ़ाइल Word में खोलें।",
  // a reload that leaves the change in hand matching no change, or several
  "This file changed, so no change is in hand.": "यह फ़ाइल बदल गई, इसलिए कोई बदलाव चुना हुआ नहीं है।",
  // none left on screen while the file holds changes the view doesn't show
  "Accepted. No changes left here": "स्वीकार किया गया। यहाँ कोई बदलाव बाक़ी नहीं",
  "Rejected. No changes left here": "अस्वीकार किया गया। यहाँ कोई बदलाव बाक़ी नहीं",
  // one left, said as one
  "Accepted. 1 change left": "स्वीकार किया गया। 1 बदलाव बाक़ी",
  "Rejected. 1 change left": "अस्वीकार किया गया। 1 बदलाव बाक़ी",
  "Accept the one from {name}": "{name} का एक बदलाव स्वीकार करें",
  // nothing to step through: every change in a part the page doesn't draw
  "No changes here": "यहाँ कोई बदलाव नहीं",
  // refused because the file changed, while the page still shows the file it was refused on
  "This file changed after it was shown, so nothing was written.":
    "यह फ़ाइल दिखाए जाने के बाद बदल गई, इसलिए कुछ नहीं लिखा गया।",
  // filtered, none of the person's left and no one else's on the page
  "Accepted. No changes left from {name}": "स्वीकार किया गया। {name} का कोई बदलाव बाक़ी नहीं",
  "Rejected. No changes left from {name}": "अस्वीकार किया गया। {name} का कोई बदलाव बाक़ी नहीं",
  "No changes left from {name}": "{name} का कोई बदलाव बाक़ी नहीं",
  // the host found what the page showed not to be what the file holds (0.1.2): nothing written, the page drawn again
  "What this page showed isn't what the file holds now, so nothing was written.":
    "इस पेज ने जो दिखाया, वह अब फ़ाइल में नहीं है, इसलिए कुछ नहीं लिखा गया।",
  "What this page showed isn't what the file holds now, so nothing was written. The page now shows the file as it is.":
    "इस पेज ने जो दिखाया, वह अब फ़ाइल में नहीं है, इसलिए कुछ नहीं लिखा गया। पेज अब फ़ाइल को वैसा ही दिखाता है जैसी यह अभी है।",
  // filtered, none of the person's left here while the file holds changes the page doesn't draw
  "Accepted. No changes left here from {name}": "स्वीकार किया गया। यहाँ {name} का कोई बदलाव बाक़ी नहीं",
  "Rejected. No changes left here from {name}":
    "अस्वीकार किया गया। यहाँ {name} का कोई बदलाव बाक़ी नहीं",
  "No changes left here from {name}": "यहाँ {name} का कोई बदलाव बाक़ी नहीं",
  // a reply kept after its thread changed in the file: never sent, its words to copy or let go
  "Not sent. The comment this reply was for changed in the file.":
    "भेजा नहीं गया। जिस टिप्पणी के लिए यह जवाब था, वह फ़ाइल में बदल गई।",
  Discard: "हटाएँ",
} satisfies Hindi<string>;
