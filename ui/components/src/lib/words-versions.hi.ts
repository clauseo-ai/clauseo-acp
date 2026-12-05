// The Hindi of words-versions.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-versions.ts imports this file's type alone.
// Design B's terminology sweep (safe-workspace-installer-setup): every line naming the protection
// says "Safe workspace", सुरक्षित कार्यक्षेत्र in Hindi; those lines, English and Hindi, are
// provisional for Rohan's batch review and a Hindi-speaking lawyer, listed in the PR (no
// copy-approvals entry registers them).
import { HI as TOOLBAR } from "./words-toolbar.hi.ts";

const OWN = {
  // the name of the thing, and its places
  "{n} versions": "{n} संस्करण",
  "1 version": "1 संस्करण",
  Now: "अभी",
  Today: "आज",
  "Version history is kept on this computer.": "संस्करणों का इतिहास इसी कंप्यूटर पर रखा जाता है।",
  // the timeline, with hundreds of versions
  "Show versions by": "किसके संस्करण दिखाएँ",
  All: "सभी",
  "By Clauseo": "Clauseo के",
  "By you": "आपके",
  "{n} more · {from} to {to}": "{n} और · {from} से {to} तक",
  "Earlier, {span}": "पहले के, {span}",
  "{from} to {to}": "{from} से {to}",
  "{file} is too large to keep versions": "{file} इतनी बड़ी है कि उसके संस्करण नहीं रखे जा सकते",
  // the plain line over the room as it stood, and its ways on
  "The matter as it stood at {time} on {date}": "मामला जैसा {date} को {time} बजे था",
  "The matter as it stood at {time} today": "मामला जैसा आज {time} बजे था",
  "Compare with now": "अभी से तुलना करें",
  "Restore this version": "यह संस्करण पुनर्स्थापित करें",
  "Undo this change": "यह बदलाव पूर्ववत करें",
  "Back to now": "अभी पर लौटें",
  // who made a version
  "Clauseo, in {conversation}": "Clauseo, '{conversation}' में",
  "You, outside Clauseo": "आप, Clauseo के बाहर",
  "Undo of the change at {time}": "{time} बजे का बदलाव पूर्ववत किया गया",
  // the approved sentence without its time, for an undo whose version isn't in the history at hand
  "Undo of a change": "बदलाव पूर्ववत किया गया",
  "Undo of the change at {time} on {date}": "{date} को {time} बजे का बदलाव पूर्ववत किया गया",
  "Imported {n} documents": "{n} दस्तावेज़ आयात किए गए",
  "Imported 1 document": "1 दस्तावेज़ आयात किया गया",
  // an import whose count the matter's header doesn't give
  "Imported the matter's documents": "मामले के दस्तावेज़ आयात किए गए",
  "Restored to {time} on {date}": "{date}, {time} बजे पर पुनर्स्थापित",
  "Restored to {time} today": "आज {time} बजे पर पुनर्स्थापित",
  "Undo of a restore": "पुनर्स्थापन पूर्ववत किया गया",
  "Undo of the restore at {time}": "{time} बजे का पुनर्स्थापन पूर्ववत किया गया",
  "Undo of the restore at {time} on {date}": "{date} को {time} बजे का पुनर्स्थापन पूर्ववत किया गया",
  "Restore of a version": "संस्करण पुनर्स्थापित किया गया",
  // tracked changes the lawyer accepted or rejected in a Word file, from its tile (provisional Hindi)
  "You accepted or rejected tracked changes in {file}":
    "आपने {file} में ट्रैक किए गए बदलाव स्वीकार या अस्वीकार किए",
  // a comment the lawyer replied to, resolved or reopened in a Word file, from its preview (provisional Hindi)
  "You replied to or resolved a comment in {file}":
    "आपने {file} में एक टिप्पणी का जवाब दिया या उसे सुलझाया",
  // and the same, where the version says which it was (provisional Hindi)
  "You replied to a comment in {file}": "आपने {file} में एक टिप्पणी का जवाब दिया",
  "You resolved a comment in {file}": "आपने {file} में एक टिप्पणी सुलझाई",
  "You reopened a comment in {file}": "आपने {file} में एक टिप्पणी फिर से खोली",
  // what a version did to the papers
  "Changed {papers}.": "बदले गए: {papers}।",
  "Added {papers}.": "जोड़े गए: {papers}।",
  "Made {papers}.": "बनाए गए: {papers}।",
  // the papers in a version, on the wall
  "Not in the matter yet": "तब तक मामले में नहीं था",
  "Changed in this version": "इस संस्करण में बदला गया",
  // a file too large to keep versions
  "{file} is {size}, too large to keep versions. Versions keep files up to {cap}. Clauseo can read it but not change it, and Restore and Undo leave it as it is.":
    "{file} {size} की है, संस्करण रखने के लिए बहुत बड़ी। संस्करण {cap} तक की फ़ाइलों के रखे जाते हैं। Clauseo इसे पढ़ सकता है पर बदल नहीं सकता, और पुनर्स्थापन व पूर्ववत इसे जैसी है वैसी ही छोड़ते हैं।",
  // compare
  "Documents that differ from now": "जो दस्तावेज़ अब अलग हैं",
  "A PDF shows only whether it changed. Open each to read it.":
    "PDF के बारे में केवल इतना दिखता है कि वह बदला या नहीं। पढ़ने के लिए हर एक को खोलें।",
  // the sentence in two, its second half only where the sheet has a way to open the file
  "A PDF shows only whether it changed.": "PDF के बारे में केवल इतना दिखता है कि वह बदला या नहीं।",
  "Open each to read it.": "पढ़ने के लिए हर एक को खोलें।",
  "As it is now": "जैसा अभी है",
  "Open as it was": "जैसा था वैसा खोलें",
  "Open now": "अभी वाला खोलें",
  "{title} did not exist yet.": "{title} तब तक बनी नहीं थी।",
  "No changes since then.": "तब से कोई बदलाव नहीं।",
  "Changed since {time} on {date}": "{date} को {time} बजे के बाद बदला गया",
  "Changed since {time} today": "आज {time} बजे के बाद बदला गया",
  // a file added or removed since the version, and the side of the sheet it has no paper on
  "Added since {time} on {date}": "{date} को {time} बजे के बाद जोड़ा गया",
  "Added since {time} today": "आज {time} बजे के बाद जोड़ा गया",
  "Removed since {time} on {date}": "{date} को {time} बजे के बाद हटाया गया",
  "Removed since {time} today": "आज {time} बजे के बाद हटाया गया",
  "This document wasn't in the matter then.": "यह दस्तावेज़ तब मामले में नहीं था।",
  "This document isn't in the matter now.": "यह दस्तावेज़ अब मामले में नहीं है।",
  "As it was at {time} on {date}": "जैसा {date} को {time} बजे था",
  "As it was at {time} today": "जैसा आज {time} बजे था",
  // a Word document's changes, marked up by the host's Word tool (UC-113 to UC-116); provisional, English and Hindi
  "Marking up the changes…": "बदलाव चिह्नित किए जा रहे हैं…",
  "Clauseo's Word tool is missing. Reinstall Clauseo to see the marked-up changes.":
    "Clauseo का Word टूल मौजूद नहीं है। चिह्नित बदलाव देखने के लिए Clauseo दोबारा इंस्टॉल करें।",
  "The changes in this document couldn't be marked up.": "इस दस्तावेज़ के बदलाव चिह्नित नहीं किए जा सके।",
  "This document is very long, so only part of it is shown.":
    "यह दस्तावेज़ बहुत लंबा है, इसलिए इसका केवल एक हिस्सा दिखाया गया है।",
  // what to know about a marked-up document shown in part, or with hidden text (the host's notices); provisional
  "Part of this document couldn't be marked up. The rest is below.":
    "इस दस्तावेज़ का एक हिस्सा चिह्नित नहीं किया जा सका। बाकी नीचे है।",
  "This document has text that Word hides. It's shown here like the rest.":
    "इस दस्तावेज़ में ऐसा पाठ है जिसे Word छिपाता है। यहाँ वह बाकी पाठ की तरह दिखाया गया है।",
  "Some numbers here may not match the ones Word shows.":
    "यहाँ कुछ संख्याएँ Word में दिखने वाली संख्याओं से अलग हो सकती हैं।",
  "Some of this may look different in Word.": "इसका कुछ हिस्सा Word में अलग दिख सकता है।",
  "Some changes aren't shown here, such as in a footnote or header Clauseo couldn't mark up. Open both versions in Word to see them.":
    "कुछ बदलाव यहाँ नहीं दिखाए गए हैं, जैसे किसी ऐसे फ़ुटनोट या हेडर में जिसके बदलाव Clauseo चिह्नित नहीं कर सका। इन्हें देखने के लिए दोनों संस्करण Word में खोलें।",
  "A header or footer couldn't be compared, so changes in it aren't shown. Open both versions in Word to see them.":
    "एक हेडर या फ़ुटर की तुलना नहीं की जा सकी, इसलिए उसके बदलाव यहाँ नहीं दिखाए गए हैं। इन्हें देखने के लिए दोनों संस्करण Word में खोलें।",
  // what changed that the marked-up document doesn't mark: a link's web address, a comment's or a text box's text,
  // some cells' formatting; provisional
  "The web address behind '{text}' changed.": "'{text}' के पीछे का वेब पता बदल गया है।",
  "A comment's text changed. Open both versions in Word to see it.":
    "एक टिप्पणी का पाठ बदल गया है। इसे देखने के लिए दोनों संस्करण Word में खोलें।",
  "Text in a text box changed. Open both versions in Word to see it.":
    "एक टेक्स्ट बॉक्स का पाठ बदल गया है। इसे देखने के लिए दोनों संस्करण Word में खोलें।",
  "Formatting changed in some tables, rows or cells.":
    "कुछ तालिकाओं, पंक्तियों या सेल में फ़ॉर्मैटिंग बदल गई है।",
  // which tables' formatting changed, and how (UC-452 to UC-464); {tables} lists them apart by semicolons, each with its
  // groups after a colon; provisional
  "Formatting changed in {tables}.": "फ़ॉर्मैटिंग बदल गई है: {tables}।",
  "Formatting changed in {tables}, and in {n} more.": "फ़ॉर्मैटिंग बदल गई है: {tables}। बाकी {n} में भी।",
  "table {n}": "तालिका {n}",
  "table {n} in the {part}": "{part} में तालिका {n}",
  "table {n} in the footnotes": "फ़ुटनोट में तालिका {n}",
  "table {n} in the endnotes": "एंडनोट में तालिका {n}",
  borders: "बॉर्डर",
  shading: "शेडिंग",
  widths: "चौड़ाई",
  alignment: "संरेखण",
  "merged cells": "मर्ज किए गए सेल",
  "row height": "पंक्ति की ऊँचाई",
  "other formatting": "अन्य फ़ॉर्मैटिंग",
  // the heading over each footnote, endnote, header or footer that changed, after the body (UC-949 to UC-956,
  // UC-450); provisional
  "Footnote {n}": "फ़ुटनोट {n}",
  "Endnote {n}": "एंडनोट {n}",
  Header: "हेडर",
  "Header (first page)": "हेडर (पहला पृष्ठ)",
  "Header (even pages)": "हेडर (सम पृष्ठ)",
  Footer: "फ़ुटर",
  "Footer (first page)": "फ़ुटर (पहला पृष्ठ)",
  "Footer (even pages)": "फ़ुटर (सम पृष्ठ)",
  // a part of a kind this version doesn't know, a newer host's (UC-968); provisional
  "Another part of the document": "दस्तावेज़ का कोई अन्य हिस्सा",
  "{part}, section {n}": "{part}, अनुभाग {n}",
  // over a blackline paragraph: the place couldn't be shown, or it holds text Word hides; provisional
  "This part couldn't be shown.": "यह हिस्सा दिखाया नहीं जा सका।",
  "Hidden in Word": "Word में छिपा हुआ",
  // in a marked-up paragraph, for a change that holds no text of its own; provisional
  "[picture]": "[चित्र]",
  "[chart]": "[चार्ट]",
  "[shape]": "[आकृति]",
  "[footnote]": "[फ़ुटनोट]",
  "[field]": "[फ़ील्ड]",
  "[object]": "[वस्तु]",
  // why the Word tool refused to mark a document up, each said over the sheet with no Try again; provisional
  "Clauseo couldn't compare these two versions because of a table inside a table. Open both in Word to compare them.":
    "तालिका के अंदर एक तालिका होने के कारण Clauseo इन दो संस्करणों की तुलना नहीं कर सका। तुलना के लिए दोनों को Word में खोलें।",
  "Clauseo couldn't compare these two versions. Open both in Word to compare them.":
    "Clauseo इन दो संस्करणों की तुलना नहीं कर सका। तुलना के लिए दोनों को Word में खोलें।",
  "Clauseo couldn't read one of these versions. It may be damaged, or it may not be a Word document.":
    "Clauseo इनमें से एक संस्करण नहीं पढ़ सका। हो सकता है वह खराब हो, या Word दस्तावेज़ न हो।",
  "This document is too large to mark up. Open both versions in Word to compare them.":
    "यह दस्तावेज़ चिह्नित करने के लिए बहुत बड़ा है। तुलना के लिए दोनों संस्करण Word में खोलें।",
  "This version of Clauseo can't mark up these changes. Update Clauseo to see them.":
    "Clauseo का यह संस्करण इन बदलावों को चिह्नित नहीं कर सकता। इन्हें देखने के लिए Clauseo अपडेट करें।",
  // over the sheet, and saving it as a new draft
  "{paper}, as it stood at {time} on {date}": "{paper}, जैसा {date} को {time} बजे था",
  "{paper}, as it stood at {time} today": "{paper}, जैसा आज {time} बजे था",
  "{paper}, as it stands now": "{paper}, जैसा अभी है",
  // restoring
  "Restore the matter to how it was at {time} on {date}?":
    "मामले को वैसा पुनर्स्थापित करें जैसा वह {date} को {time} बजे था?",
  "Restore the matter to how it was at {time} today?":
    "मामले को वैसा पुनर्स्थापित करें जैसा वह आज {time} बजे था?",
  "{n} documents will change: {papers}. You can undo this.":
    "{n} दस्तावेज़ बदलेंगे: {papers}। आप इसे पूर्ववत कर सकते हैं।",
  "1 document will change: {papers}. You can undo this.":
    "1 दस्तावेज़ बदलेगा: {papers}। आप इसे पूर्ववत कर सकते हैं।",
  "You can undo this.": "आप इसे पूर्ववत कर सकते हैं।",
  "Nothing will change. The matter already stands as it did then.":
    "कुछ नहीं बदलेगा। मामला पहले से वैसा ही है जैसा तब था।",
  "'{papers}', added since, stays.": "बाद में जोड़ा गया '{papers}' बना रहेगा।",
  "{papers}, added since, stay.": "बाद में जोड़े गए {papers} बने रहेंगे।",
  // undoing a restore: its title, by when the restore was made, and the files it added, which go
  "Undo the restore at {time}?": "{time} बजे का पुनर्स्थापन पूर्ववत करें?",
  "'{papers}', added by the restore, will be removed.":
    "पुनर्स्थापन से जोड़ा गया '{papers}' हटा दिया जाएगा।",
  "{papers}, added by the restore, will be removed.": "पुनर्स्थापन से जोड़े गए {papers} हटा दिए जाएँगे।",
  // restoring one document (Versions' Restore this document, beside the documents that differ from now)
  "Restore this document": "यह दस्तावेज़ पुनर्स्थापित करें",
  "Restore '{paper}' to how it was at {time} today?":
    "'{paper}' को वैसा पुनर्स्थापित करें जैसा वह आज {time} बजे था?",
  "Restore '{paper}' to how it was at {time} on {date}?":
    "'{paper}' को वैसा पुनर्स्थापित करें जैसा वह {date} को {time} बजे था?",
  "This replaces '{paper}' as it is now. The copy you have now stays in Versions, so you can undo this.":
    "इससे '{paper}' का अभी वाला रूप बदल जाएगा। आपकी अभी वाली प्रति संस्करणों में रहेगी, इसलिए आप इसे पूर्ववत कर सकते हैं।",
  "'{paper}' comes back as it was then. You can undo this.":
    "'{paper}' वैसा ही वापस आ जाएगा जैसा तब था। आप इसे पूर्ववत कर सकते हैं।",
  "'{paper}' comes back as it was then, next to '{current}', which stays as it is. You can undo this.":
    "'{paper}' वैसा ही वापस आ जाएगा जैसा तब था, और उसके साथ '{current}' भी जैसा है वैसा ही रहेगा। आप इसे पूर्ववत कर सकते हैं।",
  "Nothing will change.": "कुछ नहीं बदलेगा।",
  "Nothing will change. '{paper}' is already the same as it was then.":
    "कुछ नहीं बदलेगा। '{paper}' पहले से वैसा ही है जैसा तब था।",
  "Restored '{paper}'.": "'{paper}' पुनर्स्थापित किया गया।",
  "Undid the restore. '{paper}' is back as it was before.":
    "पुनर्स्थापन पूर्ववत किया गया। '{paper}' फिर से वैसा है जैसा वह पहले था।",
  "'{paper}' had changed since you opened this, so Clauseo restored it as it was then. Your newer version is kept in Versions.":
    "इसे खोलने के बाद '{paper}' बदल गया था, इसलिए Clauseo ने उसे वैसा पुनर्स्थापित किया जैसा वह तब था। आपका नया रूप संस्करणों में रखा गया है।",
  "Undid the restore. '{paper}' wasn't in this matter before it, so Clauseo moved it to the Trash.":
    "पुनर्स्थापन पूर्ववत किया गया। '{paper}' उससे पहले इस मामले में नहीं था, इसलिए Clauseo ने उसे Trash में डाल दिया।",
  "Undid the restore. '{paper}' wasn't in this matter before it, so Clauseo moved it to the Recycle Bin.":
    "पुनर्स्थापन पूर्ववत किया गया। '{paper}' उससे पहले इस मामले में नहीं था, इसलिए Clauseo ने उसे Recycle Bin में डाल दिया।",
  "Undid the restore. '{paper}' wasn't in this matter before it, so Clauseo removed it. A copy stays in Versions.":
    "पुनर्स्थापन पूर्ववत किया गया। '{paper}' उससे पहले इस मामले में नहीं था, इसलिए Clauseo ने उसे हटा दिया। उसकी एक प्रति संस्करणों में रहती है।",
  "Nothing was undone: Clauseo couldn't safely put '{paper}' back, so it left it as it is.":
    "कुछ पूर्ववत नहीं हुआ: Clauseo '{paper}' को सुरक्षित रूप से वापस नहीं ला सका, इसलिए उसे जैसा है वैसा ही छोड़ दिया।",
  "Nothing was restored: Clauseo couldn't safely bring back that version of '{paper}', so it left it as it is.":
    "कुछ पुनर्स्थापित नहीं हुआ: Clauseo '{paper}' का वह संस्करण सुरक्षित रूप से वापस नहीं ला सका, इसलिए उसे जैसा है वैसा ही छोड़ दिया।",
  "Clauseo can't restore this document: there's now a folder called '{name}' where it was. Nothing has changed. Rename or move that folder, then try again.":
    "Clauseo यह दस्तावेज़ पुनर्स्थापित नहीं कर सकता: जहाँ यह था, वहाँ अब '{name}' नाम का एक फ़ोल्डर है। कुछ नहीं बदला है। उस फ़ोल्डर का नाम बदलें या उसे कहीं और ले जाएँ, फिर दोबारा प्रयास करें।",
  "Clauseo can't restore this document: '{name}', the folder it was in, is now a file. Nothing has changed. Rename or move that file, then try again.":
    "Clauseo यह दस्तावेज़ पुनर्स्थापित नहीं कर सकता: '{name}', जिस फ़ोल्डर में यह था, अब एक फ़ाइल है। कुछ नहीं बदला है। उस फ़ाइल का नाम बदलें या उसे कहीं और ले जाएँ, फिर दोबारा प्रयास करें।",
  "Restored {paper} to how it was at {time} today.":
    "{paper} को वैसा पुनर्स्थापित किया गया जैसा वह आज {time} बजे था।",
  "Restored {paper} to how it was at {time} on {date}.":
    "{paper} को वैसा पुनर्स्थापित किया गया जैसा वह {date} को {time} बजे था।",
  "'{papers}' can't be restored and stays as it is.":
    "'{papers}' पुनर्स्थापित नहीं हो सकता और जैसा है वैसा ही रहेगा।",
  "{papers} can't be restored and stay as they are.":
    "{papers} पुनर्स्थापित नहीं हो सकते और जैसे हैं वैसे ही रहेंगे।",
  "Close '{file}' in Word to restore it.": "पुनर्स्थापित करने के लिए Word में '{file}' बंद करें।",
  "Close '{file}' in Word to undo the change.": "बदलाव पूर्ववत करने के लिए Word में '{file}' बंद करें।",
  // two or more Word documents, named in one line
  "Close {files} in Word to undo the change.": "बदलाव पूर्ववत करने के लिए Word में {files} बंद करें।",
  "Close {files} in Word to restore it.": "पुनर्स्थापित करने के लिए Word में {files} बंद करें।",
  // the second sentence under Word's lines: a Word that has crashed, with the file no longer open in it
  "If it isn't open in Word, close Word and try again.":
    "अगर यह Word में खुली नहीं है, तो Word बंद करें और फिर से प्रयास करें।",
  "If they aren't open in Word, close Word and try again.":
    "अगर ये Word में खुली नहीं हैं, तो Word बंद करें और फिर से प्रयास करें।",
  "Word holds the file while it is open. Nothing has changed yet.":
    "खुली रहने तक फ़ाइल Word के पास रहती है। अभी कुछ नहीं बदला है।",
  "Try again": "फिर से प्रयास करें",
  "Restore and Undo wait until the answer in {conversation} is done, expected by {time}.":
    "'{conversation}' का उत्तर पूरा होने तक पुनर्स्थापन और पूर्ववत प्रतीक्षा करेंगे। {time} बजे तक अपेक्षित।",
  // the same wait without an end time, naming no conversation: the room never estimates one, and several conversations
  // of a matter may answer at once (24 Nov). hi: later
  "Restore and Undo wait until the answers in this matter are done.": null,
  "Undo the restore": "पुनर्स्थापन पूर्ववत करें",
  "Restored to {time} on {date}. {n} documents changed.":
    "{date}, {time} बजे पर पुनर्स्थापित किया गया। {n} दस्तावेज़ बदले।",
  "Restored to {time} on {date}. 1 document changed.":
    "{date}, {time} बजे पर पुनर्स्थापित किया गया। 1 दस्तावेज़ बदला।",
  "Restored to {time} today. {n} documents changed.":
    "आज {time} बजे पर पुनर्स्थापित किया गया। {n} दस्तावेज़ बदले।",
  "Restored to {time} today. 1 document changed.":
    "आज {time} बजे पर पुनर्स्थापित किया गया। 1 दस्तावेज़ बदला।",
  "Undid the restore. The matter stands as it did at {time}.":
    "पुनर्स्थापन पूर्ववत किया गया। मामला वैसा है जैसा {time} बजे था।",
  // a whole-matter undo that kept documents changed after the restore (UC-983, UC-984), Hindi later
  "Undid the restore. {paper} changed after it, so it stays as it is.": null,
  "Undid the restore. {papers} changed after it, so they stay as they are.": null,
  // undoing one change
  "Undo the change Clauseo made at {time}?": "{time} बजे Clauseo का किया बदलाव पूर्ववत करें?",
  "Undo the change you made outside Clauseo at {time}?":
    "Clauseo के बाहर {time} बजे आपका किया बदलाव पूर्ववत करें?",
  "{n} documents go back to how they were just before it: {papers}. The undo is kept as a version of its own.":
    "{n} दस्तावेज़ वैसे हो जाएँगे जैसे उससे ठीक पहले थे: {papers}। पूर्ववत करना भी एक अलग संस्करण के रूप में रखा जाता है।",
  "1 document goes back to how it was just before it: {papers}. The undo is kept as a version of its own.":
    "1 दस्तावेज़ वैसा हो जाएगा जैसा उससे ठीक पहले था: {papers}। पूर्ववत करना भी एक अलग संस्करण के रूप में रखा जाता है।",
  "Nothing goes back. Every document it changed is kept as it is now.":
    "कुछ नहीं लौटेगा। इसके बदले हर दस्तावेज़ को जैसा अभी है वैसा रखा जाएगा।",
  "{n} documents changed again after it.": "इसके बाद {n} दस्तावेज़ फिर बदले गए।",
  "1 document changed again after it.": "इसके बाद 1 दस्तावेज़ फिर बदला गया।",
  "Changed by you, outside Clauseo, at {time}": "आपने Clauseo के बाहर {time} बजे बदला",
  "Changed by Clauseo at {time}": "Clauseo ने {time} बजे बदला",
  "For {title}": "{title} के लिए",
  // a document the watcher saw change during the answer with no edit of Clauseo's to match: kept unless the lawyer says
  "Changed during the answer, though Clauseo didn't say it was changing it.":
    "जवाब के दौरान बदला गया, हालाँकि Clauseo ने इसे बदलने की बात नहीं कही।",
  "1 document may hold your own edits.": "1 दस्तावेज़ में आपके अपने बदलाव हो सकते हैं।",
  "{n} documents may hold your own edits.": "{n} दस्तावेज़ों में आपके अपने बदलाव हो सकते हैं।",
  "Choose for each document.": "हर दस्तावेज़ के लिए चुनें।",
  // FileChange.also_changed_by (parallel answers, 24 Nov): a paper another conversation's answer also changed, on its
  // row in the undo dialog (kept by default); the changed-paper card's line is the thread's (words-thread.hi.ts). hi:
  // later
  "Another conversation also changed this document; undoing takes its change away too.": null,
  "Undid the change at {time}. {papers} went back, and the undo is a version of its own.":
    "{time} बजे का बदलाव पूर्ववत किया गया। {papers} पहले जैसे हो गए, और यह पूर्ववत करना एक अलग संस्करण है।",
  // after an undo, a file it kept because Clauseo had no earlier copy (Hindi provisional,
  // 2026-11-11); the cloud-service line says "may" (U8-37, 2026-11-17), its Hindi later
  "Clauseo can't undo the change to {file}. It was only in {service} before, so there's no earlier copy here. {service} may still have an earlier version.":
    null,
  "Clauseo can't undo the change to {file}. It was only online before, so there's no earlier copy here. Your cloud service's version history may have the earlier one.":
    "Clauseo {file} में हुआ बदलाव पूर्ववत नहीं कर सकता। यह पहले केवल ऑनलाइन था, इसलिए इसकी कोई पुरानी प्रति यहाँ नहीं है। पुरानी प्रति शायद आपकी क्लाउड सेवा के पुराने संस्करणों में हो।",
  "Clauseo can't undo the change to {file}. It didn't keep a copy of it before, so there's no earlier copy to bring back.":
    "Clauseo {file} में हुआ बदलाव पूर्ववत नहीं कर सकता। इसकी कोई प्रति पहले नहीं रखी गई थी, इसलिए वापस लाने के लिए कोई पुरानी प्रति नहीं है।",
  // a version that couldn't be saved
  "Clauseo changed {paper} at {time}, and the change couldn't be kept as a version. {paper} stands as Clauseo left it.":
    "Clauseo ने {time} बजे {paper} बदला, पर यह बदलाव संस्करण के रूप में नहीं रखा जा सका। {paper} वैसा ही है जैसा Clauseo ने छोड़ा।",
  "Clauseo changed {paper} at {time} on {day}, and the change couldn't be kept as a version. {paper} stands as Clauseo left it.":
    "Clauseo ने {day} को {time} बजे {paper} बदला, पर यह बदलाव संस्करण के रूप में नहीं रखा जा सका। {paper} वैसा ही है जैसा Clauseo ने छोड़ा।",
  "Not kept as a version.": "संस्करण के रूप में नहीं रखा गया।",
  // where the history lives
  "Where versions are kept": "संस्करण कहाँ रखे जाते हैं",
  "On this computer, in Clauseo's own folder. Never in OneDrive, Dropbox or any folder that syncs, so syncing never touches them.":
    "इसी कंप्यूटर पर, Clauseo के अपने फ़ोल्डर में। कभी OneDrive, Dropbox या किसी सिंक होने वाले फ़ोल्डर में नहीं, इसलिए सिंक उन्हें कभी नहीं छूता।",
  "The matter's own folder can sync as it always has. Its versions stay here.":
    "मामले का अपना फ़ोल्डर पहले की तरह सिंक हो सकता है। उसके संस्करण यहीं रहते हैं।",
  "On another computer, this matter's versions start afresh.":
    "किसी दूसरे कंप्यूटर पर इस मामले के संस्करण नए सिरे से शुरू होते हैं।",
  "This matter's versions take {size}. They are kept for good.":
    "इस मामले के संस्करण {size} जगह लेते हैं। वे हमेशा के लिए रखे जाते हैं।",
  "Keep 90 days instead": "इसके बजाय 90 दिन रखें",
  // History, with the actor first
  "{time} on {date}": "{date}, {time}",
  "{time} today": "आज {time}",
} as const;

const EDGE = {
  // asking at the edge of the matter, in the thread
  "Clauseo wants to read a folder outside this matter: {place}.":
    "Clauseo इस मामले के बाहर का एक फ़ोल्डर पढ़ना चाहता है: {place}।",
  "Clauseo wants to open a website this matter hasn't used before: {place}.":
    "Clauseo एक ऐसी वेबसाइट खोलना चाहता है जो इस मामले में पहले इस्तेमाल नहीं हुई: {place}।",
  "Clauseo asks to work outside the Safe workspace in this matter, to read the scanned annexures with a program on this computer.":
    "Clauseo इस मामले में सुरक्षित कार्यक्षेत्र के बाहर काम करने की अनुमति माँगता है, ताकि इस कंप्यूटर के एक प्रोग्राम से स्कैन किए गए अनुलग्नक पढ़ सके।",
  "Clauseo works only in this matter's folder. It can't open your other files unless you allow it.":
    "Clauseo सिर्फ़ इस मामले के फ़ोल्डर में काम करता है। आपकी अनुमति के बिना वह आपकी दूसरी फ़ाइलें नहीं खोल सकता।",
  "Outside the Safe workspace, Clauseo can read any file you can open.":
    "सुरक्षित कार्यक्षेत्र के बाहर Clauseo हर वह फ़ाइल पढ़ सकता है जिसे आप खोल सकते हैं।",
  Allow: "अनुमति दें",
  "Don't allow": "अनुमति न दें",
  "Keep the Safe workspace": "सुरक्षित कार्यक्षेत्र बनाए रखें",
  "Switch off": "बंद करें",
  // answered, in the past tense
  "Allowed for this matter. Clauseo can read {place}.":
    "इस मामले के लिए अनुमति दी गई। Clauseo {place} पढ़ सकता है।",
  "Allowed this time. Clauseo can read {place} for this answer.":
    "इस बार अनुमति दी गई। Clauseo इस उत्तर के लिए {place} पढ़ सकता है।",
  "Not allowed for this matter. Clauseo keeps to this matter's folder.":
    "इस मामले के लिए अनुमति नहीं दी गई। Clauseo इस मामले के फ़ोल्डर तक ही रहता है।",
  "Not allowed. Clauseo kept to this matter's folder.":
    "अनुमति नहीं दी गई। Clauseo इस मामले के फ़ोल्डर तक ही रहा।",
  "Allowed for this matter. Clauseo can open {place}.":
    "इस मामले के लिए अनुमति दी गई। Clauseo {place} खोल सकता है।",
  "Allowed this time. Clauseo can open {place} for this answer.":
    "इस बार अनुमति दी गई। Clauseo इस उत्तर के लिए {place} खोल सकता है।",
  "Not allowed for this matter. Clauseo won't open {place}.":
    "इस मामले के लिए अनुमति नहीं दी गई। Clauseo {place} नहीं खोलेगा।",
  "Not allowed. Clauseo didn't open {place}.": "अनुमति नहीं दी गई। Clauseo ने {place} नहीं खोली।",
  "Safe workspace switched off for this matter at {time}.":
    "{time} बजे इस मामले के लिए सुरक्षित कार्यक्षेत्र बंद किया गया।",
  "Safe workspace kept. Clauseo left the scanned annexures unread.":
    "सुरक्षित कार्यक्षेत्र बना रहा। Clauseo ने स्कैन किए गए अनुलग्नक नहीं पढ़े।",
  // the computer's own dialogs
  // the working line while the edge waits, and while Claude starts again
  // after refusals
  "Clauseo stopped to ask you. Its last 3 tries went beyond this matter and were refused.":
    "Clauseo आपसे पूछने के लिए रुका है। उसकी पिछली 3 कोशिशें इस मामले से बाहर गईं और रोकी गईं।",
  "Clauseo stopped to ask you. 20 tries in this answer went beyond this matter and were refused.":
    "Clauseo आपसे पूछने के लिए रुका है। इस उत्तर में 20 कोशिशें इस मामले से बाहर गईं और रोकी गईं।",
  "Nothing beyond the matter was read or changed.": "मामले के बाहर कुछ भी पढ़ा या बदला नहीं गया।",
  "What was refused": "क्या रोका गया",
  "{n} earlier": "{n} पहले के",
  "Go on inside the matter": "मामले के भीतर ही आगे बढ़ें",
  "Stop the answer": "उत्तर रोकें",
  "You told Clauseo to go on inside the matter.": "आपने Clauseo से मामले के भीतर ही आगे बढ़ने को कहा।",
  "You stopped the answer at {time}. The answer so far is kept.":
    "आपने {time} बजे उत्तर रोका। अब तक का उत्तर रखा गया है।",
  // what this matter allows
  "What this matter allows": "यह मामला किसकी अनुमति देता है",
  Always: "हमेशा",
  "Allowed for this matter": "इस मामले के लिए अनुमति",
  "Refused for this matter": "इस मामले के लिए मना",
  "This matter's folder": "इस मामले का फ़ोल्डर",
  "Read and change": "पढ़ना और बदलना",
  "Your Claude plan": "आपका Claude प्लान",
  "Your questions, and the parts of the documents they need":
    "आपके प्रश्न, और दस्तावेज़ों के वे अंश जो उनके लिए ज़रूरी हैं",
  "Searches for judgments, without your documents": "निर्णयों की खोज, आपके दस्तावेज़ों के बिना",
  Remove: "हटाएँ",
  "Removed. Clauseo asks again before using it.":
    "हटा दिया गया। इस्तेमाल करने से पहले Clauseo फिर पूछेगा।",
  Undo: "पूर्ववत करें",
  "Safe workspace": "सुरक्षित कार्यक्षेत्र",
  "On. Clauseo works only in this matter's folder. It can't open your other files unless you allow it.":
    "चालू। Clauseo सिर्फ़ इस मामले के फ़ोल्डर में काम करता है। आपकी अनुमति के बिना वह आपकी दूसरी फ़ाइलें नहीं खोल सकता।",
  "Off since {time} today. Clauseo can read any file you can open on this computer.":
    "आज {time} बजे से बंद। Clauseo इस कंप्यूटर की हर वह फ़ाइल पढ़ सकता है जिसे आप खोल सकते हैं।",
  "Couldn't be set up on this computer. Clauseo can read any file you can open on it.":
    "इस कंप्यूटर पर सेट अप नहीं हो सका। Clauseo इसकी हर वह फ़ाइल पढ़ सकता है जिसे आप खोल सकते हैं।",
  "Clauseo can read any file you can open on this computer.":
    "Clauseo इस कंप्यूटर की हर वह फ़ाइल पढ़ सकता है जिसे आप खोल सकते हैं।",
  "The Safe workspace couldn't be set up on this computer, so Clauseo can read any file you can open on it.":
    "इस कंप्यूटर पर सुरक्षित कार्यक्षेत्र तैयार नहीं हो सका, इसलिए Clauseo इसकी हर वह फ़ाइल पढ़ सकता है जिसे आप खोल सकते हैं।",
  "Switch off the Safe workspace": "सुरक्षित कार्यक्षेत्र बंद करें",
  "Switch the Safe workspace on": "सुरक्षित कार्यक्षेत्र चालू करें",
  "Safe workspace. Clauseo works only in this matter's folder. It can't open your other files unless you allow it.":
    "सुरक्षित कार्यक्षेत्र। Clauseo सिर्फ़ इस मामले के फ़ोल्डर में काम करता है। आपकी अनुमति के बिना वह आपकी दूसरी फ़ाइलें नहीं खोल सकता।",
  // not protected
  "This matter is not protected": "यह मामला संरक्षित नहीं है",
  "The Safe workspace is off for {matter}. Claude changes files in this matter without asking. ChatGPT can read any file you can open, and asks before changing files outside this matter's folder.":
    "{matter} के लिए सुरक्षित कार्यक्षेत्र बंद है। Claude इस मामले की फ़ाइलें बिना पूछे बदलता है। ChatGPT हर वह फ़ाइल पढ़ सकता है जिसे आप खोल सकते हैं, और इस मामले के फ़ोल्डर के बाहर की फ़ाइलें बदलने से पहले पूछता है।",
  "Windows didn't allow the Safe workspace on this computer.":
    "Windows ने इस कंप्यूटर पर सुरक्षित कार्यक्षेत्र की अनुमति नहीं दी।",
  "macOS didn't allow the Safe workspace on this computer.":
    "macOS ने इस कंप्यूटर पर सुरक्षित कार्यक्षेत्र की अनुमति नहीं दी।",
  "Linux didn't allow the Safe workspace on this computer.":
    "Linux ने इस कंप्यूटर पर सुरक्षित कार्यक्षेत्र की अनुमति नहीं दी।",
  "Every change inside the matter's folder is still kept, and Versions can undo it.":
    "मामले के फ़ोल्डर के भीतर हर बदलाव अब भी रखा जाता है, और संस्करण उसे पूर्ववत कर सकते हैं।",
  Understood: "ठीक है",
  // the computer's own dialogs, as edgeDialogWords builds them
  "Switch off the Safe workspace for {matter}?": "{matter} के लिए सुरक्षित कार्यक्षेत्र बंद करें?",
  "If you switch it off, Clauseo can read any file you can open while it works on this matter.":
    "बंद करने पर Clauseo इस मामले पर काम करते समय हर वह फ़ाइल पढ़ सकता है जिसे आप खोल सकते हैं।",
  "If you keep it, Clauseo stays inside this matter's folder, and the scanned annexures stay unread.":
    "बनाए रखने पर Clauseo इस मामले के फ़ोल्डर के भीतर रहता है, और स्कैन किए गए अनुलग्नक बिना पढ़े रहते हैं।",
  "You can switch it back on from the line under the question box.":
    "आप इसे प्रश्न बॉक्स के नीचे वाली पंक्ति से फिर चालू कर सकते हैं।",
  "If you allow it, Clauseo can read every file in {name} for this matter, and what it reads goes to Claude as your documents do.":
    "अनुमति देने पर Clauseo इस मामले के लिए {name} की हर फ़ाइल पढ़ सकता है, और जो वह पढ़ता है वह आपके दस्तावेज़ों की तरह Claude को जाता है।",
  "If you don't, Clauseo keeps to this matter's folder and answers without {name}.":
    "अनुमति न देने पर Clauseo इस मामले के फ़ोल्डर तक ही रहता है और {name} के बिना उत्तर देता है।",
  "If you allow it, Clauseo can read pages on {place} and send it searches for this matter.":
    "अनुमति देने पर Clauseo इस मामले के लिए {place} के पृष्ठ पढ़ सकता है और उसे खोज भेज सकता है।",
  "If you don't, Clauseo answers from your documents and Indian Kanoon, without this website.":
    "अनुमति न देने पर Clauseo इस वेबसाइट के बिना, आपके दस्तावेज़ों और Indian Kanoon से उत्तर देता है।",
  "Allow Clauseo to read the folder '{name}'?": "Clauseo को फ़ोल्डर '{name}' पढ़ने की अनुमति दें?",
  "Allow Clauseo to open {place}?": "Clauseo को {place} खोलने की अनुमति दें?",
  "Remember for this matter": "इस मामले के लिए याद रखें",
} as const;

/** Every string of Versions, English to Hindi: the matter as it stood, and the edge of the matter. The toolbar's
 * few (words-toolbar.ts) are spread in, so vt still reads them. */
export const HI = { ...TOOLBAR, ...OWN, ...EDGE } as const;

/** Every string, English to Hindi, for the tests' banned-words screen. */
export const VERSION_WORDS: Readonly<Record<string, string | null>> = HI;
