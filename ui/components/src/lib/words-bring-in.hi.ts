// The Hindi of words-bring-in.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every
// words file's Hindi into one lazy chunk, and words-bring-in.ts imports this file's type alone. A specialist's draft:
// the formal आप, the danda, English names in Latin script.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // a path pasted or typed in the composer: the offer and its button
  "“{name}” is outside this matter. Bring in a copy so Clauseo can read it.":
    "“{name}” इस मामले के बाहर है। एक कॉपी ले आएँ ताकि Clauseo इसे पढ़ सके।",
  "This path is outside this matter. Bring in a copy so Clauseo can read it.":
    "यह पाथ इस मामले के बाहर है। एक कॉपी ले आएँ ताकि Clauseo इसे पढ़ सके।",
  "Bring in a copy": "एक कॉपी ले आएँ",
  // the lawyer names a file or folder on the computer without its path
  "To use a file or folder from your computer, drag it here or paste its full path.":
    "अपने कंप्यूटर की कोई फ़ाइल या फ़ोल्डर इस्तेमाल करने के लिए, उसे यहाँ खींचकर लाएँ या उसका पूरा पाथ चिपकाएँ।",
  // files dragged over the window
  "Drop to bring a copy into this matter.": "इस मामले में कॉपी लाने के लिए यहाँ छोड़ें।",
  "Open a matter first, then drop files on it.": "पहले कोई मामला खोलें, फिर उस पर फ़ाइलें छोड़ें।",
  "Drop up to 20 at a time.": "एक बार में 20 तक छोड़ें।",
  // Attach files: more picked than one bring-in takes. Hindi later
  "Attach up to 20 files at a time.": null,
  // a copy held while the matter is busy, its retry, and a drop made while the picker was open. Hindi later
  "Clauseo is working in this matter. Bring these in once it's done.": null,
  "Try again": null,
  "Close the file picker first, then drop your files again.": null,
  // while it works
  "Checking…": "जाँच हो रही है…",
  "Bringing it in…": "लाया जा रहा है…",
  // done; the originals stay
  "Brought in “{name}”. The original stays where it was.": "“{name}” ले आए। मूल जहाँ था वहीं है।",
  "Brought in {n} items. The originals stay where they were.": "{n} चीज़ें ले आए। मूल जहाँ थे वहीं हैं।",
  "Left out {n} hidden or program files.": "{n} छिपी हुई या प्रोग्राम की फ़ाइलें छोड़ दी गईं।",
  // provisional: what else a folder left out, and a copy that failed part way ({of} is how many were to come in,
  // {names} the names of those that did, quoted)
  "Left out {n} files over Clauseo's size limit.": "Clauseo की आकार सीमा से बड़ी {n} फ़ाइलें छोड़ दी गईं।",
  "Left out {n} items with names Clauseo can't use.":
    "ऐसे नामों वाली {n} चीज़ें छोड़ दी गईं जिन्हें Clauseo इस्तेमाल नहीं कर सकता।",
  "Brought in {n} of {of}: {names}. Clauseo couldn't copy the rest.":
    "{of} में से {n} ले आए: {names}। Clauseo बाकी की कॉपी नहीं कर सका।",
  // why something can't come in, by the host's reason
  "Clauseo can't find “{name}”. Check the path, or drag it here.":
    "Clauseo को “{name}” नहीं मिला। पाथ जाँचें, या उसे यहाँ खींचकर लाएँ।",
  "“{name}” is a shortcut. Drag in the file or folder itself.":
    "“{name}” एक शॉर्टकट है। असली फ़ाइल या फ़ोल्डर खींचकर लाएँ।",
  "“{name}” is hidden or belongs to a program, so Clauseo leaves it alone.":
    "“{name}” छिपा हुआ है या किसी प्रोग्राम का है, इसलिए Clauseo इसे नहीं छूता।",
  "“{name}” holds instructions for AI agents, so Clauseo won't bring it in.":
    "“{name}” में AI एजेंट के लिए निर्देश हैं, इसलिए Clauseo इसे नहीं लाएगा।",
  "“{name}” is already in this matter.": "“{name}” पहले से इस मामले में है।",
  "“{name}” belongs to another matter or to Clauseo itself, so it can't come in here.":
    "“{name}” किसी दूसरे मामले का या ख़ुद Clauseo का है, इसलिए यह यहाँ नहीं आ सकता।",
  "“{name}” is too broad to bring in. Choose a file, or a smaller folder.":
    "“{name}” लाने के लिए बहुत बड़ा दायरा है। कोई फ़ाइल, या छोटा फ़ोल्डर चुनें।",
  "“{name}” is too big to bring in at once: up to 1,000 files and 2 GB.":
    "“{name}” एक बार में लाने के लिए बहुत बड़ा है: 1,000 फ़ाइलें और 2 GB तक।",
  "“{name}” has nothing in it Clauseo can use.":
    "“{name}” में ऐसा कुछ नहीं है जिसे Clauseo इस्तेमाल कर सके।",
  "Clauseo can't read “{name}”.": "Clauseo “{name}” को पढ़ नहीं सकता।",
  // the line's close button, for assistive technology
  Dismiss: "हटाएँ",
} satisfies Hindi<string>;
