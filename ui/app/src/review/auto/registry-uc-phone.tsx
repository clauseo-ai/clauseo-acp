// Settings › Phone (settings/sections/phone.tsx), a coming-soon page: each of its lines in the real settings window over
// FakeTransport, open at Phone, at the window's size. The section's name and its side note show on the side; the rest
// in the pane. Ids PHONE-nn, apart from the UC run's numbers, so a branch adding UC ids beside this one never clashes.
import { ph, type PhoneKey } from "@clauseo/components/lib/words-phone.ts";
import type { Entry } from "../entry.ts";
import { SettingsOver } from "../states-settings.tsx";
import type { WordsRef } from "../words.ts";

/** The settings window, 960 by 700 (DESIGN.md), as the other settings entries take it. */
const WINDOW = { width: 960, height: 700 } as const;

const phoneWords = (key: PhoneKey): WordsRef => ({
  file: "lib/words-phone.ts",
  key,
  text: (lang) => ph(lang, key),
  later: ph.hi[key] === null,
});

const e = (id: string, key: PhoneKey): Entry => ({
  id,
  words: phoneWords(key),
  screen: "settings/phone",
  ...WINDOW,
  render: (lang) => <SettingsOver section="phone" lang={lang} />,
});

const UC_PHONE: Entry[] = [
  e("PHONE-01", "Phone"),
  e("PHONE-02", "Coming soon"),
  e("PHONE-03", "Clauseo on your phone, when you're away from your desk."),
  e("PHONE-04", "Your phone"),
  e("PHONE-05", "This computer"),
  e(
    "PHONE-06",
    "Soon you'll be able to reach Clauseo from your phone: ask a question, follow the answer as it comes in, and read what Clauseo wrote.",
  ),
  e(
    "PHONE-07",
    "Your phone will talk to Clauseo on this computer. The work happens here, and your documents stay here.",
  ),
  e("PHONE-08", "There's nothing to set up yet. When it's ready, you'll connect your phone here."),
];
export default UC_PHONE;
