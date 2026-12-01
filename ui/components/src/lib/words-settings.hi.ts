// The Hindi of words-settings.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-settings.ts imports this file's type alone.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // the window and its sections
  Sections: "अनुभाग",
  Language: "भाषा",
  Appearance: "दिखावट",
  About: "परिचय",
  "Plan and usage": "प्लान और उपयोग",
  Privacy: "निजता",
  // run 3: the section the web tools, interactive views and the unsafe sites let through moved to from Privacy, and
  // the line under its head (provisional)
  "Web and views": "वेब और व्यू",
  "What Clauseo can use beyond your documents.":
    "आपके दस्तावेज़ों के अलावा Clauseo क्या इस्तेमाल कर सकता है।",
  // what each section says beside its name, at a glance
  "{theme}, text size {n}": "{theme}, अक्षरों का आकार {n}",
  "Version {version}": "संस्करण {version}",
  "Released {date}": "{date} को जारी",
  // About's licence, its source and the open-source notices (2 Dec 2026; the Hindi is provisional)
  "Clauseo is open source, under the GNU General Public License, version 3 or later.":
    "Clauseo ओपन सोर्स है, GNU जनरल पब्लिक लाइसेंस, संस्करण 3 या उसके बाद के किसी संस्करण के तहत।",
  "Source code": "सोर्स कोड",
  "Open-source notices": "ओपन-सोर्स सूचनाएँ",
  // the note before 24 Nov, kept for its approved copy entries (U12-38, U12-39) until the sweep retires it
  "{n}% of the 5-hour limit left": "5 घंटे की सीमा का {n}% बाकी",
  "Pay as you go": "उपयोग के अनुसार भुगतान",
  // each plan named (24 Nov, Hindi to come): {name} is Claude or ChatGPT, the share left of its 5-hour limit
  "{name}: {n}% left": null,
  "{name}: pay as you go": null,
  // a row the firm's policy locks (the old Hindi said "your organisation")
  "Managed by firm": "फ़र्म द्वारा प्रबंधित",
  // each section's one line
  "The language of every word on screen. Documents, quotes and case names stay as filed.":
    "स्क्रीन के हर शब्द की भाषा। दस्तावेज़, उद्धरण और मामलों के नाम वैसे ही रहते हैं जैसे दर्ज हैं।",
  "How Clauseo looks on this computer.": "इस कंप्यूटर पर Clauseo कैसा दिखे।",
  "What each plan has left, and when it resets.": "हर प्लान में कितना बाकी है, और वह कब रीसेट होता है।",
  // plan and usage: the plan's own words are the limits' (words-limits.ts)
  "Updated at {time}": "{time} बजे अपडेट किया गया",
  "No limits to show. Each question is billed to the key's account.":
    "दिखाने को कोई सीमा नहीं। हर प्रश्न का शुल्क उसी key के खाते पर लगता है।",
  "Checking what's left…": "कितना बाकी है, इसकी जाँच हो रही है…",
  "Set up Claude or ChatGPT to see what each plan has left.":
    "हर प्लान में कितना बाकी है, यह देखने के लिए Claude या ChatGPT सेट अप करें।",
  // language and appearance
  "Changes at once, and everything stays where it was.": "तुरंत बदलती है, और सब कुछ वहीं रहता है जहाँ था।",
  Day: "दिन",
  Night: "रात",
  // appearance's preview: the room in small, as the choices make it
  "How it looks": "यह कैसा दिखता है",
  "A strong case, because the complaint names Mr. Sharma only as a director.":
    "मामला मज़बूत है, क्योंकि शिकायत में श्री शर्मा को केवल निदेशक के रूप में नामित किया गया है।",
  // privacy: what leaves this computer, and the tools' switches
  "What leaves this computer": "इस कंप्यूटर से क्या बाहर जाता है",
  // the calm truth first, as the group's note
  "Your files stay on this computer. To answer you, only what it needs is sent, and only to the places below and to any tools you add in Skills and connectors.":
    "आपकी फ़ाइलें इसी कंप्यूटर पर रहती हैं। आपको उत्तर देने के लिए केवल उतना ही भेजा जाता है जितना ज़रूरी है, और केवल नीचे दी गई जगहों पर और उन टूल्स पर जो आप Skills and connectors में जोड़ते हैं।",
  // a plan's row: who, then exactly what goes there
  "{name}, on your own plan": "{name}, आपके अपने प्लान पर",
  "Your question, and the parts of your documents {name} reads to answer it, which can be a whole document. Your {name} plan's terms cover them, as when you use {name} yourself.":
    "आपका प्रश्न, और आपके दस्तावेज़ों के वे अंश जो {name} उत्तर देने के लिए पढ़ता है, जो पूरा दस्तावेज़ भी हो सकता है। इन पर आपके {name} प्लान की शर्तें लागू होती हैं, वैसे ही जैसे आप ख़ुद {name} इस्तेमाल करते समय लागू होती हैं।",
  // the web's row, while web search or the browser is on; {names} is the plans' names (Claude, ChatGPT)
  "Web search and websites": "वेब खोज और वेबसाइटें",
  "Search words, and a visit to each page read for you. Clauseo tells {names} never to put client names or confidential details in a search.":
    "खोज के शब्द जाते हैं, और आपके लिए पढ़ा गया हर पेज खोला जाता है। Clauseo {names} से कहता है कि किसी खोज में मुवक्किलों के नाम या गोपनीय बातें कभी न डालें।",
  // after the web's line, only while the browser is on
  "With the browser on, also what is typed into a website for you.":
    "ब्राउज़र चालू होने पर, वह भी जो आपके लिए किसी वेबसाइट में टाइप किया जाता है।",
  // the case-law row, while Clauseo's connector is added and not signed out; {names} as the web's row
  "The words of each case-law search go to Clauseo's server, which looks them up in Indian Kanoon. Clauseo doesn't attach your documents, and tells {names} to keep client names and confidential facts out of these searches.":
    "हर केस-लॉ खोज के शब्द Clauseo के सर्वर पर जाते हैं, जो उन्हें Indian Kanoon में खोजता है। Clauseo आपके दस्तावेज़ साथ नहीं जोड़ता, और {names} से कहता है कि इन खोजों में मुवक्किलों के नाम और गोपनीय तथ्य न डालें।",
  // behind an info icon: the button's name, then what it holds
  "More about Brave Search": "Brave Search के बारे में और",
  "Claude's web searches go through Brave Search, a service Anthropic uses to run web searches.":
    "Claude की वेब खोजें Brave Search से होकर जाती हैं, एक सेवा जिसे Anthropic वेब खोज चलाने के लिए इस्तेमाल करता है।",
  // under the rows: what Clauseo fetches by itself, at start and from time to time (D-064)
  "At start and from time to time, Clauseo asks your plan how much of it is left. No documents or questions go with it.":
    "शुरू होने पर और समय-समय पर Clauseo आपके प्लान से पूछता है कि उसमें कितना बाकी है। इसके साथ कोई दस्तावेज़ या प्रश्न नहीं जाते।",
  // the tools' switches; the group's note, the browser's reason and the lock's are the room's (words-tools.ts,
  // words-tools-line.ts)
  "On the web": "वेब पर",
  "Web search": "वेब खोज",
  "Search the web and read pages.": "वेब पर खोजें और पेज पढ़ें।",
  // UC-1705 to UC-1708 (run 2): the Browser row's helper while Clauseo's own browser downloads, is checked, or failed
  "Getting the browser: {n}%. It'll be ready for your next conversation.":
    "ब्राउज़र आ रहा है: {n}%। यह आपकी अगली बातचीत के लिए तैयार होगा।",
  "Checking Clauseo's own browser.": "Clauseo के अपने ब्राउज़र की जाँच हो रही है।",
  "Not enough space on this computer for Clauseo's own browser. Clauseo tries again when it next starts.":
    "इस कंप्यूटर पर Clauseo के अपने ब्राउज़र के लिए जगह नहीं है। अगली बार शुरू होने पर Clauseo फिर कोशिश करेगा।",
  "Clauseo's own browser didn't download. Clauseo tries again when it next starts.":
    "Clauseo का अपना ब्राउज़र डाउनलोड नहीं हुआ। अगली बार शुरू होने पर Clauseo फिर कोशिश करेगा।",
  // UC-1709 to UC-1718 (run 2): why the browser isn't ready, under the Browser row's switch, the one place it shows;
  // the reasons' English as the room's tool line said it before run 2 (UET-45, UET-47, UET-50, UC-550, UC-552, UC-553)
  "Clauseo's own browser isn't ready. Clauseo tries again when it next starts.":
    "Clauseo का अपना ब्राउज़र तैयार नहीं है। अगली बार शुरू होने पर Clauseo फिर कोशिश करेगा।",
  "Install Google Chrome or Microsoft Edge, then start a new conversation.":
    "Google Chrome या Microsoft Edge इंस्टॉल करें, फिर एक नई बातचीत शुरू करें।",
  "A Chrome or Edge policy on this computer doesn't let apps control the browser, so Clauseo can't use one for you.":
    "इस कंप्यूटर पर Chrome या Edge की एक नीति ऐप्स को ब्राउज़र नियंत्रित नहीं करने देती, इसलिए Clauseo आपके लिए ब्राउज़र का उपयोग नहीं कर सकता।",
  "Your firm's settings don't let apps control Microsoft Edge or Google Chrome. Ask your firm's IT to allow this for Clauseo, then start a new conversation.":
    "आपकी फ़र्म की सेटिंग्स ऐप्स को Microsoft Edge या Google Chrome नियंत्रित नहीं करने देतीं। अपनी फ़र्म की IT टीम से Clauseo के लिए इसकी अनुमति देने को कहें, फिर एक नई बातचीत शुरू करें।",
  "Your firm's settings don't let apps control Microsoft Edge. Ask your firm's IT to allow this for Clauseo, then start a new conversation.":
    "आपकी फ़र्म की सेटिंग्स ऐप्स को Microsoft Edge नियंत्रित नहीं करने देतीं। अपनी फ़र्म की IT टीम से Clauseo के लिए इसकी अनुमति देने को कहें, फिर एक नई बातचीत शुरू करें।",
  "Your firm's settings don't let apps control Google Chrome. Ask your firm's IT to allow this for Clauseo, then start a new conversation.":
    "आपकी फ़र्म की सेटिंग्स ऐप्स को Google Chrome नियंत्रित नहीं करने देतीं। अपनी फ़र्म की IT टीम से Clauseo के लिए इसकी अनुमति देने को कहें, फिर एक नई बातचीत शुरू करें।",
  "Clauseo can't use a copy of Google Chrome installed just for you. Install Microsoft Edge, or ask your firm's IT to install Google Chrome for everyone on this computer. Then start a new conversation.":
    "Clauseo सिर्फ़ आपके लिए इंस्टॉल की गई Google Chrome की कॉपी का उपयोग नहीं कर सकता। Microsoft Edge इंस्टॉल करें, या अपनी फ़र्म की IT टीम से इस कंप्यूटर पर सभी के लिए Google Chrome इंस्टॉल करने को कहें। फिर एक नई बातचीत शुरू करें।",
  "Clauseo couldn't check this computer's browser settings, so it won't use a browser for now. It checks again the next time it needs one.":
    "Clauseo इस कंप्यूटर की ब्राउज़र सेटिंग्स की जाँच नहीं कर सका, इसलिए वह अभी ब्राउज़र का उपयोग नहीं करेगा। अगली बार ब्राउज़र की ज़रूरत होने पर वह फिर से जाँच करेगा।",
  "Try again": "फिर से प्रयास करें",
  "The browser comes with your next conversation.": "ब्राउज़र आपकी अगली बातचीत के साथ आएगा।",
  Browser: "ब्राउज़र",
  "Clauseo uses it to open web pages. Runs on this computer.":
    "Clauseo इससे वेब पेज खोलता है। यह इसी कंप्यूटर पर चलता है।",
  // the anonymous counts' switch: after the first run's line, the crash reports with it (0060)
  "If Clauseo crashes, a short crash report goes with them, never anything from your documents.":
    "अगर Clauseo क्रैश हो जाए, तो इनके साथ एक छोटी क्रैश रिपोर्ट जाती है, जिसमें आपके दस्तावेज़ों से कभी कुछ नहीं होता।",
  // Plans (UD2): each plan's block, its confirms, and the other ways in; English only for now
  Plans: "प्लान",
  "The plans Clauseo works with. Each signs in through its own page in your browser.":
    "वे प्लान जिनके साथ Clauseo काम करता है। हर प्लान आपके ब्राउज़र में अपने पेज से साइन इन करता है।",
  "Sign out": "साइन आउट करें",
  "Sign out of {name}?": "{name} से साइन आउट करें?",
  "Your matters and conversations stay on this computer. Questions wait until you sign in again.":
    "आपके मामले और बातचीत इसी कंप्यूटर पर रहते हैं। दोबारा साइन इन करने तक प्रश्न प्रतीक्षा करेंगे।",
  "Signed out of {name}.": "{name} से साइन आउट हो गया।",
  "Stop using it here": "यहाँ इस्तेमाल बंद करें",
  "Stop using {app}'s sign-in here?": "यहाँ {app} का साइन इन इस्तेमाल करना बंद करें?",
  "This doesn't sign you out of {app}. Clauseo stops using its sign-in, and you can sign in here instead.":
    "इससे आप {app} से साइन आउट नहीं होते। Clauseo उसका साइन इन इस्तेमाल करना बंद करता है, और आप यहाँ अलग से साइन इन कर सकते हैं।",
  "Look for my {app} sign-in": "मेरा {app} साइन इन खोजें",
  "Uses your ChatGPT plan.": "आपके ChatGPT प्लान का उपयोग करता है।",
  "Add ChatGPT": "ChatGPT जोड़ें",
  // the same card for Claude, when Claude isn't added yet (the plans side by side)
  "Uses your Claude plan.": "आपके Claude प्लान का उपयोग करता है।",
  // Plans' card line for a saved key the keychain didn't give (UC-910, UC-911). Provisional; hi: later
  "Uses your Anthropic API key.": null,
  "Uses your OpenAI API key.": null,
  // a plan whose API key the provider refused (after a question failed), in place of its signed-in line (UC-150)
  "{name} didn't accept the API key.": "{name} ने API key स्वीकार नहीं की।",
  "Add Claude": "Claude जोड़ें",
  "Needs a download of about {mb} MB. Signing in happens in your browser.":
    "लगभग {mb} MB का डाउनलोड ज़रूरी है। साइन इन आपके ब्राउज़र में होता है।",
  "Signing in happens in your browser.": "साइन इन आपके ब्राउज़र में होता है।",
  // the key's help under each plan's card names that plan only
  "Change key": "key बदलें",
  "Remove key": "key हटाएँ",
  "Remove the API key?": "API key हटाएँ?",
  "Questions wait until you sign in or add a key again.":
    "दोबारा साइन इन करने या key जोड़ने तक प्रश्न प्रतीक्षा करेंगे।",
  "Sign in again": "दोबारा साइन इन करें",
  // what a search for the CLI's login found, once the host says (stage D's FoundLogin none_found and reuse_off)
  "No {app} sign-in on this computer.": "इस कंप्यूटर पर {app} का कोई साइन इन नहीं।",
  "Clauseo isn't using {app}'s sign-in here.": "Clauseo यहाँ {app} का साइन इन इस्तेमाल नहीं कर रहा।",
  // UC: the Safe workspace (settings.html#workspace); the design's own words keep its Hindi
  "Safe workspace": "सुरक्षित कार्यक्षेत्र",
  "On for every matter": "हर मामले के लिए चालू",
  "Not protected": "संरक्षित नहीं",
  "Set up again": "फिर से सेट करें",
  "Set up on {date}, with Windows' permission.": "{date} को Windows की अनुमति से सेट किया गया।",
  "Clauseo can't show this computer's Safe workspace here yet.":
    "Clauseo अभी यहाँ इस कंप्यूटर का सुरक्षित कार्यक्षेत्र नहीं दिखा सकता।",
  "macOS keeps Clauseo inside each matter's folder.":
    "macOS, Clauseo को हर मामले के फ़ोल्डर के भीतर रखता है।",
  "Windows keeps Clauseo inside each matter's folder.":
    "Windows, Clauseo को हर मामले के फ़ोल्डर के भीतर रखता है।",
  "Set up with Windows' permission.": "Windows की अनुमति से सेट अप किया गया।",
  "The Safe workspace isn't set up on this computer yet.":
    "इस कंप्यूटर पर सुरक्षित कार्यक्षेत्र अभी तैयार नहीं है।",
  "Windows didn't allow the set-up.": "Windows ने सेटअप की अनुमति नहीं दी।",
  "The Safe workspace couldn't be set up on this computer.":
    "इस कंप्यूटर पर सुरक्षित कार्यक्षेत्र तैयार नहीं हो सका।",
  "This computer can't run the Safe workspace.": "यह कंप्यूटर सुरक्षित कार्यक्षेत्र नहीं चला सकता।",
  "The Safe workspace isn't available on Linux yet.": "सुरक्षित कार्यक्षेत्र अभी Linux पर उपलब्ध नहीं है।",
  "The Safe workspace isn't available on Windows on ARM yet.":
    "सुरक्षित कार्यक्षेत्र अभी ARM वाले Windows पर उपलब्ध नहीं है।",
  "This version of Clauseo doesn't have the Safe workspace yet. It comes in an update.":
    "Clauseo के इस संस्करण में अभी सुरक्षित कार्यक्षेत्र नहीं है। यह एक अपडेट में आएगा।",
  "Your firm requires the Safe workspace, so Clauseo doesn't answer on this computer until it's set up.":
    "आपकी फ़र्म सुरक्षित कार्यक्षेत्र ज़रूरी मानती है, इसलिए जब तक यह तैयार नहीं होता, Clauseo इस कंप्यूटर पर उत्तर नहीं देता।",
  "Your firm doesn't allow Clauseo to work without asking on this computer.":
    "आपकी फ़र्म इस कंप्यूटर पर Clauseo को बिना पूछे काम करने की अनुमति नहीं देती।",
  // the Permissions group at the head of Privacy (issue 5, #1303; UC-1260, the app track's, provisional, hi: later):
  // the first-start step's rows for a lawyer who already has matters
  Permissions: null,
} as const;

/** Every string, English and Hindi, for the tests that hold the voice. */
export const settingsWords: Hindi<keyof typeof HI> = HI;
