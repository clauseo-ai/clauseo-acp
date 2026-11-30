// The Hindi of words-room.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-room.ts imports this file's type alone.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // the "N more" fold at the wall's foot, once it's open: it folds the rest of the citations away again
  "Show fewer": "कम दिखाएँ",
  // the toolbar's name for assistive technology: search, Versions and Undo
  "Tools for this matter": "इस मामले के टूल",
  // the room's line, one line in every room, saying what the Safe workspace does and promising nothing.
  // Inside a matter it names this matter's folder; where no matter is open yet, each matter's.
  "Safe workspace. Clauseo works only in this matter's folder. It can't open your other files unless you allow it.":
    "सुरक्षित कार्यक्षेत्र। Clauseo सिर्फ़ इस मामले के फ़ोल्डर में काम करता है। आपकी अनुमति के बिना वह आपकी दूसरी फ़ाइलें नहीं खोल सकता।",
  // after D2d, when Claude works on its own inside the Safe workspace (safe-workspace-line.tsx)
  "Safe workspace. Clauseo changes files in this matter without asking. It can't open your other files unless you allow it.":
    "सुरक्षित कार्यक्षेत्र। Clauseo बिना पूछे इस मामले की फ़ाइलें बदलता है। आपकी अनुमति के बिना वह आपकी दूसरी फ़ाइलें नहीं खोल सकता।",
  // the one-time note on Windows while Smart App Control is still in evaluation (room/sac/). "Smart App Control"
  // stays in English, as Windows shows it.
  "If Windows ever blocks Clauseo, turn off Smart App Control.":
    "अगर Windows कभी Clauseo को रोके, तो Smart App Control बंद करें।",
  // the note's link: the install guide's Smart App Control section, through the link confirm
  "How to do this": "यह कैसे करें",
  // the wall's dimmed tiles (room/wall-away.ts), Hindi provisional (stage D, 2026-11-11). A file only online: the
  // line on its tile, by the service that syncs the folder where it has a name, then its tip: UC-915 (its Hindi
  // later, so English until then), and on OneDrive, how to keep it here. The OS's own menu names stay in English, as
  // the OS shows them. The Mac's how-to is its own key, so it can go alone.
  "Only in {service}": "केवल {service} में",
  "Only online": "केवल ऑनलाइन",
  "To keep it here, right-click it in File Explorer and choose Always keep on this device.":
    "इसे यहाँ रखने के लिए File Explorer में इस पर राइट-क्लिक करें और Always keep on this device चुनें।",
  "To keep it here, Control-click it in Finder and choose Always Keep on This Device.":
    "इसे यहाँ रखने के लिए Finder में इस पर Control-क्लिक करें और Always Keep on This Device चुनें।",
  // UC-915, the tip's first sentence (copy-approvals/UC-online-only-read.json): Hindi later, English until it comes
  "Not on this computer, so Clauseo saves no new versions of it for now. Reading it in a conversation downloads it.":
    null,
  // a folder Clauseo couldn't list: online only, or not allowed, which the host can't tell apart
  "Not opened": "नहीं खोला गया",
  "Clauseo couldn't look inside this folder. It may be only online, or Clauseo may not be allowed to open it.":
    "Clauseo इस फ़ोल्डर के अंदर नहीं देख सका। हो सकता है यह केवल ऑनलाइन हो, या Clauseo को इसे खोलने की अनुमति न हो।",
  // the right-hand pane with a helper opened in it, beside the papers (room-pane.tsx; 29 Nov; provisional)
  "Papers and the helper": "दस्तावेज़ और सहायक",
  "Helper: {task}": "सहायक: {task}",
  "Close the helper": "सहायक बंद करें",
  // an interactive view put beside the conversation (Open beside), a tab of the same pane (room-pane.tsx; 30 Nov;
  // provisional): its tab, its close, and the row of tabs' name with the view, with or without a helper
  "View: {title}": "व्यू: {title}",
  "Close the view": "व्यू बंद करें",
  "Papers and the view": "दस्तावेज़ और व्यू",
  "Papers, the helper and the view": "दस्तावेज़, सहायक और व्यू",
  // UC-1704: Home, the start screen's row on the rail's foot, and the title bar while it stands
  Home: "होम",
  // run 3: Home as a new conversation's page (home.tsx): its question, where the conversation goes (the scratch
  // matter's choice in the list), and the line to Suggested tools while the lawyer has no tool (provisional)
  "Start a conversation": "बातचीत शुरू करें",
  "Ask in": "कहाँ पूछें",
  "Scratch matter, for quick questions": "कच्चा काम, त्वरित प्रश्नों के लिए",
  "Add a suggested tool, and Clauseo can search case law and legislation for you.":
    "कोई सुझाया गया टूल जोड़ें, तो Clauseo आपके लिए केस लॉ और क़ानून खोज सकता है।",
  // run 3: Home's first tasks (home/tasks.ts), while the matter has no conversation yet: the heading, each card's
  // kind, and its words, which go into the composer (provisional)
  "Give it a first task": "इसे पहला काम दें",
  Draft: "प्रारूप",
  Analyse: "विश्लेषण",
  Review: "समीक्षा",
  Explain: "समझाएँ",
  Research: "शोध",
  "Prepare the consumer complaint against the insurer: a chronology, the case law on pre-existing disease, the claim amount from the bills, and an annexure index.":
    "बीमा कंपनी के ख़िलाफ़ उपभोक्ता शिकायत तैयार करें: घटनाक्रम, पहले से मौजूद बीमारी पर केस लॉ, बिलों से दावे की राशि, और अनुलग्नकों की सूची।",
  "Build a dated chronology from every paper, and flag each place two papers disagree.":
    "हर दस्तावेज़ से तारीख़वार घटनाक्रम बनाएँ, और हर वह जगह बताएँ जहाँ दो दस्तावेज़ों में अंतर है।",
  "Redline the junior's draft legal notice with tracked changes, and explain each change in a comment.":
    "जूनियर के क़ानूनी नोटिस के मसौदे में ट्रैक किए गए बदलाव करें, और हर बदलाव टिप्पणी में समझाएँ।",
  "Summarise these papers in a page, with the key dates and who is who.":
    "इन दस्तावेज़ों का एक पन्ने में सार दें, मुख्य तारीख़ों और कौन कौन है के साथ।",
  "List the open issues in this matter, and what each paper says about them.":
    "इस मामले के खुले मुद्दे बताएँ, और हर दस्तावेज़ उनके बारे में क्या कहता है।",
  "Explain the limitation period for a breach of contract claim, with the law behind it.":
    "अनुबंध के उल्लंघन के दावे की परिसीमा अवधि समझाएँ, उसके पीछे के क़ानून के साथ।",
  "Draft a short legal notice demanding payment of an unpaid invoice.":
    "बकाया बिल के भुगतान की माँग करते हुए एक छोटा क़ानूनी नोटिस लिखें।",
  "Find the leading cases on when a contract term is unfair.":
    "अनुबंध की कोई शर्त कब अनुचित होती है, इस पर प्रमुख फ़ैसले खोजें।",
} as const;

/** The room's own strings, for the tests' banned-words screen. */
export const roomHindi: Hindi<keyof typeof HI> = HI;
