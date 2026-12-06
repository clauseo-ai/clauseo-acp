// The real app on Windows under Playwright. The e2e build (`--features e2e`) opens WebView2's
// DevTools port on a port the browser picks, which it writes to `EBWebView/DevToolsActivePort` in
// its data folder; the fixture starts the app with a WebView2 data folder, reads the port from
// that file, attaches with `connectOverCDP`, hands the test the app's page, then closes the
// connection, ends the app's whole process tree by its PID and deletes the folders.
//
// The WebView2 data folder (`WEBVIEW2_USER_DATA_FOLDER`, the profile) is new for every launch by
// default, as on a user's first launch. A spec that measures a later launch of the installed app
// sets `test.use({ profile: "warm" })`: the worker's first launch makes one profile and every
// later launch reuses it (scratch.ts, `Profile`; #173 found 0.8 to 0.9 s of a fresh profile's
// start in WebView2's first request). Before each reuse the fixture waits until no browser holds
// the profile and deletes the last launch's port file, so it never attaches to a stale port.
//
// Every launch runs on the test's scratch folders (scratch.ts): `CLAUSEO_DATA_DIR` is a new data
// folder, never the real one, and `E2E_MATTER_DIR` the matter folder. A spec picks fake_agent's
// scenario, its extra arguments, the other agents and the matter's files with
// `test.use({ scenario, agentArgs, otherAgents, matterFiles, fakeSignIn, fakeInstall })`; `apps`
// starts and stops more launches on the same folders (the restart spec).
//
//   E2E_APP           path to the e2e build of clauseo-desktop.exe (required)
//   E2E_FAKE_AGENT    path to fake_agent.exe (default: beside E2E_APP; needed with a scenario)
//   E2E_DISABLE_GPU   `1` runs the webview with --disable-gpu; the app reads it too
//   E2E_KEEP_SCRATCH  `1` keeps the scratch folders and prints where they are
//   E2E_RESULTS       JSON file control.spec.ts writes its numbers to (required by that spec)
//
// A local run on Windows, after `pnpm -C ui tauri build --no-bundle --features e2e --target <t>`
// and `cargo build --release -p clauseo-fake_agent --target <t>`:
//   E2E_APP=<repo>/target/<t>/release/clauseo-desktop.exe E2E_RESULTS=<tmp>/results.json pnpm -C ui/e2e test

import { execFile, spawn, type ChildProcess } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import { chromium, test as base, type Browser, type Page } from "@playwright/test";
import { closeWindow } from "./close.ts";
import { webviewHolders } from "./holders.ts";
import {
  fakeAgentPath,
  launchProfile,
  makeScratch,
  portFile,
  readyReusedProfile,
  removeScratch,
  retryWarmUp,
  scratchEnv,
  warmProfile,
  type FakeSignIn,
  type Profile,
  type RemovableWarmProfile,
  type Scratch,
} from "./scratch.ts";
import { withWordLock, type WordLock } from "./word-hold.ts";

/** The time from starting the app to having its page: the port file, connecting, the page. */
const SETUP_TIMEOUT_MS = 60_000;
/** How long `taskkill` may take. */
const KILL_TIMEOUT_MS = 30_000;
/**
 * How long the app may take to exit after WM_CLOSE. The e2e build exits right after the host
 * stops, well under a second; the rest is headroom for a slow runner.
 */
const CLOSE_TIMEOUT_MS = 15_000;
/** The pause between two tries while WebView2 writes its port file, listens or opens its page. */
const RETRY_MS = 200;

/** How the webview runs, from `E2E_DISABLE_GPU`. */
export type Mode = "normal" | "disable-gpu";

/** The running app, as the test sees it. */
export interface App {
  /** The page of the app's one window. */
  page: Page;
  /** The CDP connection to the app's WebView2. */
  browser: Browser;
  /** The DevTools port, from `DevToolsActivePort`. */
  port: number;
  mode: Mode;
  /** The app's PID: the root of its process tree, WebView2's processes included. */
  pid: number;
  /** `performance.now()` just before the app was started. */
  startedAt: number;
  /** `performance.now()` once the CDP connection to its webview was made. */
  connectedAt: number;
  /** The temporary WebView2 data folder (`WEBVIEW2_USER_DATA_FOLDER`). */
  userDataFolder: string;
  /** `fresh`: the folder is new for this launch; `warm`: one folder per worker, reused. */
  profile: Profile;
  /** Which launch on `userDataFolder`: 1 when it was new, above 1 when an earlier launch left it. */
  profileLaunch: number;
  /** Which launch on this test's folders: 1 for the first. */
  launch: number;
}

/** How a launch ends: its window asked to close (as a user would), or its tree killed. */
export type Stop = "close" | "kill";

/** Launches of the app on one test's scratch folders. */
export interface Apps {
  scratch: Scratch;
  /**
   * Starts the app once more on the same data and matter folders, with a new WebView2 folder (or,
   * with `profile: "warm"`, the worker's reused one).
   */
  start(): Promise<App>;
  /**
   * Ends a launch and waits for it to exit. `close` posts WM_CLOSE to the app's window (close.ts)
   * so the app shuts down as it does for a user; if that fails or the app has not exited within
   * CLOSE_TIMEOUT_MS, it kills the tree and puts an error annotation on the run.
   */
  stop(app: App, how?: Stop): Promise<void>;
}

function appPath(): string {
  const path = process.env["E2E_APP"];
  if (path === undefined || path === "") {
    throw new Error("E2E_APP is not set; set it to the e2e build of clauseo-desktop.exe");
  }
  return path;
}

function mode(): Mode {
  return process.env["E2E_DISABLE_GPU"] === "1" ? "disable-gpu" : "normal";
}

/** The milliseconds left before `deadline`; throws, naming `step`, once it has passed. */
function remaining(deadline: number, step: string): number {
  const left = deadline - performance.now();
  if (left <= 0) {
    throw new Error(`${step} did not finish within the ${SETUP_TIMEOUT_MS} ms setup time`);
  }
  return left;
}

/** The names in `folder`, for an error message. */
function entries(folder: string): string {
  try {
    return readdirSync(folder).join(", ") || "nothing";
  } catch (error) {
    return `nothing readable (${String(error)})`;
  }
}

/**
 * The port from the first line of `<userDataFolder>/EBWebView/DevToolsActivePort`, which WebView2
 * writes once it listens on the port that `--remote-debugging-port=0` let it pick. The file is never
 * left from an earlier launch: the folder is new, or `readyReusedProfile` deleted it before the
 * app started. Rejects if the app does not start, exits, or writes no file within the setup time.
 */
async function readPort(
  child: ChildProcess,
  userDataFolder: string,
  deadline: number,
): Promise<number> {
  const file = portFile(userDataFolder);
  let failure: Error | undefined;
  const onError = (error: Error): void => {
    failure = new Error(`the app did not start: ${appPath()}`, { cause: error });
  };
  const onExit = (code: number | null): void => {
    failure ??= new Error(`the app exited with ${String(code)} before WebView2 wrote ${file}`);
  };
  child.once("error", onError);
  child.once("exit", onExit);
  try {
    for (;;) {
      if (failure !== undefined) {
        throw failure;
      }
      const port = portIn(file);
      if (port !== undefined) {
        return port;
      }
      if (performance.now() + RETRY_MS > deadline) {
        throw new Error(
          `WebView2 wrote no port to ${file} within the ${SETUP_TIMEOUT_MS} ms setup time;` +
            ` EBWebView holds: ${entries(join(userDataFolder, "EBWebView"))}`,
        );
      }
      await wait(RETRY_MS);
    }
  } finally {
    // The "error" handler stays: a ChildProcess "error" with no handler would end the worker.
    child.off("exit", onExit);
  }
}

/**
 * The read errors that mean "not yet": ENOENT before WebView2 creates the file, EBUSY while it
 * holds the file open to write it (seen on windows-2025, run 41168327806).
 */
const NOT_YET = new Set(["ENOENT", "EBUSY"]);

/** The port on the first line of `file`, or undefined while the file is missing or being written. */
function portIn(file: string): number | undefined {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (NOT_YET.has((error as NodeJS.ErrnoException).code ?? "")) {
      return undefined;
    }
    throw error;
  }
  // The line ends with a newline once the port is whole; a file caught mid-write waits a round.
  const match = /^(\d+)\r?\n/.exec(text);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** Connects to WebView2 on `port`, retrying while it opens the port. */
async function connect(port: number, deadline: number): Promise<Browser> {
  for (;;) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
        timeout: remaining(deadline, "connecting over CDP"),
      });
    } catch (error) {
      if (performance.now() + RETRY_MS > deadline) {
        throw new Error(
          `connecting over CDP to port ${port} did not finish within the setup time`,
          {
            cause: error,
          },
        );
      }
      await wait(RETRY_MS);
    }
  }
}

/** The first page of the first context: the app's window, once WebView2 has created it. */
async function firstPage(browser: Browser, deadline: number): Promise<Page> {
  for (;;) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page !== undefined) {
      return page;
    }
    remaining(deadline, "waiting for the app's page");
    await wait(RETRY_MS);
  }
}

/**
 * The pages of the app's windows whose URL path ends with `page` (`"settings.html"`), across every
 * CDP context: each Tauri window is a page of the one WebView2 browser.
 */
export function pagesAt(app: App, page: string): Page[] {
  return app.browser
    .contexts()
    .flatMap((context) => context.pages())
    .filter((p) => {
      try {
        return new URL(p.url()).pathname.endsWith(`/${page}`);
      } catch {
        return false;
      }
    });
}

/**
 * The page of another window of the app, once WebView2 has opened it: the first page whose URL
 * path ends with `page` (the settings window's `"settings.html"`). Rejects after `timeoutMs`.
 */
export async function windowAt(app: App, page: string, timeoutMs = 15_000): Promise<Page> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const found = pagesAt(app, page)[0];
    if (found !== undefined) {
      await found.waitForLoadState("domcontentloaded");
      return found;
    }
    if (performance.now() + RETRY_MS > deadline) {
      throw new Error(`no window at ${page} opened within ${timeoutMs} ms`);
    }
    await wait(RETRY_MS);
  }
}

/** Ends the process tree rooted at `pid`, by PID only. */
async function killTree(pid: number): Promise<void> {
  await promisify(execFile)("taskkill", ["/pid", String(pid), "/T", "/F"], {
    timeout: KILL_TIMEOUT_MS,
  });
}

/** Runs every step, even after one fails, then throws what failed. */
async function cleanUp(steps: readonly (() => unknown)[]): Promise<void> {
  const errors: unknown[] = [];
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, "cleaning up after the app failed");
  }
}

/** Whether `child` exits within `ms`. */
async function exited(child: ChildProcess, ms: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return true;
  }
  return await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      child.off("exit", onExit);
      resolve(false);
    }, ms);
    const onExit = (): void => {
      clearTimeout(timer);
      resolve(true);
    };
    child.once("exit", onExit);
  });
}

/** A launch the fixture owns, with what it needs to end it. */
interface Launched {
  app: App | undefined;
  child: ChildProcess;
  browser: Browser | undefined;
}

/**
 * The warm-up launch (the first on the worker's warm profile) failing to start: no port, no CDP
 * connection or no page. `launched` is still in the fixture's set, for the retry to end.
 */
class WarmUpSetupError extends Error {
  constructor(
    readonly launched: Launched,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "WarmUpSetupError";
  }
}

/**
 * Starts the app on `scratch` as launch number `n`, on a `profile` WebView2 data folder. The
 * warm-up launch gets one retry on a setup failure (#192's CDP connect timeout): its tree is
 * killed, the warm profile removed and reset, a warning printed, and the launch made again as
 * launch 1 on a new profile. Fresh launches and the measured warm launches (2 and on, whose numbers
 * must come from the profile the warm-up made) fail on the first setup error.
 */
async function launch(
  scratch: Scratch,
  n: number,
  owned: Set<Launched>,
  profile: Profile,
  warm: RemovableWarmProfile,
): Promise<App> {
  return await retryWarmUp(
    () => launchOnce(scratch, n, owned, profile, warm),
    (error) => error instanceof WarmUpSetupError,
    async (error) => {
      const { launched } = error as WarmUpSetupError;
      owned.delete(launched);
      await end(launched, "kill");
      // Waits for the browser's lock to go, then deletes the folder; the next launch makes another.
      await warm.reset((message) => {
        process.stdout.write(`::warning title=Warm profile left on disk::${message}\n`);
      });
    },
    (message) => {
      process.stdout.write(`::warning title=App launch retried::${message}\n`);
    },
  );
}

/** One try at {@link launch}. */
async function launchOnce(
  scratch: Scratch,
  n: number,
  owned: Set<Launched>,
  profile: Profile,
  warm: RemovableWarmProfile,
): Promise<App> {
  const chosen = launchProfile(profile, scratch, n, warm);
  const userDataFolder = chosen.folder;
  if (chosen.launch > 1) {
    // Before startedAt: the wait is the launch before's exit, not this launch's start-up.
    await readyReusedProfile(userDataFolder);
  }
  const startedAt = performance.now();
  const deadline = startedAt + SETUP_TIMEOUT_MS;
  const child = spawn(appPath(), [], {
    env: { ...process.env, ...scratchEnv(scratch), WEBVIEW2_USER_DATA_FOLDER: userDataFolder },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const launched: Launched = { app: undefined, child, browser: undefined };
  owned.add(launched);
  // Each line the app prints goes on to the test log with a prefix, so the pipe never fills.
  createInterface({ input: child.stdout }).on("line", (line) => {
    process.stdout.write(`[app ${n}] ${line}\n`);
  });
  const warmUp = chosen.profile === "warm" && chosen.launch === 1;
  let port: number;
  let pid: number | undefined;
  let connectedAt: number;
  let page: Page;
  try {
    port = await readPort(child, userDataFolder, deadline);
    pid = child.pid;
    if (pid === undefined) {
      throw new Error(`the app has no PID: ${appPath()}`);
    }
    launched.browser = await connect(port, deadline);
    connectedAt = performance.now();
    page = await firstPage(launched.browser, deadline);
  } catch (error) {
    throw warmUp ? new WarmUpSetupError(launched, error) : error;
  }
  launched.app = {
    page,
    browser: launched.browser,
    port,
    mode: mode(),
    pid,
    startedAt,
    connectedAt,
    userDataFolder,
    profile: chosen.profile,
    profileLaunch: chosen.launch,
    launch: n,
  };
  return launched.app;
}

/** Ends `launched`: disconnects, then closes or kills, and waits for the exit. */
async function end(launched: Launched, how: Stop): Promise<void> {
  const { child } = launched;
  await cleanUp([
    () => launched.browser?.close(),
    async () => {
      if (child.pid === undefined || (await exited(child, 0))) {
        return;
      }
      if (how === "close") {
        // WM_CLOSE posted to the app's window (close.ts); taskkill without /F cannot, in session 0.
        const start = performance.now();
        let why: string;
        try {
          await closeWindow(child.pid);
          if (await exited(child, CLOSE_TIMEOUT_MS)) {
            process.stdout.write(
              `[app] exited ${Math.round(performance.now() - start)} ms after WM_CLOSE\n`,
            );
            return;
          }
          why = `the app did not exit within ${CLOSE_TIMEOUT_MS} ms of WM_CLOSE`;
        } catch (error) {
          why = `closing the app's window failed: ${error instanceof Error ? error.message : String(error)}`;
        }
        // The test goes on with the kill, but the run shows that the graceful close did not work.
        const message = `${why}; killed it instead`;
        base.info().annotations.push({ type: "close-fallback", description: message });
        process.stdout.write(
          `::error title=Close fell back to kill::${message.replace(/\r?\n/g, " ")}\n`,
        );
      }
      await killTree(child.pid);
      await exited(child, KILL_TIMEOUT_MS);
    },
  ]);
}

/** Options a spec sets with `test.use`. */
export interface AppOptions {
  /** The fake_agent scenario `agents.claude-acp` plays, or null for none (smoke, control). */
  scenario: string | null;
  /** The matter folder's files at the start, `/`-separated relative path to content. */
  matterFiles: Readonly<Record<string, string | Uint8Array>>;
  /** More fake_agent arguments after the scenario (the scoreboard's `--pace-ms 5`). */
  agentArgs: readonly string[];
  /** More agents, with a scenario only: agent id (`codex-acp`) to the scenario it plays. */
  otherAgents: Readonly<Record<string, string>>;
  /** True starts desktop's agents as on a first run, not installed and signed out (scratch.ts). */
  firstRun: boolean;
  /** Agents whose sign-in the e2e build scripts (`E2E_FAKE_SIGNIN`): `ok` or `fail`. */
  fakeSignIn: Readonly<Record<string, FakeSignIn>>;
  /** Agents whose install the e2e build scripts (`E2E_FAKE_INSTALL`): missing, ready on a press. */
  fakeInstall: readonly string[];
  /**
   * The WebView2 profile of each launch: `fresh` (the default) a new one, as on a first launch;
   * `warm` the worker's one, reused, as on a later launch (the scoreboard's warm start).
   */
  profile: Profile;
}

export const test = base.extend<
  AppOptions & { scratch: Scratch; apps: Apps; app: App; wordLock: WordLock },
  { warmProfile: RemovableWarmProfile }
>({
  scenario: [null, { option: true }],
  matterFiles: [{}, { option: true }],
  agentArgs: [[], { option: true }],
  otherAgents: [{}, { option: true }],
  firstRun: [false, { option: true }],
  fakeSignIn: [{}, { option: true }],
  fakeInstall: [[], { option: true }],
  profile: ["fresh", { option: true }],

  // One per worker, so it outlives each test's scratch folders; made only when a warm launch asks.
  warmProfile: [
    async ({}, use) => {
      const warm = warmProfile();
      try {
        await use(warm);
      } finally {
        if (process.env["E2E_KEEP_SCRATCH"] === "1") {
          if (warm.launches > 0) {
            process.stdout.write(`warm WebView2 profile kept in ${warm.folder()}\n`);
          }
        } else {
          // Waits for the last browser to let go; warns instead of failing, so the run's results
          // (already written) still upload.
          await warm.remove((message) => {
            process.stdout.write(`::warning title=Warm profile left on disk::${message}\n`);
          });
        }
      }
    },
    { scope: "worker" },
  ],

  scratch: async (
    { scenario, matterFiles, agentArgs, otherAgents, firstRun, fakeSignIn, fakeInstall },
    use,
  ) => {
    const options = {
      scenario,
      matterFiles,
      agentArgs,
      otherAgents,
      firstRun,
      fakeSignIn,
      fakeInstall,
    };
    const scratch = makeScratch(options, () =>
      fakeAgentPath(process.env, appPath(), process.platform === "win32"),
    );
    try {
      await use(scratch);
    } finally {
      if (process.env["E2E_KEEP_SCRATCH"] === "1") {
        process.stdout.write(`scratch folders kept in ${scratch.root}\n`);
      } else {
        // WebView2's processes can outlive the app under load: removeScratch waits for them, then
        // kills them, and the run shows each time it had to.
        await removeScratch(scratch, {
          holders: webviewHolders,
          warn: (message) => {
            process.stdout.write(
              `::warning title=WebView2 outlived the app::${message.replace(/\r?\n/g, " ")}\n`,
            );
          },
        });
      }
    }
  },

  apps: async ({ scratch, profile, warmProfile: warm }, use) => {
    const owned = new Set<Launched>();
    let launches = 0;
    const apps: Apps = {
      scratch,
      start: async () => {
        launches += 1;
        return await launch(scratch, launches, owned, profile, warm);
      },
      stop: async (app, how = "kill") => {
        const launched = [...owned].find((entry) => entry.app === app);
        if (launched === undefined) {
          throw new Error(`launch ${app.launch} is not running`);
        }
        owned.delete(launched);
        await end(launched, how);
      },
    };
    try {
      await use(apps);
    } finally {
      await cleanUp([...owned].map((launched) => () => end(launched, "kill")));
    }
  },

  app: async ({ apps }, use) => {
    await use(await apps.start());
  },

  // Depends on scratch, so it is torn down first: no document is still held when the folders go.
  wordLock: async ({ scratch }, use) => {
    await withWordLock(scratch.matterDir, use);
  },
});
