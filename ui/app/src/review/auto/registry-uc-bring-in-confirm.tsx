// The native confirm before Clauseo copies a file or folder from elsewhere on the computer into a matter (BRING-30 to
// BRING-36), and the title of the file picker the composer's Attach files opens (BRING-37 and BRING-38): what Rust draws over the
// main window, which the webview never shows. Its words live in
// crates/desktop/src/bring_in/words.rs; a Rust test there fails unless its strings are in this file verbatim, in both
// languages. It follows Clauseo's own language (`ui.language`). Each state is a mock of the dialog, its slots filled
// with an example. Every entry is provisional, its Hindi too.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { ConfirmMock } from "../confirm-mock.tsx";
import type { Entry } from "../entry.ts";
import type { WordsRef } from "../words.ts";

/** One string of the dialog, in both languages as its words file has it. */
const words = (en: string, hi: string): WordsRef => ({
  file: "crates/desktop/src/bring_in/words.rs",
  key: en,
  text: (lang) => (lang === "en" ? en : hi),
  later: false,
});

const TITLE = words("Bring a copy into “{matter}”?", "“{matter}” में एक कॉपी लाएँ?");
const MESSAGE = words(
  "Clauseo will put a copy in this matter's folder, where it can read it and work on it. The original stays where it is, unchanged.",
  "Clauseo इसकी एक कॉपी इस मामले के फ़ोल्डर में रखेगा, जहाँ वह इसे पढ़ सकेगा और इस पर काम कर सकेगा। मूल जहाँ है वहीं रहेगा, बिना बदले।",
);
const FILE = words("“{path}”", "“{path}”");
const FOLDER_ONE = words("“{path}”, a folder with 1 file", "“{path}”, 1 फ़ाइल वाला फ़ोल्डर");
const FOLDER_MANY = words("“{path}”, a folder with {n} files", "“{path}”, {n} फ़ाइलों वाला फ़ोल्डर");
const OK = words("Bring in", "ले आएँ");
const CANCEL = words("Cancel", "रद्द करें");
const PICKER_TITLE = words("Attach files to “{matter}”", "“{matter}” में फ़ाइलें जोड़ें");
const PICKER_TITLE_QUICK = words("Attach files to Quick questions", "त्वरित प्रश्न में फ़ाइलें जोड़ें");

/** The examples the mock puts in the slots: a matter, a file and two folders on the Desktop. */
const MATTER = "Sharma v. State";
const LEASE = "/Users/mehra/Desktop/Lease.pdf";
const EXHIBITS = "/Users/mehra/Desktop/Exhibits";
const BANK = "/Users/mehra/Desktop/Bank";

/** The title with its matter filled, for the mock alone: the entry's words stay the words file's. */
const titled: WordsRef = { ...TITLE, text: (lang) => TITLE.text(lang).replace("{matter}", MATTER) };

const dialog = (lang: Lang) => {
  const lines = [
    FILE.text(lang).replace("{path}", LEASE),
    FOLDER_MANY.text(lang).replace("{path}", EXHIBITS).replace("{n}", "12"),
    FOLDER_ONE.text(lang).replace("{path}", BANK),
  ];
  return (
    <ConfirmMock
      lang={lang}
      cancel={CANCEL}
      title={titled}
      message={`${MESSAGE.text(lang)}\n\n${lines.join("\n")}`}
      ok={OK}
    />
  );
};

/** A native dialog is a small window of its own. */
const DIALOG = { width: 520, height: 300 } as const;

const e = (id: string, ref: WordsRef): Entry => ({
  id,
  words: ref,
  screen: "native/bring-in",
  ...DIALOG,
  render: dialog,
});

const UC_BRING_IN_CONFIRM: Entry[] = [
  e("BRING-30", TITLE),
  e("BRING-31", MESSAGE),
  e("BRING-32", FILE),
  e("BRING-33", FOLDER_ONE),
  e("BRING-34", FOLDER_MANY),
  e("BRING-35", OK),
  e("BRING-36", CANCEL),
  {
    id: "BRING-37",
    words: PICKER_TITLE,
    screen: "native/attach",
    ...DIALOG,
    render: (lang) => (
      <ConfirmMock
        lang={lang}
        cancel={CANCEL}
        title={{ ...PICKER_TITLE, text: (l) => PICKER_TITLE.text(l).replace("{matter}", MATTER) }}
        message=""
        ok={OK}
      />
    ),
  },
  {
    id: "BRING-38",
    words: PICKER_TITLE_QUICK,
    screen: "native/attach",
    ...DIALOG,
    render: (lang) => (
      <ConfirmMock lang={lang} cancel={CANCEL} title={PICKER_TITLE_QUICK} message="" ok={OK} />
    ),
  },
];
export default UC_BRING_IN_CONFIRM;
