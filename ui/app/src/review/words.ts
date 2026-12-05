// Where a registered string lives: its words file and English key, and its current text in either language, looked
// up from that file, so the page and the gate always compare against what the app shows.
// the Hindi words in at once, as the app has them once its lazy chunk lands: each ref reads its Hindi when made
import "@clauseo/components/lib/words-hi.ts";
import type { Lang } from "@clauseo/components/lib/display.ts";
import {
  errorSentence,
  type ErrorKey,
  type MARK_KEYS,
} from "@clauseo/components/lib/words-errors.ts";
import { errorHindi } from "@clauseo/components/lib/words-errors.hi.ts";
import { fw, type FindKey } from "@clauseo/components/lib/words-find.ts";
import { fr, type FolderKey } from "@clauseo/components/lib/words-folder.ts";
import { frc, type FolderCardKey } from "@clauseo/components/lib/words-folder-card.ts";
import { tw, type TriageKey } from "@clauseo/components/lib/words-triage.ts";
import { twl, type TriageLateKey } from "@clauseo/components/lib/words-triage-late.ts";
import { frame, type FrameKey } from "@clauseo/components/lib/words-frame.ts";
import { lim, type LimitKey } from "@clauseo/components/lib/words-limits.ts";
import { limThread, type LimitThreadKey } from "@clauseo/components/lib/words-limits-thread.ts";
import { pc, type PlanCardKey } from "@clauseo/components/lib/words-plan-card.ts";
import { mf, type MatterFormKey } from "@clauseo/components/lib/words-matter-form.ts";
import { mt, type MatterKey } from "@clauseo/components/lib/words-matters.ts";
import { pw, type ProtectionKey } from "@clauseo/components/lib/words-protection.ts";
import { tbt, type ToolbarKey } from "@clauseo/components/lib/words-toolbar.ts";
import { fl, type FirstLaunchKey } from "@clauseo/components/lib/words-first-launch.ts";
import { rt, type RoomKey } from "@clauseo/components/lib/words-room.ts";
import { roomHindi } from "@clauseo/components/lib/words-room.hi.ts";
import { rdt, type ReaderKey } from "@clauseo/components/lib/words-reader.ts";
import { pw as previewSay, type PreviewKey } from "@clauseo/components/lib/words-preview.ts";
import { refusal, type RefusalKey } from "@clauseo/components/lib/words-refusals.ts";
import { brk, type BreakKey } from "@clauseo/components/lib/words-breaks.ts";
import { dw, type DocxKey } from "@clauseo/components/lib/words-docx.ts";
import { st, type SettingsKey } from "@clauseo/components/lib/words-settings.ts";
import { startup, type StartupKey } from "@clauseo/components/lib/words-startup.ts";
import { steps, type StepKey } from "@clauseo/components/lib/words-steps.ts";
import { stepLive, type StepLiveKey } from "@clauseo/components/lib/words-steps-live.ts";
import { th, type ThreadKey } from "@clauseo/components/lib/words-thread.ts";
import { ui, type UiKey } from "@clauseo/components/lib/words-ui.ts";
import { vt, type VersionKey } from "@clauseo/components/lib/words-versions.ts";
import { t, type Key } from "@clauseo/components/lib/words.ts";

export type WordsRef = {
  /** The words file, under ui/components/src/; from the repo root for words the webview doesn't draw (H11's). */
  file: string;
  /** The English key in it. */
  key: string;
  /** The string's current text, its slots as written. */
  text: (lang: Lang) => string;
  /** The words file holds null Hindi for it (hi: later): the Hindi interface shows the English, and the approval
   * covers the English alone. */
  later: boolean;
};

export const shared = (key: Key): WordsRef => ({
  file: "lib/words.ts",
  key,
  text: (lang) => t(lang, key),
  later: t.hi[key] === null,
});

export const frameWords = (key: FrameKey): WordsRef => ({
  file: "lib/words-frame.ts",
  key,
  text: (lang) => frame(lang, key),
  later: frame.hi[key] === null,
});

export const findWords = (key: FindKey): WordsRef => ({
  file: "lib/words-find.ts",
  key,
  text: (lang) => fw(lang, key),
  later: fw.hi[key] === null,
});

/** A string of snooze and Done drawn with the rail (words-triage.ts, U16b). */
export const triageWords = (key: TriageKey): WordsRef => ({
  file: "lib/words-triage.ts",
  key,
  text: (lang) => tw(lang, key),
  later: tw.hi[key] === null,
});

/** A string of snooze and Done that opens later (words-triage-late.ts, U16b). */
export const triageLateWords = (key: TriageLateKey): WordsRef => ({
  file: "lib/words-triage-late.ts",
  key,
  text: (lang) => twl(lang, key),
  later: twl.hi[key] === null,
});

export const roomWords = (key: RoomKey): WordsRef => ({
  file: "lib/words-room.ts",
  key,
  text: (lang) => rt(lang, key),
  later: roomHindi[key] === null,
});

export const threadWords = (key: ThreadKey): WordsRef => ({
  file: "lib/words-thread.ts",
  key,
  text: (lang) => th(lang, key),
  later: th.hi[key] === null,
});

export const matterWords = (key: MatterKey): WordsRef => ({
  file: "lib/words-matters.ts",
  key,
  text: (lang) => mt(lang, key),
  later: mt.hi[key] === null,
});

export const limitWords = (key: LimitKey): WordsRef => ({
  file: "lib/words-limits.ts",
  key,
  text: (lang) => lim(lang, key),
  later: lim.hi[key] === null,
});

/** A string of the limit the open thread brings (words-limits-thread.ts): the stop, the composer's warning. */
export const limitThreadWords = (key: LimitThreadKey): WordsRef => ({
  file: "lib/words-limits-thread.ts",
  key,
  text: (lang) => limThread(lang, key),
  later: limThread.hi[key] === null,
});

/** A string of a settled step group (words-steps.ts). */
export const stepWords = (key: StepKey): WordsRef => ({
  file: "lib/words-steps.ts",
  key,
  text: (lang) => steps(lang, key),
  later: steps.hi[key] === null,
});

/** A sentence of the step in hand (words-steps-live.ts). */
export const stepLiveWords = (key: StepLiveKey): WordsRef => ({
  file: "lib/words-steps-live.ts",
  key,
  text: (lang) => stepLive(lang, key),
  later: stepLive.hi[key] === null,
});

/** A string of the plan's card (words-plan-card.ts). */
export const planCardWords = (key: PlanCardKey): WordsRef => ({
  file: "lib/words-plan-card.ts",
  key,
  text: (lang) => pc(lang, key),
  later: pc.hi[key] === null,
});

/** An error sentence of words-errors.ts. The one sentence it shares with words-thread.ts is that file's, and is
 * registered through threadWords; the Word blackline's are words-versions.ts's (MARK_KEYS), registered through
 * versionWords. */
export const errorWords = (
  key: Exclude<ErrorKey, ThreadKey | (typeof MARK_KEYS)[number]>,
): WordsRef => ({
  file: "lib/words-errors.ts",
  key,
  text: (lang) => errorSentence(lang, key),
  later: errorHindi[key] === null,
});

export const matterFormWords = (key: MatterFormKey): WordsRef => ({
  file: "lib/words-matter-form.ts",
  key,
  text: (lang) => mf(lang, key),
  later: mf.hi[key] === null,
});

export const uiWords = (key: UiKey): WordsRef => ({
  file: "lib/words-ui.ts",
  key,
  text: (lang) => ui(lang, key),
  later: ui.hi[key] === null,
});

/** The line under a step's row that Claude's own checks refused (words-refusals.ts). */
export const refusalLineWords = (key: RefusalKey): WordsRef => ({
  file: "lib/words-refusals.ts",
  key,
  text: (lang) => refusal(lang, key),
  later: refusal.hi[key] === null,
});

/** A string of the document previews (words-preview.ts): a document's tab, the PDF view's bar, find and lines. */
export const previewWords = (key: PreviewKey): WordsRef => ({
  file: "lib/words-preview.ts",
  key,
  text: (lang) => previewSay(lang, key),
  later: previewSay.hi[key] === null,
});

/** A string of the Word preview (words-docx.ts): its bar, Find, the review bar and its lines. */
export const docxWords = (key: DocxKey): WordsRef => ({
  file: "lib/words-docx.ts",
  key,
  text: (lang) => dw(lang, key),
  later: dw.hi[key] === null,
});

/** A string of the judgment reader and Word's lines (words-reader.ts), such as Open in Word. */
export const readerWords = (key: ReaderKey): WordsRef => ({
  file: "lib/words-reader.ts",
  key,
  text: (lang) => rdt(lang, key),
  later: rdt.hi[key] === null,
});

export const versionWords = (key: VersionKey): WordsRef => ({
  file: "lib/words-versions.ts",
  key,
  text: (lang) => vt(lang, key),
  later: vt.hi[key] === null,
});

export const startupWords = (key: StartupKey): WordsRef => ({
  file: "lib/words-startup.ts",
  key,
  text: (lang) => startup(lang, key),
  later: startup.hi[key] === null,
});

export const breakWords = (key: BreakKey): WordsRef => ({
  file: "lib/words-breaks.ts",
  key,
  text: (lang) => brk(lang, key),
  later: brk.hi[key] === null,
});

export const settingsWords = (key: SettingsKey): WordsRef => ({
  file: "lib/words-settings.ts",
  key,
  text: (lang) => st(lang, key),
  later: st.hi[key] === null,
});

export const folderWords = (key: FolderKey): WordsRef => ({
  file: "lib/words-folder.ts",
  key,
  text: (lang) => fr(lang, key),
  later: fr.hi[key] === null,
});

export const folderCardWords = (key: FolderCardKey): WordsRef => ({
  file: "lib/words-folder-card.ts",
  key,
  text: (lang) => frc(lang, key),
  later: frc.hi[key] === null,
});

export const protectionWords = (key: ProtectionKey): WordsRef => ({
  file: "lib/words-protection.ts",
  key,
  text: (lang) => pw(lang, key),
  later: pw.hi[key] === null,
});

export const toolbarWords = (key: ToolbarKey): WordsRef => ({
  file: "lib/words-toolbar.ts",
  key,
  text: (lang) => tbt(lang, key),
  later: tbt.hi[key] === null,
});

export const firstLaunchWords = (key: FirstLaunchKey): WordsRef => ({
  file: "lib/words-first-launch.ts",
  key,
  text: (lang) => fl(lang, key),
  later: fl.hi[key] === null,
});
