// What Settings › Web and views' Browser row says under its switch (run 2), the one place the app says why the agent can't
// browse: from the window's browser state (store/browser-state.ts) and the platform. In order: the download of
// Clauseo's own browser on a Mac (its share or its check; the first use waits for it), then the firm's policy as the
// host last found it (`browser_availability`: blocked, a policy Clauseo couldn't read, Windows' per-user Chrome), then
// why the last download failed, then the browser not installed, then, after this window's Try again found nothing blocking, that the next
// conversation has it. `retry`: the row offers Try again, which re-reads the firm's policy; `checking`: one runs. Null:
// the row's own helper. The words are words-settings.ts keys; the English of the reasons' lines was approved before for
// the room's tool line (UET-45, UET-47, UET-50, UC-550, UC-552, UC-553), retired in run 2.
import type { Platform } from "@clauseo/components/lib/display.ts";
import type { SettingsKey } from "@clauseo/components/lib/words-settings.ts";
import type { BrowserState } from "../../store/browser-state.ts";

export type BrowserNote = {
  key: SettingsKey;
  n?: number;
  retry: boolean;
  checking: boolean;
};

/** The download's share, never 100 before its check. */
const share = (bytes: number, total: number) =>
  total > 0 ? Math.min(99, Math.floor((bytes * 100) / total)) : 0;

/** The Browser row's note for `state` on `platform`, or null for its own helper. */
export function browserNote(state: BrowserState, platform: Platform): BrowserNote | null {
  const checking = state.policy === "checking";
  const note = (key: SettingsKey, retry = false, n?: number): BrowserNote => ({
    key,
    retry,
    checking,
    ...(n === undefined ? {} : { n }),
  });
  const { install, reason } = state;
  if (install === "unpacking") return note("Checking Clauseo's own browser.");
  if (install !== null && install !== "done" && "downloading" in install) {
    const { bytes, total } = install.downloading;
    return note(
      "Getting the browser: {n}%. It'll be ready for your next conversation.",
      false,
      share(bytes, total),
    );
  }
  const windows = platform === "windows";
  switch (reason) {
    case "browser_blocked_by_policy":
      return note(
        windows
          ? "Your firm's settings don't let apps control Microsoft Edge or Google Chrome. Ask your firm's IT to allow this for Clauseo, then start a new conversation."
          : "A Chrome or Edge policy on this computer doesn't let apps control the browser, so Clauseo can't use one for you.",
        true,
      );
    case "browser_blocked_edge":
      return note(
        "Your firm's settings don't let apps control Microsoft Edge. Ask your firm's IT to allow this for Clauseo, then start a new conversation.",
        true,
      );
    case "browser_blocked_chrome":
      return note(
        "Your firm's settings don't let apps control Google Chrome. Ask your firm's IT to allow this for Clauseo, then start a new conversation.",
        true,
      );
    case "browser_per_user_chrome_only":
      return note(
        "Clauseo can't use a copy of Google Chrome installed just for you. Install Microsoft Edge, or ask your firm's IT to install Google Chrome for everyone on this computer. Then start a new conversation.",
      );
    case "browser_policy_unreadable":
      return note(
        "Clauseo couldn't check this computer's browser settings, so it won't use a browser for now. It checks again the next time it needs one.",
        true,
      );
    default:
      break;
  }
  // an earlier download's failure, once no policy keeps the browser off (a held download sends no new state)
  if (install !== null && install !== "done" && install.failed.code !== "cancelled")
    return note(
      install.failed.code === "disk_space"
        ? "Not enough space on this computer for Clauseo's own browser. Clauseo tries again when it next starts."
        : "Clauseo's own browser didn't download. Clauseo tries again when it next starts.",
    );
  if (reason === "browser_not_installed")
    return note(
      windows
        ? "Install Google Chrome or Microsoft Edge, then start a new conversation."
        : "Clauseo's own browser isn't ready. Clauseo tries again when it next starts.",
    );
  if (state.pressed && state.policy === "clear")
    return note("The browser comes with your next conversation.");
  return null;
}
