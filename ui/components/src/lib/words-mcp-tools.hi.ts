// The Hindi of words-mcp-tools.ts, keyed by its English, provisional (a Hindi-speaking lawyer to review). Loaded only
// for a Hindi display: words-hi.ts gathers every words file's Hindi into one lazy chunk, and words-mcp-tools.ts imports
// this file's type alone.

export const HI = {
  // UC-169: the section's name
  Tools: "टूल",
  // UC-170, UC-171: the plain line at the top, then the Safe workspace's line under it
  "Tools run on this computer with the same access you have: your files, your programs and the internet. Add only tools you trust.":
    "टूल इसी कंप्यूटर पर उसी पहुँच के साथ चलते हैं जो आपके पास है: आपकी फ़ाइलें, आपके प्रोग्राम और इंटरनेट। केवल उन्हीं टूल को जोड़ें जिन पर आपको भरोसा है।",
  "Not used in the Safe workspace.": "सुरक्षित कार्यक्षेत्र में इस्तेमाल नहीं होता।",
  // UC-172, UC-173: the empty list, and the button that adds one
  "No tools yet.": "अभी कोई टूल नहीं।",
  "Add a tool": "टूल जोड़ें",
  // UC-174, UC-175: the firm's states; UC-175 also when a save meets the firm's lock
  "Your firm set these tools.": "ये टूल आपकी फ़र्म ने तय किए हैं।",
  "Your firm manages tools on this computer.": "इस कंप्यूटर पर टूल आपकी फ़र्म संभालती है।",
  // UC-176 to UC-179: the form's fields; UC-178 is the Command field's help
  Name: "नाम",
  Command: "कमांड",
  "A program name such as npx, or its full path.": "प्रोग्राम का नाम, जैसे npx, या उसका पूरा पाथ।",
  "Arguments, one per line": "आर्ग्युमेंट, हर पंक्ति में एक",
  // UC-180 to UC-182: the environment values; a saved value is never shown, only that it is saved
  "Environment values": "एनवायरनमेंट वैल्यू",
  Saved: "सहेजा गया",
  Replace: "बदलें",
  // UC-183: the confirm before Remove; {name} is the tool's name as filed
  "Remove {name}?": "{name} हटाएँ?",
  // UC-184 to UC-186: what the host refuses, said under its field (UC-186 for tool and header names)
  "Give the tool a name.": "टूल का नाम लिखें।",
  "That name can't be used. Choose another.": "यह नाम इस्तेमाल नहीं हो सकता। कोई दूसरा चुनें।",
  "Use letters, numbers, - and _ only.": "केवल अक्षर, अंक, - और _ इस्तेमाल करें।",
  // UC-187 to UC-189: a tool at an address (behind REMOTE_TOOLS until remote tools land); {example} is an address
  "Use a full address, such as {example}.": "पूरा पता लिखें, जैसे {example}।",
  Address: "पता",
  Headers: "हेडर",
  // UC-205: an environment value's name refused (envNameInvalid): no "-" in such a name
  "Use letters, numbers and _ only.": "केवल अक्षर, अंक और _ इस्तेमाल करें।",
  // UC-190 to UC-194: the Import buttons, one per app found ({source} is the app's name as it names itself:
  // Claude Desktop, Claude Code, Codex), and the count line after an import
  "Import {count} tools from {source}": "{source} से {count} टूल इम्पोर्ट करें",
  "Import 1 tool from {source}": "{source} से 1 टूल इम्पोर्ट करें",
  "Imported {count} tools.": "{count} टूल इम्पोर्ट हुए।",
  "Imported 1 tool.": "1 टूल इम्पोर्ट हुआ।",
  "{count} couldn't be imported.": "{count} इम्पोर्ट नहीं हो सके।",
  "{count} more couldn't be imported.": "{count} और इम्पोर्ट नहीं हो सके।",
  "Importing…": "इम्पोर्ट हो रहा है…",
  // UC-195, UC-196: the Command field's refusals; {program} is what the lawyer typed, as filed
  "Clauseo couldn't find {program} on this computer.": "Clauseo को इस कंप्यूटर पर {program} नहीं मिला।",
  "Use a program name or its full path on this computer.":
    "प्रोग्राम का नाम या इस कंप्यूटर पर उसका पूरा पाथ लिखें।",
  // UC-206 to UC-211: one line for each tool an import left out, under the count line; {name} is the tool's name and
  // {program} the program it names, as filed
  "{name}: Clauseo couldn't find {program} on this computer.":
    "{name}: Clauseo को इस कंप्यूटर पर {program} नहीं मिला।",
  "{name}: it uses a setting Clauseo doesn't support yet.":
    "{name}: इसमें ऐसी सेटिंग है जिसे Clauseo अभी सपोर्ट नहीं करता।",
  "{name}: it needs a value that isn't set on this computer.":
    "{name}: इसे एक ऐसी वैल्यू चाहिए जो इस कंप्यूटर पर सेट नहीं है।",
  "{name}: a tool with this name is already added.": "{name}: इस नाम का टूल पहले से जुड़ा है।",
  "{name}: Clauseo couldn't read its settings.": "{name}: Clauseo इसकी सेटिंग नहीं पढ़ सका।",
  "{name}: it comes from a project you haven't approved in Claude Code.":
    "{name}: यह ऐसे प्रोजेक्ट से है जिसे आपने Claude Code में मंज़ूरी नहीं दी है।",
  // UC-340: a tool left out because one import's approval box could hold only so many
  "{name}: there were too many tools to import at once. Import again to add it.":
    "{name}: एक बार में बहुत सारे टूल थे। इसे जोड़ने के लिए फिर से इम्पोर्ट करें।",
  // UC-1585 to UC-1598: the form's fold on reading a provider's set-up, and the line under the switch for each side
  "How do I add a tool?": "टूल कैसे जोड़ें?",
  "Use Address when the tool's provider gives you a web address (URL).":
    "जब टूल देने वाला आपको कोई वेब पता (URL) दे, तब पता चुनें।",
  "Use Command when the provider gives you a program to run on this computer.":
    "जब टूल देने वाला आपको इस कंप्यूटर पर चलाने के लिए कोई प्रोग्राम दे, तब कमांड चुनें।",
  "Add a tool here as you would add it to Claude. Most providers give set-up steps for Claude, Claude Desktop or Claude Code, with either a web address or a command.":
    "यहाँ टूल वैसे ही जोड़ें जैसे आप उसे Claude में जोड़ते। ज़्यादातर टूल देने वाले Claude, Claude Desktop या Claude Code के लिए सेट-अप के चरण देते हैं, जिनमें या तो एक वेब पता होता है या एक कमांड।",
  "If they give a web address": "अगर वेब पता दिया है",
  "Choose Address. In Name, type a short name of your own. In Address, copy the whole address, starting https://: the URL Claude asks for when you add a custom connector. If they give two, use the one ending in /mcp, not /sse.":
    "पता चुनें। नाम में अपनी ओर से कोई छोटा नाम लिखें। पता में https:// से शुरू होने वाला पूरा पता कॉपी करें: वही URL जो Claude कस्टम कनेक्टर जोड़ते समय माँगता है। अगर दो पते दिए हैं, तो /mcp पर खत्म होने वाला लें, /sse वाला नहीं।",
  "If they give a key in a header such as {example}, choose Add under Headers: the part before the colon is its name, and everything after the colon its value.":
    "अगर उन्होंने {example} जैसे किसी हेडर में की दी है, तो हेडर के नीचे जोड़ें चुनें: कोलन से पहले का हिस्सा उसका नाम है, और कोलन के बाद का सब कुछ उसकी वैल्यू।",
  "If they give a command": "अगर कमांड दी है",
  'Choose Command. Instructions for Claude Desktop show a block like this one: the name in quotes at its top goes in Name, and "command" in Command.':
    'कमांड चुनें। Claude Desktop के निर्देशों में ऐसा ब्लॉक होता है: उसके ऊपर उद्धरण चिह्नों में लिखा नाम, नाम में जाता है, और "command" कमांड में।',
  'Each item of "args" goes on its own line in Arguments, without its quotes and commas. For each item of "env", choose Add under Environment values and copy its name and its value.':
    '"args" की हर चीज़ आर्ग्युमेंट में अपनी अलग पंक्ति में जाती है, बिना उद्धरण चिह्नों और कॉमा के। "env" की हर चीज़ के लिए एनवायरनमेंट वैल्यू के नीचे जोड़ें चुनें, और उसका नाम और उसकी वैल्यू कॉपी करें।',
  "If they give only a command, such as {example}, its first word goes in Command and each word after it on its own line in Arguments.":
    "अगर उन्होंने केवल एक कमांड दी है, जैसे {example}, तो उसका पहला शब्द कमांड में जाता है और उसके बाद का हर शब्द आर्ग्युमेंट में अपनी अलग पंक्ति में।",
  "In the form:": "फ़ॉर्म में:",
  "Put keys and passwords only in Environment values or Headers. Clauseo saves them on this computer and never shows them again. Never paste a key into a question: it would go to the agent with your words.":
    "की और पासवर्ड केवल एनवायरनमेंट वैल्यू या हेडर में डालें। Clauseo उन्हें इसी कंप्यूटर पर सहेजता है और फिर कभी नहीं दिखाता। किसी सवाल में कभी की पेस्ट न करें: वह आपके शब्दों के साथ एजेंट तक चली जाएगी।",
  "If you already use the tool in Claude Desktop, Claude Code or Codex, choose Cancel and look for its Import button instead.":
    "अगर आप यह टूल पहले से Claude Desktop, Claude Code या Codex में इस्तेमाल करते हैं, तो रद्द करें चुनें और इसके बजाय उसका इम्पोर्ट बटन देखें।",
  // UC-1581 to UC-1583: a tool that signs in through the browser, as in Claude, and Claude Code's one-line set-ups
  "If the tool asks you to sign in, as it does in Claude, leave Headers empty. After Save, its row under Your tools offers Sign in, which opens your browser. Add a key only if the provider gives you one.":
    "अगर टूल Claude की तरह साइन इन करने को कहता है, तो हेडर खाली छोड़ें। सहेजें के बाद, आपके टूल में उसकी पंक्ति पर साइन इन करें आता है, जो आपका ब्राउज़र खोलता है। की तभी जोड़ें जब टूल देने वाला आपको की दे।",
  "Instructions for Claude Code give the same in one line: the name, the address, then each header after --header.":
    "Claude Code के निर्देश यही एक पंक्ति में देते हैं: नाम, पता, फिर --header के बाद हर हेडर।",
  "Instructions for Claude Code give one line instead. The name comes just before --, and each --env value goes in Environment values, its name before the = and its value after. After --, the first word goes in Command and each word after it on its own line in Arguments.":
    "Claude Code के निर्देश इसके बजाय एक पंक्ति देते हैं। नाम -- से ठीक पहले आता है, और हर --env वैल्यू एनवायरनमेंट वैल्यू में जाती है, = से पहले उसका नाम और बाद में उसकी वैल्यू। -- के बाद पहला शब्द कमांड में जाता है और उसके बाद का हर शब्द आर्ग्युमेंट में अपनी अलग पंक्ति में।",
} as const;
