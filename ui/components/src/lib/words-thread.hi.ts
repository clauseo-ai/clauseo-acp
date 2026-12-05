// The Hindi of words-thread.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-thread.ts imports this file's type alone.

export const HI = {
  // the working line: one check, then a series, naming the judgment being checked
  "Checking {name}. Reading {waitingFor}.": "{name} की जाँच हो रही है। {waitingFor} पढ़े जा रहे हैं।",
  "Checking {n} judgments against later decisions": "{n} निर्णयों का बाद के निर्णयों से मिलान हो रहा है",
  "Now {name}.": "अब {name}।",
  // waiting for another answer in the same matter
  "Clauseo is still answering in this matter. Your question waits until then.":
    "Clauseo इस मामले में अभी उत्तर दे रहा है। तब तक आपका प्रश्न प्रतीक्षा में है।",
  // errors, in concrete, with what the lawyer wrote kept
  "Asking at {time}": "{time} बजे पूछा जाएगा",
  "It resets at {time}. Your question is saved.": "यह {time} बजे रीसेट होगा। आपका प्रश्न सहेजा गया है।",
  "Claude is not responding.": "Claude से उत्तर नहीं आ रहा है।",
  "Retrying at {time}": "{time} बजे फिर प्रयास होगा",
  "Retry now": "अभी फिर से प्रयास करें",
  Details: "विवरण",
  "Claude last replied at {time}. Your question and the answer so far are kept.":
    "Claude ने आखिरी बार {time} बजे जवाब दिया। आपका प्रश्न और अब तक का उत्तर सुरक्षित हैं।",
  "Clauseo stopped. Your question and the answer so far are kept.":
    "Clauseo रुक गया। आपका प्रश्न और अब तक का उत्तर सुरक्षित हैं।",
  Restart: "फिर से शुरू करें",
  // the lawyer stopping the answer
  "Stop the answer": "उत्तर रोकें",
  // how a turn ended, one line in the thread; a tool call that failed or was stopped
  Failed: "विफल",
  Stopped: "रोका गया",
  "You stopped the answer. The answer so far is kept.":
    "आपने उत्तर रोक दिया। अब तक का उत्तर रखा गया है।",
  "You didn't allow a request, so the answer stopped. The answer so far is kept.":
    "आपने एक अनुरोध की अनुमति नहीं दी, इसलिए उत्तर रुक गया। अब तक का उत्तर सुरक्षित है।",
  // Clauseo refused, unasked, a request into its own data folder (another matter's files), and the agent stopped;
  // {name} is the agent as the error words name it (Claude, ChatGPT, or its own name), the AI where none is known
  "Clauseo stopped the answer: {name} tried to open files outside this matter. The answer so far is kept.":
    "Clauseo ने उत्तर रोक दिया: {name} ने इस मामले के बाहर की फ़ाइलें खोलने की कोशिश की। अब तक का उत्तर रखा गया है।",
  "Clauseo stopped the answer: the AI tried to open files outside this matter. The answer so far is kept.":
    "Clauseo ने उत्तर रोक दिया: AI ने इस मामले के बाहर की फ़ाइलें खोलने की कोशिश की। अब तक का उत्तर रखा गया है।",
  // the model refused the turn as too long to read (StopReason too_long): {name} as the outside-matter line names the
  // agent (Claude, ChatGPT, or its own name), the AI where none is known
  "That was too long for {name} to read at once. Shorten your question, or ask it in a new conversation. Your question and the answer so far are kept.":
    "यह {name} के लिए एक बार में पढ़ने के लिए बहुत लंबा था। अपना प्रश्न छोटा करें, या उसे एक नई बातचीत में पूछें। आपका प्रश्न और अब तक का उत्तर रखे गए हैं।",
  "That was too long for the AI to read at once. Shorten your question, or ask it in a new conversation. Your question and the answer so far are kept.":
    "यह AI के लिए एक बार में पढ़ने के लिए बहुत लंबा था। अपना प्रश्न छोटा करें, या उसे एक नई बातचीत में पूछें। आपका प्रश्न और अब तक का उत्तर रखे गए हैं।",
  "The answer stopped at its limit, before it finished.": "उत्तर पूरा होने से पहले अपनी सीमा पर रुक गया।",
  "This question was declined, so there is no answer.":
    "इस प्रश्न को अस्वीकार किया गया, इसलिए कोई उत्तर नहीं है।",
  "The answer stopped. Your question and the answer so far are kept.":
    "उत्तर रुक गया। आपका प्रश्न और अब तक का उत्तर रखे गए हैं।",
  // under a finished answer and on each of its code blocks: Copy, and what it says for a moment once it copied
  // (D-026)
  Copy: "कॉपी करें",
  Copied: "कॉपी हो गया",
  // a restore of the matter made from Versions while this conversation was open, as a quiet line in it
  "You restored an earlier version of the matter.": "आपने मामले का एक पहले का संस्करण पुनर्स्थापित किया।",
  "You undid the restore.": "आपने पुनर्स्थापन पूर्ववत किया।",
  // who said each row, for assistive technology ("You" is words.ts's)
  "Your question": "आपका प्रश्न",
  "Clauseo's answer": "Clauseo का उत्तर",
  // the same, with the clock time each began (the question's) or ended (the answer's step), so every exchange's
  // sections have names of their own; the plain ones above where no time is known yet
  "Your question, {time}": "आपका प्रश्न, {time}",
  "Clauseo's answer, {time}": "Clauseo का उत्तर, {time}",
  // content the thread can't show: a named attachment, or anything else
  "Attached: {name}": "संलग्न: {name}",
  "Something here can't be shown in the thread.": "यहाँ का कुछ हिस्सा बातचीत में नहीं दिखाया जा सकता।",
  // the work behind an answer
  // the permission prompt, inline in the thread
  "Clauseo wants to save a new version of {paper}.": "Clauseo {paper} का नया संस्करण सहेजना चाहता है।",
  "Allow once": "एक बार अनुमति दें",
  "Always for this matter": "इस मामले के लिए हमेशा",
  "Don't allow": "अनुमति न दें",
  // drafts for Rohan (U4): the fourth answer, the ask line when the agent names no paper, and the folded lines when
  // nothing was saved or the question is gone; each first sentence matches the folded lines below
  "Don't allow for this matter": "इस मामले के लिए अनुमति न दें",
  "Clauseo asks before going on.": "आगे बढ़ने से पहले Clauseo आपसे पूछता है।",
  // what a task asks to do, under the ask, where the agent gave no words of its own: the program it would run and
  // the paper it would run it on (D-016); the command itself folds under "Show the command"
  "Run {program} on {name}.": "{name} पर {program} चलाना।",
  "Run {program}.": "{program} चलाना।",
  // a chained command, counted rather than named by its first program (UC-302; provisional)
  "Run {n} tasks.": "{n} काम चलाना।",
  // what Clauseo asks to do, under the ask, where the agent named the request only by a tool's or a permission's
  // name (UC-160 to UC-165; provisional): the name itself is never shown
  "Clauseo asks to let a command reach the internet.":
    "Clauseo एक कमांड को इंटरनेट तक पहुँचने देने की अनुमति माँगता है।",
  "Clauseo asks to run a task.": "Clauseo एक काम चलाने की अनुमति माँगता है।",
  "Clauseo asks to read a document.": "Clauseo एक दस्तावेज़ पढ़ने की अनुमति माँगता है।",
  "Clauseo asks to change a document.": "Clauseo एक दस्तावेज़ बदलने की अनुमति माँगता है।",
  "Clauseo asks to search the documents.": "Clauseo दस्तावेज़ों में खोजने की अनुमति माँगता है।",
  "Clauseo asks to look online.": "Clauseo ऑनलाइन देखने की अनुमति माँगता है।",
  "No longer waiting for an answer.": "अब उत्तर की प्रतीक्षा नहीं है।",
  "Allowed once.": "एक बार अनुमति दी गई।",
  "Allowed for this matter.": "इस मामले के लिए अनुमति दी गई।",
  "Not allowed.": "अनुमति नहीं दी गई।",
  "Not allowed for this matter.": "इस मामले के लिए अनुमति नहीं दी गई।",
  // what the answered prompt says: what the lawyer decided first, then what Clauseo did, in the past tense
  "Allowed once. Clauseo saved a new version of {paper}.":
    "एक बार अनुमति दी गई। Clauseo ने {paper} का नया संस्करण सहेजा।",
  "Allowed for this matter. Clauseo saved a new version of {paper}.":
    "इस मामले के लिए अनुमति दी गई। Clauseo ने {paper} का नया संस्करण सहेजा।",
  "Not allowed. Clauseo left {paper} as it was.":
    "अनुमति नहीं दी गई। Clauseo ने {paper} में कोई बदलाव नहीं किया।",
  // ChatGPT's allow-always answers last the conversation only (UC-979 to UC-981; provisional; hi: later)
  "For this conversation": null,
  "Allowed for this conversation.": null,
  "Allowed for this conversation. Clauseo saved a new version of {paper}.": null,
  // the prompt's line for Claude's own plan note, in place of the call's title: a provisional draft (stage C #418)
  "Claude wants to save its plan as a note in its own folder, not in this matter.":
    "Claude अपनी योजना को एक नोट के रूप में अपने फ़ोल्डर में सहेजना चाहता है, इस मामले में नहीं।",
  // drafts for Rohan (U4b): the agent's question as a form, inline in the thread. "Other" leads a question's own
  // free-text answer; "Required" marks a question that must be answered; the line under the answers shows while
  // nothing is filled in, since an answer with nothing in it is the same as Don't answer. "Don't answer" matches the
  // permission prompt's "Don't allow"
  Send: "भेजें",
  "Don't answer": "उत्तर न दें",
  Other: "अन्य",
  Required: "आवश्यक",
  "Answer this question.": "इस प्रश्न का उत्तर दें।",
  // a field that doesn't fit and whose schema names no limit; one that does names it below
  "This answer doesn't fit the question.": "यह उत्तर प्रश्न से मेल नहीं खाता।",
  "Choose an answer to send, or 'Don't answer' to go on without one.":
    "भेजने के लिए कोई उत्तर चुनें, या बिना उत्तर के आगे बढ़ने के लिए 'उत्तर न दें' चुनें।",
  // a question whose form Clauseo can't draw: the two ways on
  "This question can't be shown here. Choose 'Don't answer', or Stop the answer.":
    "यह प्रश्न यहाँ नहीं दिखाया जा सकता। 'उत्तर न दें' चुनें, या उत्तर रोकें।",
  // the limit a field's answer broke, as the agent's schema gives it
  "Use {n} characters or fewer.": "{n} या उससे कम अक्षर लिखें।",
  "Use 1 character or fewer.": "1 या उससे कम अक्षर लिखें।",
  "Use at least {n} characters.": "कम से कम {n} अक्षर लिखें।",
  "Choose up to {n}.": "अधिकतम {n} चुनें।",
  "Choose at least {n}.": "कम से कम {n} चुनें।",
  "Use a number from {min} to {max}.": "{min} से {max} तक की कोई संख्या लिखें।",
  "Use {min} or more.": "{min} या उससे बड़ी संख्या लिखें।",
  "Use {max} or less.": "{max} या उससे छोटी संख्या लिखें।",
  "Use a whole number.": "पूर्ण संख्या लिखें।",
  // the change note
  "Clauseo changed {n} documents.": "Clauseo ने {n} दस्तावेज़ बदले।",
  "Clauseo changed 1 document.": "Clauseo ने 1 दस्तावेज़ बदला।",
  Compare: "तुलना करें",
  "{name} changed after Clauseo's edit.": "Clauseo के संपादन के बाद {name} में बदलाव हुए हैं।",
  "You undid Clauseo's changes to {n} documents.": "आपने {n} दस्तावेज़ों में Clauseo के बदलाव पूर्ववत किए।",
  "You undid Clauseo's changes to 1 document.": "आपने 1 दस्तावेज़ में Clauseo के बदलाव पूर्ववत किए।",
  // the host's notices in the app's words (a notice's kind; a kind this version doesn't know shows its text): a new
  // agent session that doesn't remember the earlier turns (provisional, TN-01); papers an undo removed that a sync
  // client put back, one or {n} (provisional, TN-02 and TN-03; {papers} as Versions' undo rows name them); a skill
  // pack the launch left out, one full line per reason (provisional, TN-04 to TN-09; {pack} is the pack's id)
  "Clauseo doesn't remember the earlier questions and answers in this conversation. Include what it needs from them in your next question.":
    "Clauseo को इस बातचीत के पहले के प्रश्न और उत्तर याद नहीं हैं। उनसे जो ज़रूरी हो, उसे अपने अगले प्रश्न में शामिल करें।",
  "1 document came back after the undo: {papers}. Clauseo didn't remove it again.":
    "पूर्ववत करने के बाद 1 दस्तावेज़ वापस आ गया: {papers}। Clauseo ने उसे फिर से नहीं हटाया।",
  "{n} documents came back after the undo: {papers}. Clauseo didn't remove them again.":
    "पूर्ववत करने के बाद {n} दस्तावेज़ वापस आ गए: {papers}। Clauseo ने उन्हें फिर से नहीं हटाया।",
  "Clauseo didn't load the skill pack '{pack}'. This matter is set to use it, but it isn't turned on.":
    "Clauseo ने स्किल पैक '{pack}' लोड नहीं किया। यह मामला इसे इस्तेमाल करने के लिए सेट है, पर यह चालू नहीं है।",
  "Clauseo didn't load the skill pack '{pack}'. The skill pack settings on this computer don't allow it.":
    "Clauseo ने स्किल पैक '{pack}' लोड नहीं किया। इस कंप्यूटर की स्किल पैक सेटिंग्स इसकी अनुमति नहीं देतीं।",
  "Clauseo didn't load the skill pack '{pack}'. Its files changed after it was turned on. Turn it on again to use it.":
    "Clauseo ने स्किल पैक '{pack}' लोड नहीं किया। चालू किए जाने के बाद इसकी फ़ाइलें बदल गईं। इसे इस्तेमाल करने के लिए फिर से चालू करें।",
  "Clauseo didn't load the skill pack '{pack}'. Clauseo couldn't find it on this computer.":
    "Clauseo ने स्किल पैक '{pack}' लोड नहीं किया। Clauseo को यह इस कंप्यूटर पर नहीं मिला।",
  "Clauseo didn't load the skill pack '{pack}'. Its files aren't a valid skill pack.":
    "Clauseo ने स्किल पैक '{pack}' लोड नहीं किया। इसकी फ़ाइलें मान्य स्किल पैक नहीं हैं।",
  "Clauseo didn't load the skill pack '{pack}'. Clauseo loads at most 16 skill packs at a time.":
    "Clauseo ने स्किल पैक '{pack}' लोड नहीं किया। Clauseo एक बार में अधिकतम 16 स्किल पैक लोड करता है।",
  // Claude's auto mode isn't available, so the session runs in acceptEdits (en settled, hi provisional, TN-10)
  "Claude's automatic mode isn't available for this account, so Claude asks before running commands.":
    "इस खाते के लिए Claude का स्वचालित मोड उपलब्ध नहीं है, इसलिए Claude कमांड चलाने से पहले पूछता है।",
  // the same for ChatGPT, whose session runs in workspace-write (UC-982; provisional; hi: later)
  "ChatGPT's automatic mode isn't available for this account, so ChatGPT asks before running commands.":
    null,
  // Claude's automatic mode isn't available with the session's model, so Claude asks (UC-969,
  // Hindi later; {model} is the model's name, isolated)
  "Claude's automatic mode isn't available with {model}, so Claude asks before running commands. To use it, start a new conversation with another model.":
    null,
  // Clauseo's data fence refused, unasked, a request of the agent's that reached outside the
  // matter; {name} is the agent as the outside-matter stop names it (provisional, TN-11), and
  // the AI where none is known (provisional, TN-12)
  "Clauseo stopped a step: {name} tried to reach outside this matter.":
    "Clauseo ने एक काम रोक दिया: {name} ने इस मामले के बाहर पहुँचने की कोशिश की।",
  "Clauseo stopped a step: the AI tried to reach outside this matter.":
    "Clauseo ने एक काम रोक दिया: AI ने इस मामले के बाहर पहुँचने की कोशिश की।",
  // Clauseo declined, unasked, a shell command of the agent's that needed the internet (Codex's
  // curl or wget); {name} as above (provisional, TN-13), and the AI where none is known
  // (provisional, TN-14)
  "Clauseo stopped a step: {name} tried to go online by running a command. {name} can use web search instead.":
    "Clauseo ने एक काम रोक दिया: {name} ने कमांड चलाकर इंटरनेट से जुड़ने की कोशिश की। इसके बजाय {name} वेब खोज का उपयोग कर सकता है।",
  "Clauseo stopped a step: the AI tried to go online by running a command. It can use web search instead.":
    "Clauseo ने एक काम रोक दिया: AI ने कमांड चलाकर इंटरनेट से जुड़ने की कोशिश की। इसके बजाय यह वेब खोज का उपयोग कर सकता है।",
  // the same in a session without web search (turned off): no web search offered (provisional,
  // UC-570 with {name}, UC-571 the AI)
  "Clauseo stopped a step: {name} tried to go online by running a command.":
    "Clauseo ने एक काम रोक दिया: {name} ने कमांड चलाकर इंटरनेट से जुड़ने की कोशिश की।",
  "Clauseo stopped a step: the AI tried to go online by running a command.":
    "Clauseo ने एक काम रोक दिया: AI ने कमांड चलाकर इंटरनेट से जुड़ने की कोशिश की।",
  // Clauseo's pre-write guard refused a step of the agent's (ChatGPT: it shows no step of its own
  // for it): a paper open in Word, named as Versions names it ({file}), or the agent's own
  // settings in the matter's .codex folder; {name} as above, the AI where none is known
  // (provisional, UC-700 to UC-703)
  "Clauseo stopped a step: {name} tried to change {file}, which is open in Word. Close it in Word, then ask again.":
    "Clauseo ने एक काम रोक दिया: {name} ने {file} बदलने की कोशिश की, जो Word में खुला है। इसे Word में बंद करें, फिर दोबारा पूछें।",
  "Clauseo stopped a step: the AI tried to change {file}, which is open in Word. Close it in Word, then ask again.":
    "Clauseo ने एक काम रोक दिया: AI ने {file} बदलने की कोशिश की, जो Word में खुला है। इसे Word में बंद करें, फिर दोबारा पूछें।",
  "Clauseo stopped a step: {name} tried to change its own settings in this matter's folder.":
    "Clauseo ने एक काम रोक दिया: {name} ने इस मामले के फ़ोल्डर में अपनी सेटिंग्स बदलने की कोशिश की।",
  "Clauseo stopped a step: the AI tried to change its own settings in this matter's folder.":
    "Clauseo ने एक काम रोक दिया: AI ने इस मामले के फ़ोल्डर में अपनी सेटिंग्स बदलने की कोशिश की।",
  // the guard stopped a step whose paper the matter doesn't hold, so the line names none; and, once at a turn's end,
  // how many more it stopped past the eight a turn names (provisional, UC-704 to UC-706)
  "Clauseo stopped a step.": "Clauseo ने एक काम रोक दिया।",
  "Clauseo stopped one more step.": "Clauseo ने एक और काम रोका।",
  "Clauseo stopped {n} more steps.": "Clauseo ने {n} और काम रोके।",
  // the browser saved a download in Clauseo's own folder for the matter, as the matter's drive can't keep the
  // downloaded-from-the-internet mark; {file} is the file's name, isolated (provisional, UC-520)
  "The browser saved {file} in Clauseo's own folder for this matter, not in the matter's folder: the matter's drive can't mark downloads as coming from the internet.":
    "ब्राउज़र ने {file} को इस मामले के लिए Clauseo के अपने फ़ोल्डर में सहेजा है, मामले के फ़ोल्डर में नहीं: मामले की ड्राइव डाउनलोड को इंटरनेट से आया हुआ चिह्नित नहीं कर सकती।",
  // Claude's sandbox couldn't start: Claude asks before commands and has no browser (provisional, UC-510)
  "Clauseo couldn't start Claude's safeguards for this matter, so Claude asks before running commands and has no browser in this conversation.":
    "Clauseo इस मामले के लिए Claude के सुरक्षा उपाय शुरू नहीं कर सका, इसलिए Claude कमांड चलाने से पहले पूछता है और इस बातचीत में उसके पास ब्राउज़र नहीं है।",
  // the composer
  // in the composer's place while the open conversation is archived (U16a's Find opens one): it takes no question
  "Archived. Read only.": "संग्रहीत। केवल पढ़ने के लिए।",
  "Documents for this question": "इस प्रश्न के दस्तावेज़",
  "Remove {title}": "{title} हटाएँ",
  // a long paste, as a chip on the composer's well: its name, its size in words under it, and its remove button
  // (UC-256 to UC-259, Hindi provisional)
  "Pasted text": "चिपकाया गया टेक्स्ट",
  "1 word": "1 शब्द",
  "{count} words": "{count} शब्द",
  "Remove pasted text": "चिपकाया गया टेक्स्ट हटाएँ",
  // the composer's `/` menu, the agent's commands, named for assistive technology
  Commands: "कमांड",
  // and said politely as the menu opens, for a screen reader
  "1 command": "1 कमांड",
  "{n} commands": "{n} कमांड",
  // the composer's `@` menu, the matter's papers: its name for assistive technology, the count said as it opens, and
  // the lines under its rows (loading, a list that couldn't be read, more matches than rows, a list that stops short;
  // a matter with none says words.ts's "No papers yet.")
  Documents: "दस्तावेज़",
  "1 document": "1 दस्तावेज़",
  "{n} documents": "{n} दस्तावेज़",
  "Loading documents…": "दस्तावेज़ लोड हो रहे हैं…",
  "Couldn't read this matter's documents.": "इस मामले के दस्तावेज़ पढ़े नहीं जा सके।",
  "First {shown} of {n}. Type to narrow.": "{n} में से पहले {shown}। सूची छोटी करने के लिए आगे टाइप करें।",
  "Not every file in this folder is listed.": "इस फ़ोल्डर की सभी फ़ाइलें सूची में नहीं हैं।",
  // the plan in the status line, for a plan other than Claude
  "Uses your {name} plan": "आपके {name} प्लान का उपयोग करता है",
  // the same place while the plan runs on the lawyer's API key, named by its maker (UC-147, UC-148)
  "Uses your Anthropic API key": "आपकी Anthropic API key का उपयोग करता है",
  "Uses your OpenAI API key": "आपकी OpenAI API key का उपयोग करता है",
  // the agent's own model and effort on the status line (PK): each menu's title, and its trigger's name before the value
  Model: "मॉडल",
  Effort: "प्रयास",
  // in the model and effort's place until the agent's models are in (UC-1293)
  "Loading models…": null,
  // the same place once the host's probe of the models failed: asking still works, and the host tries again (UC-1370)
  "Couldn't read the models yet. You can still ask.": null,
  // the same place where the firm requires the sandbox: no probe runs, the models come with the first session (UC-1372)
  "Models show after your first message.": null,
  // a quiet row at the top of an answer whose model or effort pick the agent couldn't use (pick_not_used), naming what
  // the answer ran with: both, the model, the effort, or neither (UC-1371, UC-1373, UC-1374, UC-1375)
  "{name} couldn't use the model or effort you picked for this answer, so it used {model} at {effort} effort.":
    null,
  "{name} couldn't use the model or effort you picked for this answer, so it used {model}.": null,
  "{name} couldn't use the model or effort you picked for this answer, so it used {effort} effort.":
    null,
  "{name} couldn't use the model or effort you picked for this answer, so it kept the settings it had.":
    null,
  // a quiet line at the foot of the composer's model menu while the agent runs in code mode: ChatGPT always, Claude by
  // its last finished answer, or before one by a 5.5-or-newer model (UC-1378). Hindi provisional
  "Code mode on": "कोड मोड चालू है",
  // the other plan held for the next message in a conversation, and the way back to the conversation's own (UC-1098,
  // UC-1099). Hindi provisional
  "{agent} from your next message": "आपके अगले संदेश से {agent}",
  "Back to {agent}": "{agent} पर वापस जाएँ",
  // empty states
  "Clauseo has read this matter's {n} documents.": "Clauseo ने इस मामले के {n} दस्तावेज़ पढ़ लिए हैं।",
  "Ask the first question below. Each answer cites the document and page it relies on.":
    "नीचे पहला प्रश्न पूछें। हर उत्तर उसी दस्तावेज़ और पृष्ठ का हवाला देता है जिस पर वह आधारित है।",
  "Nothing in this matter matches '{q}'.": "इस मामले में '{q}' से मेल खाता कुछ नहीं है।",
  "Search covers the documents, the answers and Versions.": "खोज में दस्तावेज़, उत्तर और संस्करण शामिल हैं।",
  // Latest, over the composer once the view has left the thread's end: its words, and its name for a screen reader
  Latest: "नवीनतम",
  "Go to the latest message": "नवीनतम संदेश पर जाएँ",
  // a question past eight lines, folded, and open (UC-142, UC-143)
  "Show all": "सभी दिखाएँ",
  "Show less": "कम दिखाएँ",
  // FileChange.also_changed_by (parallel answers): the changed-paper card's line under its papers. Here, not in the
  // versions' words, so the thread's chunk carries it alone. hi: later
  "Another conversation also changed {papers}. Undoing this takes its change away too.": null,
  // the handover to the other agent, a divider before the question it went with (UC-1401..1406, UC-1512..1517).
  // Provisional Hindi, for a Hindi-speaking lawyer to read
  "Switched to {agent}": "{agent} पर बदला गया",
  "The conversation stayed with {agent}.": "बातचीत {agent} के साथ ही रही।",
  "Passing on": "सौंपा जा रहा है",
  "Clauseo couldn't confirm {agent} got the conversation so far, and sends it again by itself if {agent} starts afresh, so there's nothing to do.":
    "Clauseo पुष्टि नहीं कर सका कि {agent} को अब तक की बातचीत मिली; अगर {agent} नए सिरे से शुरू होता है तो यह अपने आप फिर भेजी जाएगी, इसलिए आपको कुछ नहीं करना है।",
  "{agent} didn't get the conversation so far, so it goes with your next message.":
    "{agent} को अब तक की बातचीत नहीं मिली, इसलिए यह आपके अगले संदेश के साथ जाएगी।",
  "{agent} didn't get the conversation so far with this question; your next message goes as normal.":
    "इस प्रश्न के साथ {agent} को अब तक की बातचीत नहीं मिली; आपका अगला संदेश सामान्य रूप से जाएगा।",
  "Clauseo can't tell whether {agent} got the conversation so far; your next message goes as normal.":
    "Clauseo नहीं बता सकता कि {agent} को अब तक की बातचीत मिली या नहीं; आपका अगला संदेश सामान्य रूप से जाएगा।",
  "What was passed on": "क्या सौंपा गया",
  "Earlier answers: {n}": "पिछले उत्तर: {n}",
  "Passed on in full: {n}": "पूरे सौंपे गए: {n}",
  "Left out or shortened for lack of room: {n}": "जगह की कमी से छोड़े गए या छोटे किए गए: {n}",
  // a switch back: the earlier agent takes back its own session, and the handover holds only what it hadn't seen
  // (ContextHandoff.resumed; UC-1510, UC-1511). Provisional Hindi
  "Back to {agent}, which picks up its own conversation":
    "{agent} पर वापस, जो अपनी पिछली बातचीत वहीं से आगे बढ़ाता है",
  "Only what {agent} hadn't seen.": "केवल वह जो {agent} ने अभी तक नहीं देखा था।",
  // a tool that didn't start for this session (host NoticeKind::ToolNotStarted, #1383): after the host's own words,
  // which name the tool, where to look (UC-1580). Provisional Hindi
  "If it keeps happening, check it in Settings › Tools or Settings › Connectors.":
    "अगर ऐसा बार-बार हो, तो इसे सेटिंग्स › टूल्स या सेटिंग्स › कनेक्टर्स में देखें।",
  // UC-1900 on: a skill the agent drafted, as its card in the answer (its Save skill is the skills' words). Its head
  // and Edit… (UC-1974, UC-1975): provisional Hindi; Saved as a skill: Hindi later.
  "A new skill, ready to save": "एक नया स्किल, सहेजने के लिए तैयार",
  "Edit…": "बदलें…",
  "Saved as a skill": null,
  // the agent condensing the conversation (a compaction): its line in the thread while it runs, its divider once it
  // has, the summary it kept behind its press, a failed or stopped one, the lawyer's /compact with a note, and the
  // `/` menu's words for /compact. Hindi later
  "Condensing the conversation so far…": null,
  "Earlier conversation condensed": null,
  "What was kept": null,
  "Couldn't show what was kept.": null,
  "Couldn't condense the conversation. It carries on as it was.": null,
  "Condensing stopped. The conversation carries on as it was.": null,
  "You asked to condense the conversation: “{note}”": null,
  "Condense the conversation so far, to leave room to keep going": null,
  // the composer's paperclip, which brings files from the computer into the matter (bring-in): its name. Hindi later
  "Attach files": null,
  // a paper's chip in the composer and in a sent question, as assistive technology reads it. Hindi later
  "Document, {name}": null,
  // words quoted from a document's preview (Ask about this), as their chip in the composer and in a sent question:
  // the page they stand on and the words; as assistive technology reads it; and its remove button (Hindi provisional)
  "Page {n} · “{words}”": "पेज {n} · “{words}”",
  "Quote from {name}": "{name} से उद्धरण",
  "Remove quote": "उद्धरण हटाएँ",
} as const;
