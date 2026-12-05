// The Hindi of words-update.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-update.ts imports this file's type alone.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // the notice's name for assistive technology, and Settings' section
  Updates: "अपडेट",
  // R23-01 to R23-11: the room's notice
  "Clauseo {version} is ready to install.": "Clauseo {version} इंस्टॉल के लिए तैयार है।",
  "It installs the next time Clauseo opens.": "यह अगली बार Clauseo खुलने पर इंस्टॉल होगा।",
  "Restart to update": "फिर से शुरू करके अपडेट करें",
  "After this answer": "इस उत्तर के बाद",
  "Restarting now stops the answer in progress.": "अभी फिर से शुरू करने पर चल रहा उत्तर रुक जाएगा।",
  "Clauseo will restart to update after this answer.":
    "इस उत्तर के बाद Clauseo अपडेट के लिए फिर से शुरू होगा।",
  Cancel: "रद्द करें",
  "Installing the update…": "अपडेट इंस्टॉल हो रहा है…",
  "Clauseo was updated from {from} to {current}.": "Clauseo को {from} से {current} में अपडेट किया गया।",
  "Got it": "ठीक है",
  // the notice after Clauseo closed unexpectedly (room/crash-notice.tsx), once per unclean exit
  "Last session": "पिछला सत्र",
  "Clauseo closed unexpectedly.": "Clauseo अचानक बंद हो गया।",
  "Your conversations are kept.": "आपकी बातचीत सुरक्षित है।",
  "{action} may not have finished.": "{action} शायद पूरा नहीं हुआ।",
  "{action} in {matter} may not have finished.": "{matter} में {action} शायद पूरा नहीं हुआ।",
  // a restore's own sentences: बहाली is feminine, so its verb agrees (the English reads the same)
  "{restore} may not have finished.": "{restore} शायद पूरी नहीं हुई।",
  "{restore} in {matter} may not have finished.": "{matter} में {restore} शायद पूरी नहीं हुई।",
  "Undo of 1 file": "1 फ़ाइल का अनडू",
  "Undo of {count} files": "{count} फ़ाइलों का अनडू",
  "Restore of 1 file": "1 फ़ाइल की बहाली",
  "Restore of {count} files": "{count} फ़ाइलों की बहाली",
  "A restore": "एक बहाली",
  "Accepting tracked changes": "ट्रैक किए गए बदलाव स्वीकार करना",
  "Rejecting tracked changes": "ट्रैक किए गए बदलाव अस्वीकार करना",
  "Writing to a comment": "टिप्पणी में लिखना",
  "Versions has the earlier copies.": "पिछली प्रतियाँ Versions में हैं।",
  // R23-12 onwards: Settings, Updates
  "Clauseo {version}": "Clauseo {version}",
  "Last checked {time}": "पिछली जाँच {time}",
  "When an update is ready": "अपडेट तैयार होने पर",
  "Install updates when Clauseo next opens": "Clauseo के अगली बार खुलने पर अपडेट इंस्टॉल करें",
  "Tell me first": "पहले मुझे बताएँ",
  "Check now": "अभी जाँचें",
  "Checking for updates…": "अपडेट की जाँच हो रही है…",
  "Downloading the update…": "अपडेट डाउनलोड हो रहा है…",
  "An update is ready. Restart to update from the main window.":
    "एक अपडेट तैयार है। मुख्य विंडो से फिर से शुरू करके अपडेट करें।",
  "Clauseo is up to date.": "Clauseo पूरी तरह अपडेट है।",
  "Clauseo couldn't check for updates. Try again.":
    "Clauseo अपडेट की जाँच नहीं कर सका। फिर से प्रयास करें।",
  // who manages updates, where Clauseo doesn't update itself
  "Your firm manages updates for Clauseo.": "आपकी फ़र्म Clauseo के अपडेट संभालती है।",
  "Clauseo is installed for everyone on this computer, so it doesn't update itself. To update, run the new installer from an administrator account.":
    "Clauseo इस कंप्यूटर पर सभी के लिए इंस्टॉल है, इसलिए वह ख़ुद को अपडेट नहीं करता। अपडेट करने के लिए, किसी व्यवस्थापक खाते से नया इंस्टॉलर चलाएँ।",
  "Clauseo can't update itself from where it's installed. To update, install the new version over this one.":
    "Clauseo जहाँ इंस्टॉल है, वहाँ से वह ख़ुद को अपडेट नहीं कर सकता। अपडेट करने के लिए, नया संस्करण इसी के ऊपर इंस्टॉल करें।",
  "Updates come through the package manager that installed Clauseo.":
    "अपडेट उसी पैकेज मैनेजर से आते हैं जिससे Clauseo इंस्टॉल हुआ था।",
  "This version of Clauseo doesn't update itself. To update, install the new version over this one. Your matters and settings stay.":
    "Clauseo का यह संस्करण अपने आप अपडेट नहीं होता। अपडेट करने के लिए, नया संस्करण इसी के ऊपर इंस्टॉल करें। आपके मामले और सेटिंग्स बने रहते हैं।",
} satisfies Hindi<string>;
