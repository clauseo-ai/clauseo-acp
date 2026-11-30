// @vitest-environment happy-dom
// A tool's browser sign-in on its row in Settings › Tools (mcp-tools-sign-in.tsx) over the fake host (tools-fake.ts):
// a service that takes no new app (mcp.sign_in_unsupported) says so and offers no Sign in to be refused again; the
// host's answer to a sign-in is what the row says, a Cancel pressed before it included (the host answers a cancelled
// one Done); a sign-in that has waited a while offers to start it over, and one that timed out offers Sign in; and
// Clauseo's card's action is read aloud with the card's name.
import { afterEach, expect, test, vi } from "vitest";
import { act } from "react";
import { stubFonts } from "../../room/thread/testing.ts";
import type { ConnectorsState } from "../../transport/protocol.ts";
import { mount, type Rig } from "./mcp-tools-rig.tsx";
import { SIGN_IN_AGAIN_AFTER_MS } from "./sign-in-wait.ts";
import { FakeTools, remote, SUGGESTED } from "./tools-fake.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();
vi.mock("../../transport/window-title.ts", () => ({ setWindowTitle: () => {} }));

let rig: Rig | null = null;

afterEach(async () => {
  await rig?.unmount();
  rig = null;
  vi.useRealTimers();
});

const COURTS = "https://mcp.courtlistener.com/";

const fakeNeeding = () =>
  new FakeTools({
    control: "lawyer",
    servers: [remote("courtlistener", COURTS, { sign_in: "needed" })],
    suggested: SUGGESTED,
  });

const inRow = (r: Rig, testid: string) =>
  r.pane().querySelector<HTMLElement>(`.set-tools-row [data-testid="${testid}"]`);

test("a sign-in service that takes no new app says so, and the row offers no Sign in to try again", async () => {
  const fake = fakeNeeding();
  rig = await mount(fake);
  expect(inRow(rig, "tools-sign-in")?.textContent).toBe("Sign in");
  fake.refuseNext = "mcp.sign_in_unsupported";
  await rig.click(inRow(rig, "tools-sign-in"));
  expect(inRow(rig, "tools-sign-in-failed")?.textContent).toBe(
    "This tool's sign-in takes only apps it already knows, so Clauseo can't sign in to it.",
  );
  expect(inRow(rig, "tools-sign")?.dataset["signIn"]).toBe("needed");
  expect(inRow(rig, "tools-sign-in")).toBeNull();
  expect(fake.signs).toEqual([{ command: "sign_in", name: "courtlistener" }]);
});

test("Cancel ends the wait with no failure said: the host answers a cancelled sign-in Done", async () => {
  const fake = fakeNeeding();
  fake.holdSignIn = true;
  rig = await mount(fake);
  await rig.click(inRow(rig, "tools-sign-in"));
  expect(inRow(rig, "tools-signing-in")?.textContent).toBe("Finish signing in, in your browser.");
  await rig.click(inRow(rig, "tools-cancel-sign-in"));
  expect(inRow(rig, "tools-sign-in-failed")).toBeNull();
  expect(inRow(rig, "tools-sign-in")?.textContent).toBe("Sign in");
});

test("a sign-in that failed as Cancel was pressed says its failure: the row says what the host answered", async () => {
  const fake = fakeNeeding();
  fake.holdSignIn = true;
  rig = await mount(fake);
  await rig.click(inRow(rig, "tools-sign-in"));
  // the cancel reaches the host after the sign-in ended: none is waiting, so it is answered Done and stops nothing
  fake.cancelSignIn = (name) => {
    fake.signs.push({ command: "cancel_sign_in", name });
    return Promise.resolve(null);
  };
  await rig.click(inRow(rig, "tools-cancel-sign-in"));
  await act(async () => fake.releaseSignIn("mcp.sign_in_failed"));
  expect(inRow(rig, "tools-sign-in-failed")?.textContent).toBe(
    "The sign-in didn't finish. Try again.",
  );
  expect(inRow(rig, "tools-sign-in")?.textContent).toBe("Sign in");
});

test("a sign-in that has waited 30 s offers to open it again, which starts it over without Cancel", async () => {
  const fake = fakeNeeding();
  fake.holdSignIn = true;
  rig = await mount(fake);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  await rig.click(inRow(rig, "tools-sign-in"));
  const r = rig;
  const wait = async (ms: number) => act(async () => vi.advanceTimersByTime(ms));
  await wait(SIGN_IN_AGAIN_AFTER_MS - 1);
  expect(inRow(r, "sign-in-again")).toBeNull();
  await wait(1);
  expect(inRow(r, "sign-in-again-line")?.textContent).toBe(
    "Signing up first, or closed the page? When you're ready, press Open sign-in again.",
  );
  const again = inRow(r, "sign-in-again");
  expect(again?.textContent).toBe("Open sign-in again");
  expect(again?.getAttribute("aria-label")).toBe("Open sign-in again courtlistener");
  await r.click(again);
  // a new sign-in, no Cancel: the host cancels the waiting one, whose Done leaves the row waiting with no failure
  expect(fake.signs).toEqual([
    { command: "sign_in", name: "courtlistener" },
    { command: "sign_in", name: "courtlistener" },
  ]);
  expect(inRow(r, "tools-sign")?.dataset["signIn"]).toBe("waiting");
  expect(inRow(r, "tools-signing-in")?.textContent).toBe("Finish signing in, in your browser.");
  expect(inRow(r, "tools-sign-in-failed")).toBeNull();
  // the new one waits its own 30 s before the offer comes back
  expect(inRow(r, "sign-in-again")).toBeNull();
  await wait(SIGN_IN_AGAIN_AFTER_MS);
  expect(inRow(r, "sign-in-again")).not.toBeNull();
  // the new one's answer is the row's
  await act(async () => fake.releaseSignIn());
  expect(inRow(r, "tools-signed-in")?.textContent).toBe("Signed in");
  expect(inRow(r, "sign-in-again")).toBeNull();
});

test("Open sign-in again before the host's view has the new start does not offer it again at once", async () => {
  const fake = fakeNeeding();
  fake.holdSignIn = true;
  fake.staleSince = true;
  rig = await mount(fake);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  await rig.click(inRow(rig, "tools-sign-in"));
  const r = rig;
  const wait = async (ms: number) => act(async () => vi.advanceTimersByTime(ms));
  await wait(SIGN_IN_AGAIN_AFTER_MS);
  await r.click(inRow(r, "sign-in-again"));
  // the view still carries the first sign-in's start, 30 s old: the wait counts from the press
  await wait(0);
  expect(inRow(r, "sign-in-again-line")).toBeNull();
  await wait(SIGN_IN_AGAIN_AFTER_MS - 1);
  expect(inRow(r, "sign-in-again")).toBeNull();
  await wait(1);
  expect(inRow(r, "sign-in-again")).not.toBeNull();
});

/** A row whose sign-in has waited `waited` ms when the window opens, as the host's view says (`sign_in_since`). */
const fakeWaited = (waited: number) => {
  const fake = new FakeTools({
    control: "lawyer",
    servers: [
      remote("courtlistener", COURTS, { sign_in: "waiting", sign_in_since: Date.now() - waited }),
    ],
    suggested: SUGGESTED,
  });
  fake.holdSignIn = true;
  return fake;
};

test("Settings opened on a sign-in that has waited 31 s offers to open it again at once: the wait counts from its start", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  rig = await mount(fakeWaited(SIGN_IN_AGAIN_AFTER_MS + 1_000));
  // the next tick, not 30 s on
  await act(async () => vi.advanceTimersByTime(0));
  expect(inRow(rig, "sign-in-again")).not.toBeNull();
});

test("the row mounted again 20 s into the wait offers it 10 s later, not 30", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const fake = fakeWaited(0);
  rig = await mount(fake);
  const wait = async (ms: number) => act(async () => vi.advanceTimersByTime(ms));
  await wait(20_000);
  await rig.unmount();
  rig = await mount(fake);
  expect(inRow(rig, "sign-in-again")).toBeNull();
  await wait(SIGN_IN_AGAIN_AFTER_MS - 20_000);
  expect(inRow(rig, "sign-in-again")).not.toBeNull();
});

test("a sign-in that times out says so and offers Sign in: the lawyer always has a next step", async () => {
  const fake = fakeNeeding();
  fake.holdSignIn = true;
  rig = await mount(fake);
  await rig.click(inRow(rig, "tools-sign-in"));
  // the host gives up after five minutes in the browser (a closed page never comes back) and answers sign_in_failed
  await act(async () => fake.releaseSignIn("mcp.sign_in_failed"));
  expect(inRow(rig, "tools-sign-in-failed")?.textContent).toBe(
    "The sign-in didn't finish. Try again.",
  );
  expect(inRow(rig, "tools-sign-in")?.textContent).toBe("Sign in");
  expect(inRow(rig, "sign-in-again")).toBeNull();
});

const CASE_LAW = (status: "not_added" | "signed_in"): ConnectorsState => ({
  available: true,
  locked: false,
  connectors: [
    {
      id: "case-law",
      name: "Indian Kanoon",
      packs: [],
      status:
        status === "not_added"
          ? "not_added"
          : { signed_in: { balance: { credits: 10_000 }, low: false } },
    },
  ],
});

test("Clauseo's card's Set up and Manage are read aloud with the card's name", async () => {
  for (const [status, label] of [
    ["not_added", "Set up Indian case law, by Clauseo"],
    ["signed_in", "Manage Indian case law, by Clauseo"],
  ] as const) {
    rig = await mount(new FakeTools({ control: "lawyer", servers: [], suggested: SUGGESTED }), {
      first: [{ connectors_changed: CASE_LAW(status) }],
    });
    const open = rig.q('[data-testid="tools-clauseo-open"]');
    expect(open?.getAttribute("aria-label")).toBe(label);
    await rig.unmount();
    rig = null;
  }
});
