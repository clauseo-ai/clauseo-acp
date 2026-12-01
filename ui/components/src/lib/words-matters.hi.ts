// The Hindi of words-matters.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-matters.ts imports this file's type alone.
import type { Hindi } from "./words-core.ts";

export const HI = {
  /* ---------- the rail: finding a matter, a folder that moved ---------- */
  "Find a matter": "मामला खोजें",
  // RO-20: Find's placeholder and name once it searches inside (U16a)
  Find: "खोजें",
  Recent: "हाल के",
  "Matching matters": "मेल खाते मामले",
  "No matter matches '{q}'.": "कोई मामला '{q}' से मेल नहीं खाता।",
  // where the host gives no client (today's), find searches names only; with clients, names and clients
  "Find a matter by its name": "नाम से मामला खोजें",
  "Find a matter by its name or client": "नाम या मुवक्किल से मामला खोजें",
  "Search covers names.": "खोज में नाम शामिल हैं।",
  "Search covers names and clients.": "खोज में नाम और मुवक्किल शामिल हैं।",
  // Quick questions' line under its title in the toolbar (the scratch matter's; was "Quick questions, kept like any
  // matter" while its title was Scratch matter)
  "Kept like any matter": "किसी भी मामले की तरह सहेजे गए",
  "Client, {client}": "मुवक्किल, {client}",
  "Folder moved": "फ़ोल्डर कहीं और ले जाया गया",
  "A matter waits for you": "एक मामला आपकी प्रतीक्षा में है",
  /* ---------- a new matter: a folder the host refused, a create that failed ---------- */
  // matter.folder_refused, which doesn't say why; also the line for a folder inside or holding a matter the list
  // doesn't have (one being made or forgotten), and for matter.folder_is_matter, with no Open
  "Clauseo can't make a matter of this folder. Choose another folder.":
    "Clauseo इस फ़ोल्डर से मामला नहीं बना सकता। दूसरा फ़ोल्डर चुनें।",
  // folder PR 2: each refusal says its reason (matter-form-check.ts)
  "This is the top of a drive. Choose a folder on it.":
    "यह किसी ड्राइव का सबसे ऊपरी स्तर है। उस पर कोई फ़ोल्डर चुनें।",
  "This is your home folder. Choose a folder inside it.":
    "यह आपका होम फ़ोल्डर है। उसके भीतर कोई फ़ोल्डर चुनें।",
  "This is a system folder. Choose another folder.": "यह एक सिस्टम फ़ोल्डर है। दूसरा फ़ोल्डर चुनें।",
  "This folder is part of Clauseo's own data. Choose another folder.":
    "यह फ़ोल्डर Clauseo के अपने डेटा का हिस्सा है। दूसरा फ़ोल्डर चुनें।",
  "This folder is too deeply nested for Windows. Choose a shorter path.":
    "यह फ़ोल्डर Windows के लिए दूसरे फ़ोल्डरों के बहुत भीतर है। छोटा पथ चुनें।",
  "Clauseo can't read {path}.": "Clauseo {path} नहीं पढ़ पा रहा।",
  "Clauseo can't read that folder.": "Clauseo वह फ़ोल्डर नहीं पढ़ पा रहा।",
  "It may be locked, or on a drive that's no longer connected.":
    "हो सकता है वह लॉक हो, या ऐसी ड्राइव पर हो जो अब जुड़ी नहीं है।",
  "Clauseo couldn't create the matter. Try again, or choose another folder.":
    "Clauseo मामला नहीं बना सका। फिर से प्रयास करें, या दूसरा फ़ोल्डर चुनें।",
  // matter.folder_inside_matter, matter.folder_holds_matter: the matter on the list whose folder it is nested with,
  // and Open {name} beside the line
  "This folder is inside the folder of {name}.": "यह फ़ोल्डर {name} के फ़ोल्डर के भीतर है।",
  "This folder holds the folder of {name}.": "इस फ़ोल्डर में {name} का फ़ोल्डर है।",
  "Open {name}": "{name} खोलें",
  // matter.folder_in_matters_root: the folder Clauseo keeps matters in, a choose-another refusal
  "{path} is the folder Clauseo keeps matters in.": "{path} वह फ़ोल्डर है जिसमें Clauseo मामले रखता है।",
  "That folder is where Clauseo keeps matters.": "उस फ़ोल्डर में Clauseo मामले रखता है।",
  "Choose the folder for one matter.": "एक मामले का फ़ोल्डर चुनें।",
  /* ---------- the folder picker's line, while a pick is slow (New matter, the first screen, Locate) ---------- */
  "Opening the folder picker…": "फ़ोल्डर चुनने की विंडो खुल रही है…",
  // the first screen, while the folder picked is made a matter (matters.create)
  "Opening the folder…": "फ़ोल्डर खुल रहा है…",
  /* ---------- Clauseo's own folder chooser, where Windows' folder window would stall (folder-chooser.tsx) ---------- */
  "Choose the matter's folder": "मामले का फ़ोल्डर चुनें",
  "Windows' folder window is slow to open on this computer, so Clauseo shows its own.":
    "इस कंप्यूटर पर Windows की फ़ोल्डर विंडो देर से खुलती है, इसलिए Clauseo अपनी विंडो दिखाता है।",
  // the start points beside the drives (C:, D:): the home folder, the Desktop, the folder of the last pick
  Home: "होम",
  Desktop: "डेस्कटॉप",
  "Last place": "पिछली जगह",
  Up: "ऊपर",
  "Or type a folder's location": "या फ़ोल्डर का स्थान टाइप करें",
  Go: "जाएँ",
  "Choose this folder": "यह फ़ोल्डर चुनें",
  Cancel: "रद्द करें",
  "This folder didn't answer in time.": "इस फ़ोल्डर ने समय पर जवाब नहीं दिया।",
  "Try again": "फिर से प्रयास करें",
  "This folder can't be found.": "यह फ़ोल्डर नहीं मिला।",
  "Clauseo can't use this folder.": "Clauseo इस फ़ोल्डर का इस्तेमाल नहीं कर सकता।",
  // beside a folder Clauseo refuses (a system folder, the home folder's own): listed, but it doesn't open
  "Can't be a matter": "मामला नहीं बन सकता",
  "Some folders aren't shown.": "कुछ फ़ोल्डर नहीं दिखाए गए हैं।",
  // where the places to start or the folders stand while the desktop still reads them (provisional Hindi)
  "Looking…": "देखा जा रहा है…",
  // while the desktop's own window asks to use the folder chosen
  "Waiting for you to confirm…": "आपकी पुष्टि की प्रतीक्षा है…",
  /* ---------- a matter whose folder has moved ---------- */
  "This matter's folder has moved.": "इस मामले का फ़ोल्डर कहीं और ले जाया गया है।",
  "It was at {path}. Find it where it is now, and the matter opens as you left it.":
    "यह {path} पर था। यह अब जहाँ है वहाँ इसे ढूँढें, और मामला वैसे ही खुलेगा जैसा आपने छोड़ा था।",
  "Its conversations and versions are kept on this computer, so nothing is lost while the folder is away.":
    "इसकी बातचीत और संस्करण इसी कंप्यूटर पर रखे हैं, इसलिए फ़ोल्डर के न मिलने तक भी कुछ नहीं खोता।",
  "Locate the folder to ask about this matter": "इस मामले के बारे में पूछने के लिए फ़ोल्डर ढूँढें",
  /* ---------- the scratch matter's line ---------- */
  "A matter for quick questions, with no documents of its own.":
    "त्वरित प्रश्नों के लिए एक मामला, जिसके अपने कोई दस्तावेज़ नहीं हैं।",
  "Every question asked here is kept, with its versions, like any matter's.":
    "यहाँ पूछा गया हर प्रश्न, अपने संस्करणों के साथ, किसी भी मामले की तरह रखा जाता है।",
  /* ---------- conversations inside a matter ---------- */
  "New conversation": "नई बातचीत",
  // UC-1180: a draft's row until its first message gives it a title (the button keeps New conversation)
  "Not started yet": null,
  "Conversations in {name}": "{name} की बातचीत",
  "Actions for {title}": "{title} के विकल्प",
  // UC-1700, UC-1701: Rename in a conversation's actions, and its field's name
  Rename: "नाम बदलें",
  "Conversation name": "बातचीत का नाम",
  // UC-1703: Home's recent conversations (Home itself, on the rail's foot, says the folder chooser's Home)
  "Recent conversations": "हाल की बातचीत",
  "Continue with {agent}": "{agent} के साथ जारी रखें",
  "A new conversation, with a summary of this one and a link back.":
    "एक नई बातचीत, इस बातचीत के सारांश और इस पर लौटने की कड़ी के साथ।",
  "Waiting for '{title}'": "'{title}' की प्रतीक्षा में",
  // a new conversation before its first message, at the reading column's top
  "A new conversation. It reads this matter's {n} documents.":
    "एक नई बातचीत। यह इस मामले के {n} दस्तावेज़ पढ़ती है।",
  // the same with one paper, which the design's line has no form for (U6's draft, QU.8)
  "A new conversation. It reads this matter's one document.":
    "एक नई बातचीत। यह इस मामले का एक दस्तावेज़ पढ़ती है।",
  // after it, the papers it can't read because they are only online (the wall's dimmed tiles), by the service that
  // syncs the folder where it has a name; never with no paper to read. The two forms with a download sentence
  // (UC-913, UC-914) have no Hindi yet: English until it comes (copy-approvals/UC-online-only-read.json)
  "1 more is only in {service}. Reading it downloads it to this computer.": null,
  "{n} more are only in {service}. Reading them downloads them to this computer.": null,
  "{n} more are only online.": "{n} और दस्तावेज़ केवल ऑनलाइन हैं।",
  "1 more is only online.": "1 और दस्तावेज़ केवल ऑनलाइन है।",
  // in its place with no paper to read, when the matter's papers are all only online (folders not opened aren't
  // counted). Hindi provisional (stage D, 2026-11-11)
  "A new conversation. This matter's {n} documents are only in {service}.":
    "एक नई बातचीत। इस मामले के {n} दस्तावेज़ केवल {service} में हैं।",
  "A new conversation. This matter's one document is only in {service}.":
    "एक नई बातचीत। इस मामले का एक दस्तावेज़ केवल {service} में है।",
  "A new conversation. This matter's {n} documents are only online.":
    "एक नई बातचीत। इस मामले के {n} दस्तावेज़ केवल ऑनलाइन हैं।",
  "A new conversation. This matter's one document is only online.":
    "एक नई बातचीत। इस मामले का एक दस्तावेज़ केवल ऑनलाइन है।",
  // with no paper and no file only online, only folders Clauseo couldn't open: one key each, the same Hindi
  "A new conversation. Clauseo couldn't open this matter's folders.":
    "एक नई बातचीत। Clauseo इस मामले के फ़ोल्डर नहीं खोल सका।",
  "A new conversation. Clauseo couldn't open this matter's folder.":
    "एक नई बातचीत। Clauseo इस मामले के फ़ोल्डर नहीं खोल सका।",
  // H13: Retry from here on one of the lawyer's questions, the line a retried conversation opens with, and its way
  // back to the first
  "Retry from here": "यहाँ से फिर पूछें",
  "Retry from here starts a new conversation from this question. Nothing is deleted.":
    "यहाँ से फिर पूछने पर इसी प्रश्न से एक नई बातचीत शुरू होती है। कुछ भी हटाया नहीं जाता।",
  "Retried from your question at {time}. The first answer stays in '{title}'.":
    "{time} बजे के आपके प्रश्न से फिर पूछा गया। पहला उत्तर '{title}' में बना रहता है।",
  "Open it": "खोलें",
  // R24: a change note's press beside a spreadsheet it changed (.xlsx, .xls), as Open in Word is beside a Word document.
  // hi: later
  "Open in Excel": null,
  /* ---------- messages while Clauseo works: the queue ---------- */
  Queue: "कतार में रखें",
  "Queued messages": "कतार के संदेश",
  "{n} queued, sent in order.": "{n} कतार में, क्रम से भेजे जाएँगे।",
  "1 queued, sent once this answer is done.": "1 कतार में, यह उत्तर पूरा होते ही जाएगा।",
  "The queue holds {n}.": "कतार में {n} संदेश रह सकते हैं।",
  "{n} more": "{n} और",
  "Show fewer": "कम दिखाएँ",
  Edit: "बदलें",
  Remove: "हटाएँ",
  "Send now": "अभी भेजें",
  Save: "सहेजें",
  "Edit queued message {n}": "कतार का संदेश {n} बदलें",
  "The queue is held. You stopped the answer at {time}, so nothing more is sent until you send.":
    "कतार रुकी है। आपने {time} बजे उत्तर रोका, इसलिए जब तक आप न भेजें, आगे कुछ नहीं भेजा जाएगा।",
  "The queue is held. You didn't allow a request at {time}, so nothing more is sent until you send.":
    "कतार रुकी है। आपने {time} बजे एक अनुरोध की अनुमति नहीं दी, इसलिए आपके भेजने तक और कुछ नहीं भेजा जाएगा।",
  "The queue is held. The answer failed at {time}, so nothing more is sent until you send.":
    "कतार रुकी है। {time} बजे उत्तर पूरा नहीं हो सका, इसलिए जब तक आप न भेजें, आगे कुछ नहीं भेजा जाएगा।",
  "Send next": "अगला भेजें",
  // a queued message's Edit, Remove or Send now refused with thread.turn_not_queued: it had gone as it was pressed
  "That message had already gone.": "वह संदेश पहले ही जा चुका था।",
  // held with no stop to name (a restart, a limit, an answer that ended well): the count alone, nothing sent until
  // the lawyer sends
  "{n} queued.": "{n} कतार में।",
  "1 queued.": "1 कतार में।",
  // UD2-57: under the count while the host holds the queue for an update install (#537's queue_held_reason)
  "Clauseo is installing an update. Your queued questions go once it's done.":
    "Clauseo एक अपडेट इंस्टॉल कर रहा है। इसके पूरा होते ही कतार में रखे आपके प्रश्न भेजे जाएँगे।",
  // UD2-58: the resume cue, after an idle stop, while the agent restarts slowly (R20b; the plan's name fills {plan})
  "Getting {plan} ready.": "{plan} तैयार हो रहा है।",
  // under each queued message while the queue isn't held, and in a steer still waiting on the agent's word (the plan's
  // name fills {name}: Claude, ChatGPT). Hindi provisional
  "Sends when {name} finishes": "{name} के पूरा करने पर जाएगा",
  // UC-1377: the working line while the agent waits to retry its service (the header's retrying; the plan's name
  // fills {name}: Claude, ChatGPT). No countdown, no number. Hindi provisional
  "{name} isn't getting through to its service. It's trying again.":
    "{name} अपनी सेवा तक नहीं पहुँच पा रहा है। वह फिर से कोशिश कर रहा है।",
  /* ---------- steering the running answer: the words a host gives SteerHint, SteerMark and SteerNote ---------- */
  // the composer's hint: an agent that takes words mid-answer, and any other (the plan's name fills {name}). Hindi
  // provisional
  "Enter adds your words to this answer. Send now stops the answer and sends them.":
    "Enter से आपके शब्द इसी उत्तर में जुड़ जाते हैं। अभी भेजें उत्तर रोककर उन्हें भेजता है।",
  "Enter sends your words when {name} finishes. Send now stops the answer and sends them.":
    "Enter से आपके शब्द {name} के पूरा करने पर जाते हैं। अभी भेजें उत्तर रोककर उन्हें भेजता है।",
  "You, {time}, while Clauseo answered": "आप, {time}, जब Clauseo उत्तर दे रहा था",
  // where a steered message went: it waited for the answer to end (requeued; Hindi provisional), or the answer was
  // stopped for the words (sent now)
  "Your words waited for the answer to end, so they went next.":
    "आपके शब्द उत्तर पूरा होने तक रुके रहे, इसलिए वे अगले भेजे गए।",
  // a steer never sent (the answer stopped or ended first): under its words; its words go back into the composer.
  // Hindi provisional
  "Not sent, because you stopped the answer.": "नहीं भेजा गया, क्योंकि आपने उत्तर रोक दिया।",
  "Stopped at {time} to send your words first. The answer so far is kept.":
    "आपके शब्द पहले भेजने के लिए {time} बजे रोका गया। अब तक का उत्तर रखा गया है।",
  "Your words at {time} came in while Clauseo searched Indian Kanoon for {what}. That search carried on in the background, finished at {done}, and this answer uses it.":
    "आपके {time} बजे के शब्द तब पहुँचे जब Clauseo Indian Kanoon पर {what} खोज रहा था। वह खोज पृष्ठभूमि में चलती रही, {done} बजे पूरी हुई, और यह उत्तर उसका इस्तेमाल करता है।",
  "Show what it found": "क्या मिला, देखें",
  // tool calls a steer moved to the background (any agent, any tool): the note under the answer once they finished
  // before it ended, naming none (its list "Show what it found" names each), and the mark on each call's row
  "Your words at {time} came in before some work had finished. It went on in the background and finished at {done}. The answer uses what it found.":
    "आपके {time} बजे के शब्द कुछ काम पूरा होने से पहले पहुँचे। वह काम पृष्ठभूमि में चलता रहा और {done} बजे पूरा हुआ। उत्तर में उससे मिली बातों का इस्तेमाल हुआ है।",
  "In the background": "पृष्ठभूमि में",
  /* ---------- another conversation is changing the matter ---------- */
  "Waiting for '{title}' to finish, by {time}": "'{title}' के पूरा होने की प्रतीक्षा, {time} बजे तक",
  "Waiting for '{title}' to finish.": "'{title}' के पूरा होने की प्रतीक्षा है।",
  "One conversation changes a matter's documents at a time. Your message is ready to go.":
    "किसी मामले के दस्तावेज़ एक समय में एक ही बातचीत बदलती है। आपका संदेश भेजने के लिए तैयार है।",
  "Stop the other": "दूसरी रोकें",
  // the open matter's line where Windows' Controlled folder access protects its folder (issue 5; the app track's
  // words, provisional, hi: later): UC-1167, UC-1168, UC-1164
  "Windows' Controlled folder access blocks saving in this folder": null,
  "Move this matter's folder out of {folder} in File Explorer, then choose it here.": null,
  "Choose the moved folder": null,
  // set_default_location's outcome, under "Choose a matters folder outside Documents" (UC-1169)
  "New matters now go in {folder}. Matters you already have stay where they are.": null,
  "Your firm sets where new matters go, so it can't be changed here.": null,
  "Clauseo couldn't use that folder. Choose it again.": null,
  "Clauseo couldn't save the change. Try again.": null,
  /* ---------- an undo, restore or move holds the matter (parallel answers, 24 Nov) ---------- */
  // a conversation whose message waits for the hold: the rail's row and the composer's working line. hi: later
  "Waiting to answer.": null,
  // the composer's working line once a message stopped before its turn started is back in the field, after a Stop
  // pressed in this window; and the same with no Stop of this window's. hi: later
  "Not sent, because you stopped it before it started. Your message is back in the box below.":
    null,
  "This message wasn't sent. It's back in the box below.": null,
  // the same, as the host's cause says it (UnsentCause): a newer message sent now first; the answer it was for had
  // stopped. The words are back in the box for each. hi: later
  "Not sent: you sent a newer message first. It's back in the box below.": null,
  "Not sent: the answer it was for had stopped. It's back in the box below.": null,
  // the queue's line when a message's copy waits for an update, Clauseo's or the agent's (UnsentCause update); the
  // original's words don't come back to the box. hi: later
  "An update was running. This message waits in the queue and goes once the update is done.": null,
  // the same for a copy held for the agent's sign-in (copy_of.cause sign_in); {agent}: Claude or ChatGPT
  "You were signed out of {agent}. This message waits in the queue and goes once you're signed in.":
    null,
  // the card over the composer while the message waits: the hold the host names. hi: later
  "An undo is changing this matter's documents. Your message is queued and sends once it's done.":
    null,
  "A restore is changing this matter's documents. Your message is queued and sends once it's done.":
    null,
  "This matter's folder is being moved. Your message is queued and sends once that's done.": null,
  // today's host (no hold named) queues behind another conversation's answer. hi: later
  "Waiting for another answer in this matter.": null,
} as const;

/** Every key, for the banned-words screen in the tests. */
export const matterWords: Hindi<keyof typeof HI> = HI;
