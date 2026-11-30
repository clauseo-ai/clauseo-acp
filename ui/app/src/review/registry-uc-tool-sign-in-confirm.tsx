// UC's entries for the native confirm before a tool's browser sign-in opens its page (UC-1666 to UC-1669): the dialog
// Rust draws, which the webview never shows. Its words live in crates/desktop/src/mcp/sign_in_words.rs; a Rust test
// there fails unless its strings are in this file verbatim, in both languages. It follows Clauseo's own language
// (`ui.language`). Every sign-in asks; the line warning that the sign-in page is on another website than the tool
// (UC-1668) shows only then. Cancel is the save confirm's (UC-217). Every entry is provisional, its Hindi too.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { ConfirmMock } from "./confirm-mock.tsx";
import type { Entry } from "./entry.ts";
import type { WordsRef } from "./words.ts";

/** One string of the dialog, in both languages as its words file has it. */
const words = (en: string, hi: string): WordsRef => ({
  file: "crates/desktop/src/mcp/sign_in_words.rs",
  key: en,
  text: (lang) => (lang === "en" ? en : hi),
  later: false,
});

const TITLE = words("Sign in to this tool?", "इस टूल में साइन इन करें?");
const MESSAGE = words(
  "Your browser will open “{service}” to sign you in to the tool at “{tool}”.",
  "आपको “{tool}” के टूल में साइन इन कराने के लिए आपका ब्राउज़र “{service}” खोलेगा।",
);
const OTHER_SITE = words(
  "“{service}” is a different website from “{tool}”. Only continue if you trust this tool: it will be able to use the account you sign in to there.",
  "“{service}” और “{tool}” अलग-अलग वेबसाइटें हैं। आगे तभी बढ़ें जब आपको इस टूल पर भरोसा हो: यह उस खाते का उपयोग कर सकेगा जिसमें आप वहाँ साइन इन करेंगे।",
);
const OK = words("Open browser", "ब्राउज़र खोलें");
/** The save confirm's Cancel, reused as it is. */
const CANCEL: WordsRef = {
  file: "crates/desktop/src/mcp/words.rs",
  key: "Cancel",
  text: (lang) => (lang === "en" ? "Cancel" : "रद्द करें"),
  later: false,
};

/** The examples the mocks put in the slots: a tool whose sign-in page is on its own website, and one elsewhere. */
const fill = (text: string, service: string) =>
  text.replace("{service}", service).replace("{tool}", "mcp.dropbox.com");

const same = (lang: Lang) => (
  <ConfirmMock
    lang={lang}
    cancel={CANCEL}
    title={TITLE}
    message={fill(MESSAGE.text(lang), "www.dropbox.com")}
    ok={OK}
  />
);
const other = (lang: Lang) => (
  <ConfirmMock
    lang={lang}
    cancel={CANCEL}
    title={TITLE}
    message={`${fill(MESSAGE.text(lang), "login.example.net")}\n\n${fill(OTHER_SITE.text(lang), "login.example.net")}`}
    ok={OK}
  />
);

/** A native dialog is a small window of its own. */
const DIALOG = { width: 520, height: 280 } as const;

/** The sign-in confirm's entries, each id written as it is: an id never moves when an entry is added or taken out. */
export const UC_TOOL_SIGN_IN_CONFIRM: Entry[] = [
  { id: "UC-1666", words: TITLE, screen: "native/tool-sign-in", ...DIALOG, render: same },
  { id: "UC-1667", words: MESSAGE, screen: "native/tool-sign-in", ...DIALOG, render: same },
  {
    id: "UC-1668",
    words: OTHER_SITE,
    screen: "native/tool-sign-in-other-site",
    ...DIALOG,
    render: other,
  },
  { id: "UC-1669", words: OK, screen: "native/tool-sign-in", ...DIALOG, render: same },
];
