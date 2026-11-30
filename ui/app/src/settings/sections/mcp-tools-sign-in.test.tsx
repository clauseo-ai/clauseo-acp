// @vitest-environment happy-dom
// A tool's browser sign-in on its row in Settings › Tools (mcp-tools-sign-in.tsx) over the fake host (tools-fake.ts):
// a service that takes no new app (mcp.sign_in_unsupported) says so and offers no Sign in to be refused again; the
// host's answer to a sign-in is what the row says, a Cancel pressed before it included (the host answers a cancelled
// one Done); and Clauseo's card's action is read aloud with the card's name.
import { afterEach, expect, test, vi } from "vitest";
import { act } from "react";
import { stubFonts } from "../../room/thread/testing.ts";
import type { ConnectorsState } from "../../transport/protocol.ts";
import { mount, type Rig } from "./mcp-tools-rig.tsx";
import { FakeTools, remote, SUGGESTED } from "./tools-fake.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();
vi.mock("../../transport/window-title.ts", () => ({ setWindowTitle: () => {} }));

let rig: Rig | null = null;

afterEach(async () => {
  await rig?.unmount();
  rig = null;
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
