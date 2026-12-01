// The expired sign-in card (UD2, limits/signin), over a FakeTransport with the setup wire: one test per row of its
// table, the words, the button and the one command it sends; no command at all once signed in again; U10's line, not
// the card, when the queue isn't held; #537's queue_held_reason preferred when the host gives it; and the window split
// (only the six sign-in commands, no Plans module in the room).
// @vitest-environment happy-dom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";
import { afterEach, expect, test } from "vitest";
import {
  batch,
  event,
  header,
  reset,
  step,
  THREAD,
  upsert,
  userMessage,
} from "../../testing/stream-script.ts";
import { FakeTransport, type FakeHost } from "../../transport/fake-transport.ts";
import type { InstallProgress, SetupEvent, SignIn, ViewEntry } from "../../transport/protocol.ts";
import type { ErrorCode } from "../../transport/bindings.ts";
import { OnlineSource, fakeOnline } from "../../transport/online.ts";
import { createSetupStore } from "../../store/setup.ts";
import { Room } from "../room.tsx";
import { stubFonts } from "../thread/testing.ts";
import { connectRoom } from "../start.ts";
import { A, byId, CLAUDE, info, install, press, READY, settle, signIn } from "../first-run/rig.tsx";
import { roomCommand } from "./setup-commands.ts";

stubFonts();

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const STREAM = `thread:${THREAD}`;
const ASKED = userMessage(2, 1, "What does clause nine of the lease say about notice?");
const FAILED = step(3, { stop: "failed", failure: "agent.auth_required", ts: 3000 });
const AT = 5000;

type Options = {
  signIn: SignIn;
  held?: boolean;
  reason?: string;
  entries?: ViewEntry[];
  refuse?: string;
  /** Claude's install state; READY when left out. */
  install?: InstallProgress;
  /** The window's network, online or not (online.ts's source, a test's own). */
  online?: boolean;
};

/** The window's network for the mounted card, set by mount. */
let network = fakeOnline(false);

/** Matter A open on its one thread, the question held after a failed turn, the Claude plan's sign-in as given. */
async function mount(o: Options) {
  network = fakeOnline(o.online ?? false);
  const fake: FakeHost = {
    platform: "mac",
    query: async (query) => {
      if (query === "list_matters") return { matters: [A] };
      if (query === "get_settings") throw new Error("not scripted");
      if (typeof query === "object" && "list_threads" in query)
        return {
          threads: [{ thread: THREAD, matter: A.matter, agent: CLAUDE, status: "idle" }],
        };
      throw new Error(`not scripted: ${JSON.stringify(query)}`);
    },
    setup: {
      first: (): SetupEvent[] => [
        info(),
        install(CLAUDE, o.install ?? READY),
        signIn(CLAUDE, o.signIn),
      ],
      command: () => {
        if (o.refuse !== undefined) throw { code: o.refuse, message: "refused", retryable: false };
      },
    },
    subscribe: (stream) =>
      queueMicrotask(() => {
        const head = header("idle");
        if (o.held !== false) head.header!.queue_held = true;
        if (o.reason !== undefined) Object.assign(head.header!, { queue_held_reason: o.reason });
        transport.deliver(
          event(batch(1, [reset(o.entries ?? [ASKED, FAILED], head)], undefined, stream)),
        );
      }),
  };
  const transport: FakeTransport = new FakeTransport(fake);
  connectRoom(transport, { language: "en" });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <OnlineSource.Provider value={network}>
        <Room transport={transport} />
      </OnlineSource.Provider>,
    ),
  );
  await settle();
  return transport;
}

const card = () => byId("signin-expired");
const words = () => card()?.textContent ?? "";
const setupKinds = (t: FakeTransport) => t.setups().map((c) => Object.keys(c)[0]);
const SIX = [
  "start_sign_in",
  "use_different_account",
  "cancel_sign_in",
  "paste_sign_in_code",
  "use_device_code",
  "open_sign_in_page",
];
const play = async (t: FakeTransport, state: SignIn) => {
  await act(async () => t.setupEvent(signIn(CLAUDE, state)));
  await settle();
};

test("expired: the words, Sign in again sending start_sign_in, and the gate leaving the field", async () => {
  // the turn fails while the lawyer watches: U10's working line would stand; the card takes its place
  const t = await mount({
    signIn: { failed: { code: "agent.auth_required", at: AT } },
    entries: [ASKED],
    held: false,
  });
  const held = header("idle");
  held.header!.queue_held = true;
  await act(async () =>
    t.deliver(event(batch(2, [upsert(FAILED), upsert(held)], undefined, STREAM))),
  );
  await settle();
  expect(card()?.dataset["state"]).toBe("expired");
  expect(words()).toContain("Your Claude sign-in has expired. Your question is kept.");
  expect(words()).toContain(
    "Sign in again opens Claude's own sign-in in your browser. Only the sign-in repeats: this matter, its documents and your settings stay as they are.",
  );
  expect(byId("signin")).toBeNull();
  // the failed step's row keeps its words in the history; the working line under the field doesn't repeat them
  const generic = errorWords("en", "agent.auth_required", { kind: "claude", name: "Claude" });
  expect(document.body.textContent?.split(generic).length).toBe(2);
  await press(byId("signin-again"));
  expect(t.setups()).toEqual([{ start_sign_in: { agent: CLAUDE } }]);
});

test("waiting in the browser: the line, then UD1's panel; Cancel sends cancel_sign_in", async () => {
  const t = await mount({ signIn: { waiting: { since: AT, nudge: true } } });
  expect(card()?.dataset["state"]).toBe("waiting");
  expect(words()).toContain(
    "Finish signing in with your browser. Your question is asked once you're back.",
  );
  expect(words()).toContain("Didn't open?");
  await press(byId("signin-cancel"));
  expect(t.setups()).toEqual([{ cancel_sign_in: { agent: CLAUDE } }]);
});

test("signed in again: the line in each of its three forms, and the window sends nothing at all", async () => {
  const t = await mount({ signIn: { waiting: { since: AT, nudge: false } } });
  const before = t.calls.length;
  await play(t, {
    signed_in: { method: "plan", source: "own", at: AT, email: "r@m.in", plan: "Claude Max" },
  });
  expect(card()?.dataset["state"]).toBe("again");
  expect(words()).toMatch(/^Signed in again at .+ as r@m\.in, Claude Max\.$/);
  await play(t, { signed_in: { method: "plan", source: "own", at: AT, email: "r@m.in" } });
  expect(words()).toMatch(/^Signed in again at .+ as r@m\.in\.$/);
  await play(t, { signed_in: { method: "plan", source: "own", at: AT } });
  expect(words()).toMatch(/^Signed in again at [^ ]+ ?[ap]?m?\.$/);
  const after = t.calls.slice(before);
  expect(after.filter((c) => c.call === "setup")).toEqual([]);
  const kinds = after
    .filter((c) => c.call === "dispatch")
    .map((c) => Object.keys((c as { command: { command: object } }).command.command)[0]);
  for (const k of ["restart_agent", "send_prompt", "resume_queue"]) expect(kinds).not.toContain(k);
});

// the desktop keeps the earlier `at` when a recheck re-confirms the same account (#611), so a same-account sign-in is
// "signed in again" only when its at is later than the failed step's time (FAILED's ts, 3000)
const SAME = { method: "plan", source: "own", email: "r@m.in", plan: "Claude Max" } as const;
const EARLIER = 2000;

test("a same-account sign-in that repeats an earlier at, no later than the failure: the card stays expired", async () => {
  const t = await mount({ signIn: { signed_in: { ...SAME, at: EARLIER } } });
  expect(card()?.dataset["state"]).toBe("expired");
  await play(t, { signed_in: { ...SAME, at: EARLIER } });
  expect(card()?.dataset["state"]).toBe("expired");
  expect(words()).toContain("Your Claude sign-in has expired. Your question is kept.");
  expect(byId("signin-again")).not.toBeNull();
  expect(document.body.textContent).not.toContain("Signed in again");
});

test("a same-account sign-in with an at before the failure, or at it: the card stays expired", async () => {
  const t = await mount({ signIn: { waiting: { since: AT, nudge: false } } });
  await play(t, { signed_in: { ...SAME, at: 1000 } });
  expect(card()?.dataset["state"]).toBe("expired");
  expect(words()).toContain("Your Claude sign-in has expired. Your question is kept.");
  expect(document.body.textContent).not.toContain("Signed in again");
  // the boundary: at equal to the failed step's ts (3000, FAILED's order × 1000) is not later, so still expired
  await play(t, { signed_in: { ...SAME, at: 3000 } });
  expect(card()?.dataset["state"]).toBe("expired");
  expect(document.body.textContent).not.toContain("Signed in again");
});

test("control: the same account with an at after the failure says Signed in again", async () => {
  const t = await mount({ signIn: { signed_in: { ...SAME, at: EARLIER } } });
  expect(card()?.dataset["state"]).toBe("expired");
  await play(t, { signed_in: { ...SAME, at: AT } });
  expect(card()?.dataset["state"]).toBe("again");
  expect(words()).toMatch(/^Signed in again at .+ as r@m\.in, Claude Max\.$/);
});

test("the line goes when the resumed turn starts", async () => {
  const t = await mount({ signIn: { signed_in: { method: "plan", source: "own", at: AT } } });
  expect(card()?.dataset["state"]).toBe("again");
  const resumed = header("running");
  await act(async () =>
    t.deliver(
      event(batch(2, [upsert(userMessage(4, 2, "Next")), upsert(resumed)], undefined, STREAM)),
    ),
  );
  await settle();
  expect(card()).toBeNull();
});

test("reuse stopped: UD1's line, Your question is kept, and Sign in", async () => {
  const t = await mount({ signIn: { signed_out: { found: "reused_signed_out" } } });
  expect(card()?.dataset["state"]).toBe("reuse-stopped");
  expect(words()).toContain(
    "Claude Code on this computer is signed out, so Clauseo stopped using its sign-in.",
  );
  expect(words()).toContain("Your question is kept.");
  await press(byId("signin-again"));
  expect(t.setups()).toEqual([{ start_sign_in: { agent: CLAUDE } }]);
});

test("reused, then failed: Sign in with a different account, never Signed in again", async () => {
  const t = await mount({ signIn: { signed_out: { found: "reused_failed" } } });
  expect(card()?.dataset["state"]).toBe("reused-failed");
  expect(words()).toContain(
    "Claude Code's sign-in stopped working here, so Clauseo stopped using it.",
  );
  expect(words()).not.toContain("Signed in again");
  await press(byId("signin-again"));
  expect(t.setups()).toEqual([{ use_different_account: { agent: CLAUDE } }]);
});

test("switching: #503's lines, Your question is kept, no button", async () => {
  await mount({ signIn: { switching: { since: AT, stuck: true } } });
  expect(card()?.dataset["state"]).toBe("switching");
  expect(words()).toContain("Switching accounts.");
  expect(words()).toContain("If this goes on, quit Clauseo and open it again.");
  expect(words()).toContain("Your question is kept.");
  expect(card()?.querySelector("button")).toBeNull();
});

test("an API key refused, and the firm's account refused: their lines and no button", async () => {
  await mount({ signIn: { signed_in: { method: "api_key", source: "own", at: AT } } });
  expect(words()).toContain("Claude didn't accept the API key. Your question is kept.");
  expect(words()).toContain("To change it, open Settings, then Plans.");
  expect(card()?.querySelector("button")).toBeNull();
  await act(async () => root?.unmount());
  host?.remove();
  await mount({ signIn: { signed_in: { method: "firm", source: "own", at: AT } } });
  expect(words()).toContain(
    "Your firm's account didn't accept the question. Your question is kept.",
  );
  expect(words()).toContain("Your firm manages this account.");
  expect(card()?.querySelector("button")).toBeNull();
});

test("a refused Sign in again says its code's words under the card", async () => {
  await mount({
    signIn: { failed: { code: "agent.auth_required", at: AT } },
    refuse: "signin.key_in_use",
  });
  await press(byId("signin-again"));
  expect(words()).toContain(
    errorWords("en", "signin.key_in_use", { kind: "claude", name: "Claude" }),
  );
});

test("a turn failed with agent.auth_required but the queue not held: no card", async () => {
  await mount({ signIn: { failed: { code: "agent.auth_required", at: AT } }, held: false });
  expect(card()).toBeNull();
});

test("queue_held_reason, when the host gives it, wins: sign_in shows the card, any other reason shows none", async () => {
  await mount({
    signIn: { failed: { code: "agent.auth_required", at: AT } },
    entries: [ASKED],
    reason: "sign_in",
  });
  expect(card()?.dataset["state"]).toBe("expired");
  await act(async () => root?.unmount());
  host?.remove();
  await mount({ signIn: { failed: { code: "agent.auth_required", at: AT } }, reason: "update" });
  expect(card()).toBeNull();
});

// the install waits for the connection: the card's queued sign-in says its gate line in the window's words
const WAITING: InstallProgress = { waiting: { code: "agent.install_offline", hosts: [], log: [] } };

test("queued behind a waiting install: the card's gate line follows the window, offline and online", async () => {
  const t = await mount({ signIn: "queued", install: WAITING, online: false });
  expect(card()?.dataset["state"]).toBe("waiting");
  expect(words()).toContain("Your browser opens when you reconnect.");
  expect(words()).not.toContain("Your browser opens when setting up can continue.");
  await act(async () => network.set(true));
  await settle();
  expect(card()?.dataset["state"]).toBe("waiting");
  expect(words()).toContain("Your browser opens when setting up can continue.");
  expect(words()).not.toContain("when you reconnect");
  await act(async () => network.set(false));
  await settle();
  expect(words()).toContain("Your browser opens when you reconnect.");
  expect(t.setups()).toEqual([]);
});

test("queued behind a waiting install, online from the start: the setting-up words, with the card's Cancel", async () => {
  const t = await mount({ signIn: "queued", install: WAITING, online: true });
  expect(words()).toContain("Your browser opens when setting up can continue.");
  expect(words()).not.toContain("when you reconnect");
  await press(byId("signin-cancel"));
  expect(t.setups()).toEqual([{ cancel_sign_in: { agent: CLAUDE } }]);
});

test("the window split: the room's setup commands are only the six sign-in ones", async () => {
  const t = await mount({ signIn: { waiting: { since: AT, nudge: true } } });
  await press(byId("signin-cancel"));
  await play(t, { signed_out: { found: "reused_failed" } });
  await press(byId("signin-again"));
  for (const kind of setupKinds(t)) expect(SIX).toContain(kind);
  const store = createSetupStore(t as never);
  // typed only, never sent
  void (() =>
    // @ts-expect-error: a Plans command has no typed way out of the room
    roomCommand(store, { sign_out: { agent: CLAUDE } }));
});

test("no file under room/ imports Settings' Plans section", () => {
  const roomDir = join(import.meta.dirname, "..");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name)) files.push(path);
    }
  };
  walk(roomDir);
  for (const file of files.filter((f) => f !== import.meta.filename))
    expect(readFileSync(file, "utf8"), file).not.toMatch(/settings\/sections\/plans/);
});

test.each([
  ["agent.key_unreadable", "agent.key_denied"],
  ["agent.key_denied", "agent.key_unreadable"],
] as const)(
  "%s (VM D7, K11, the real Mac's Deny): the card names the saved key in that code's words, the Plans line, Try again",
  async (code, other) => {
    // the question held for the sign-in while the marked key's read was denied or left unanswered
    const t = await mount({
      signIn: { failed: { code, at: AT } },
      reason: "sign_in",
      refuse: code,
    });
    expect(words()).toContain(errorWords("en", code));
    expect(words()).not.toContain(errorWords("en", other));
    expect(words()).toContain("To change it, open Settings, then Plans.");
    expect(words()).toContain("Your question is kept.");
    expect(words()).not.toContain("Sign-in didn't finish.");
    const named = card()?.querySelector("[aria-label]")?.getAttribute("aria-label") ?? "";
    expect(named).toContain(errorWords("en", code));
    expect(named).not.toContain(errorWords("en", other));
    expect(named).not.toContain("sign-in has expired");
    // the gate's own button in the card (the rig's press by words looks in the first run's root)
    const again = [...(card()?.querySelectorAll("button") ?? [])].find(
      (b) => b.textContent?.trim() === "Try again",
    );
    await press(again ?? null);
    expect(t.setups()).toEqual([{ start_sign_in: { agent: CLAUDE } }]);
    // desktop refuses that press with the key's code, and reads the key again: said once, not twice
    expect(words().split(errorWords("en", code)).length).toBe(2);
  },
);

test("a last turn that failed for another reason shows its own line, never the sign-in card, though held for it", async () => {
  // K11: the .mcp item's prompt held launch preparation past its wait; the queue still held for the sign-in
  // the launch's own line by its code; a code this version doesn't know (host's coming tool-secret reason) the generic
  for (const [failure, line] of [
    ["agent.launch_failed", "Claude didn't start. Try again. Your question is kept."],
    ["agent.tool_secret_unreadable", "Something went wrong inside Clauseo."],
  ] as const) {
    await act(async () => root?.unmount());
    host?.remove();
    await mount({
      signIn: { failed: { code: "agent.key_unreadable", at: AT } },
      reason: "sign_in",
      // a code the wire's ErrorCode doesn't hold yet stands for a newer host's reason
      entries: [ASKED, step(3, { stop: "failed", failure: failure as ErrorCode, ts: 3000 })],
    });
    expect(card()).toBeNull();
    expect(document.body.textContent).not.toContain("Sign in with Claude first.");
    expect(document.body.textContent).toContain(line);
  }
});

test("key unreadable: the card's gate also says where the key can be changed, Settings then Plans", async () => {
  await mount({ signIn: { failed: { code: "agent.key_unreadable", at: AT } }, reason: "sign_in" });
  expect(words()).toContain(errorWords("en", "agent.key_unreadable"));
  expect(words()).toContain("To change it, open Settings, then Plans.");
});

test("a last turn that failed with agent.key_unreadable shows the key's line in the thread, never the sign-in card", async () => {
  await mount({
    signIn: { failed: { code: "agent.key_unreadable", at: AT } },
    reason: "sign_in",
    entries: [ASKED, step(3, { stop: "failed", failure: "agent.key_unreadable", ts: 3000 })],
  });
  expect(card()).toBeNull();
  expect(document.body.textContent).toContain(errorWords("en", "agent.key_unreadable"));
  expect(document.body.textContent).not.toContain("Sign in with Claude first.");
  expect(document.body.textContent).not.toContain("sign-in has expired");
});

/** The regions named `name` (a section's role with an aria-label; the rig has no testing-library getByRole). */
const regionsNamed = (name: string) =>
  [...document.querySelectorAll("section[aria-label], [role=region][aria-label]")].filter(
    (el) => el.getAttribute("aria-label") === name,
  );
const EXPIRED_NAME = "Your Claude sign-in has expired. Your question is kept.";

// VM (Windows, 4d2d29744): under "Claude didn't accept the API key. Your question is kept." the
// card's group was named "Your Claude sign-in has expired. Your question is kept.", so a screen
// reader said the wrong cause
test.each([
  ["the sign-in expired", { failed: { code: "agent.auth_required", at: AT } }, EXPIRED_NAME],
  [
    "the key refused",
    { signed_in: { method: "api_key", source: "own", at: AT } },
    "Claude didn't accept the API key. Your question is kept.",
  ],
  [
    "the firm's account refused",
    { signed_in: { method: "firm", source: "own", at: AT } },
    "Your firm's account didn't accept the question. Your question is kept.",
  ],
  [
    "the key unreadable",
    { failed: { code: "agent.key_unreadable", at: AT } },
    `${errorWords("en", "agent.key_unreadable")} Your question is kept.`,
  ],
] satisfies [string, SignIn, string][])(
  "the card's accessible name is the cause it shows: %s",
  async (_, state, name) => {
    await mount({ signIn: state, reason: "sign_in" });
    const named = regionsNamed(name);
    expect(named).toHaveLength(1);
    expect(card()?.contains(named[0] ?? null)).toBe(true);
    // the visible words say the same cause
    for (const part of name.split(/(?<=\.) /)) expect(words()).toContain(part);
    if (name !== EXPIRED_NAME) expect(regionsNamed(EXPIRED_NAME)).toEqual([]);
  },
);
