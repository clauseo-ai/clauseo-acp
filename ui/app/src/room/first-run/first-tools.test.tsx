// First start's suggested tools (first-tools.tsx, decision record 0063): the step stands after the sign-in and the
// permissions step and before the folder's buttons; Add on an open tool sends `suggested_tool`'s `add` and nothing else
// (never `mcp`); a sign-in tool waits in the browser with Cancel, then cancels with no failure said, or signs in; a tool
// that takes a key never shows; Not now folds the step to one line, focus on it, and it never comes back on the next
// start; Clauseo's card opens Settings at the connector; the step's place is held until the host's list is in; and
// nothing in the step holds Open the folder. The room over a
// FakeTransport, with Settings › Tools' fake (tools-fake.ts) or the host's own commands over the app feed.
// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { act } from "react";
import { SIGN_IN_AGAIN_AFTER_MS } from "../../settings/sections/sign-in-wait.ts";
import { FakeTools, SUGGESTED } from "../../settings/sections/tools-fake.ts";
import type { ConnectorsState, McpSuggestion, McpToolsView } from "../../transport/protocol.ts";
import { forgetToolsPutAway } from "./first-tools-put-away.ts";
import type { PermissionRow } from "./permissions-host.ts";
import {
  CLAUDE,
  READY,
  allById,
  byId,
  info,
  install,
  mountFirstRun,
  press,
  sent,
  settle,
  signIn,
  SIGNED_IN,
  unmountRoom,
} from "./rig.tsx";

const SIGNED_OUT = [info(), install(CLAUDE, READY), signIn(CLAUDE, { signed_out: {} })];
const DOCS: PermissionRow = {
  id: "files_documents",
  state: "not_asked",
  folder: "Documents",
  settings_path: null,
  note: null,
};

/** The connectors' state listing Indian Kanoon, not added. */
const CONNECTORS: ConnectorsState = {
  available: true,
  locked: false,
  connectors: [{ id: "case-law", name: "Indian Kanoon", packs: [], status: "not_added" }],
};

afterEach(() => {
  localStorage.clear();
  forgetToolsPutAway();
  vi.useRealTimers();
});

const fakeTools = (suggested: McpSuggestion[] = SUGGESTED) =>
  new FakeTools({ control: "lawyer", servers: [], suggested });

const card = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="suggested-card"][data-suggested="${id}"]`);
const inCard = (id: string, testId: string) =>
  card(id)?.querySelector<HTMLElement>(`[data-testid="${testId}"]`) ?? null;
const cards = () => allById("suggested-card").map((c) => c.getAttribute("data-suggested"));

test("the step stands after the sign-in and the permissions step, and before the folder's buttons", async () => {
  await mountFirstRun({
    matters: [],
    first: SIGNED_OUT,
    tools: fakeTools(),
    permissions: { list: async () => [DOCS], ask: () => new Promise(() => {}) },
  });
  const order = ["plan-row", "permissions-step", "first-tools", "open-folder", "start-new-matter"];
  const nodes = order.map((id) => byId(id));
  for (const [i, node] of nodes.entries()) expect(node, order[i]).not.toBeNull();
  for (let i = 1; i < nodes.length; i += 1)
    expect(
      nodes[i - 1]!.compareDocumentPosition(nodes[i]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      `${order[i - 1]} before ${order[i]}`,
    ).toBeTruthy();
  expect(byId("first-tools")?.querySelector("h2")?.textContent).toBe("Suggested tools");
  expect(byId("first-tools")?.textContent).toContain(
    // Clauseo does the work, whichever plan is in play (run 3): the lead never names the plan
    "Clauseo can search these for you. Add any now, or later in Settings › Tools.",
  );
});

test("with Claude signed in and in play, the lead still says Clauseo does the searching, never the plan", async () => {
  await mountFirstRun({
    matters: [],
    first: [info(), install(CLAUDE, READY), signIn(CLAUDE, SIGNED_IN)],
    tools: fakeTools(),
  });
  await settle();
  const lead = byId("first-tools")?.textContent ?? "";
  expect(lead).toContain(
    "Clauseo can search these for you. Add any now, or later in Settings › Tools.",
  );
  expect(lead).not.toMatch(/(Claude|ChatGPT) can search/);
});

test("Add on an open tool sends suggested_tool's add alone, never an MCP command, then says Added", async () => {
  const view: McpToolsView = {
    control: "lawyer",
    servers: [],
    importable: [],
    suggested: SUGGESTED,
  };
  const t = await mountFirstRun({
    matters: [],
    first: SIGNED_OUT,
    app: [{ mcp_tools_changed: view }],
  });
  await press(inCard("lex_uk", "suggested-add"));
  expect(sent(t, "suggested_tool")).toEqual([{ add: { id: "lex_uk" } }]);
  expect(sent(t, "mcp")).toEqual([]);
  const lex = SUGGESTED.find((s) => s.id === "lex_uk")!;
  const added: McpToolsView = {
    ...view,
    servers: [
      {
        name: "lex-uk",
        kind: "remote",
        url: lex.url ?? "",
        args: [],
        env: [],
        headers: [],
        enabled: true,
        sign_in: "not_used",
      },
    ],
    suggested: SUGGESTED.map((s) => (s.id === "lex_uk" ? { ...s, added: "lex-uk" } : s)),
  };
  await act(async () => t.appEvent({ mcp_tools_changed: added }));
  await settle();
  expect(inCard("lex_uk", "suggested-added")?.textContent).toBe("Added");
  expect(inCard("lex_uk", "suggested-add")).toBeNull();
  expect(byId("first-tools-later")?.textContent).toBe("Done");
});

test("a sign-in tool waits in the browser with Cancel; Cancel stops it and says no failure", async () => {
  const tools = fakeTools();
  tools.holdSignIn = true;
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools });
  await press(inCard("courtlistener_us", "suggested-add"));
  expect(inCard("courtlistener_us", "suggested-waiting")?.textContent).toBe(
    "Finish signing in, in your browser.",
  );
  await press(inCard("courtlistener_us", "suggested-cancel"));
  expect(tools.suggestedSent).toEqual([
    { command: "add", id: "courtlistener_us" },
    { command: "cancel_sign_in", id: "courtlistener_us" },
  ]);
  expect(tools.saves).toEqual([]);
  expect(inCard("courtlistener_us", "suggested-waiting")).toBeNull();
  expect(inCard("courtlistener_us", "suggested-refused")).toBeNull();
  expect(inCard("courtlistener_us", "suggested-sign-in")?.textContent).toBe("Sign in");
});

test("a sign-in tool that finishes in the browser says Signed in", async () => {
  const tools = fakeTools();
  tools.holdSignIn = true;
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools });
  await press(inCard("vaquill_us", "suggested-add"));
  await act(async () => tools.releaseSignIn());
  await settle();
  expect(inCard("vaquill_us", "suggested-signed-in")?.textContent).toBe("Signed in");
});

test("a sign-in that has waited 30 s offers to open it again, which starts it over without Cancel", async () => {
  const tools = fakeTools();
  tools.holdSignIn = true;
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools });
  // the step's own short waits still run; the sign-in's 30 s pass when the test says
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  await press(inCard("vaquill_us", "suggested-add"));
  expect(inCard("vaquill_us", "sign-in-again")).toBeNull();
  await act(async () => vi.advanceTimersByTime(SIGN_IN_AGAIN_AFTER_MS));
  expect(inCard("vaquill_us", "sign-in-again-line")?.textContent).toBe(
    "Signing up first, or closed the page? When you're ready, press Open sign-in again.",
  );
  expect(inCard("vaquill_us", "sign-in-again")?.getAttribute("aria-label")).toBe(
    "Open sign-in again Vaquill",
  );
  await press(inCard("vaquill_us", "sign-in-again"));
  // suggested_tool's sign_in, no cancel: the add's sign-in, cancelled by the host, answers Done and says nothing
  expect(tools.suggestedSent).toEqual([
    { command: "add", id: "vaquill_us" },
    { command: "sign_in", id: "vaquill_us" },
  ]);
  expect(inCard("vaquill_us", "suggested-waiting")).not.toBeNull();
  expect(inCard("vaquill_us", "suggested-refused")).toBeNull();
  expect(inCard("vaquill_us", "sign-in-again")).toBeNull();
  await act(async () => tools.releaseSignIn());
  await settle();
  expect(inCard("vaquill_us", "suggested-signed-in")?.textContent).toBe("Signed in");
});

test("a tool that takes a key never shows on first start, nor one Settings alone offers", async () => {
  const keyed = SUGGESTED.map((s) => (s.id === "govinfo_us" ? { ...s, first_start: true } : s));
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools: fakeTools(keyed) });
  expect(cards()).not.toContain("govinfo_us");
  expect(cards()).not.toContain("india_cos");
  expect([...cards()].sort((a, b) => (a ?? "").localeCompare(b ?? ""))).toEqual([
    "a2aj_canada",
    "courtlistener_us",
    "lex_uk",
    "vaquill_us",
  ]);
});

test("Not now folds the step to one line, and it stays folded on the next start", async () => {
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools: fakeTools() });
  expect(byId("first-tools-later")?.textContent).toBe("Not now");
  byId("first-tools-later")?.focus();
  await press(byId("first-tools-later"));
  expect(byId("first-tools")).toBeNull();
  expect(byId("first-tools-folded")?.textContent).toBe(
    "No tools added. Add them any time in Settings › Tools.",
  );
  // the button went with the step: focus is on the folded line, not the page's body
  expect(document.activeElement).toBe(byId("first-tools-folded-at"));
  expect(byId("first-tools-folded-at")?.tabIndex).toBe(-1);
  await unmountRoom();
  // the next start: a new process, the page's storage kept
  forgetToolsPutAway();
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools: fakeTools() });
  expect(byId("first-screen")).not.toBeNull();
  expect(byId("first-tools")).toBeNull();
  expect(byId("first-tools-folded")).toBeNull();
  // nor its place held
  expect(byId("first-tools-hold")).toBeNull();
});

test("Done after an add folds the step to how many were added", async () => {
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools: fakeTools() });
  await press(inCard("a2aj_canada", "suggested-add"));
  byId("first-tools-later")?.focus();
  await press(byId("first-tools-later"));
  expect(byId("first-tools-folded")?.textContent).toBe("1 tool added");
  expect(document.activeElement).toBe(byId("first-tools-folded-at"));
});

test("a sign-in service that takes no new app says so, and the card offers no Sign in to try again", async () => {
  const tools = fakeTools();
  tools.holdSignIn = true;
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools });
  await press(inCard("courtlistener_us", "suggested-add"));
  // saved, then the sign-in refused
  await act(async () => tools.releaseSignIn("mcp.sign_in_unsupported"));
  await settle();
  expect(tools.signs).toEqual([{ command: "sign_in", name: "courtlistener" }]);
  expect(inCard("courtlistener_us", "suggested-refused")?.textContent).toBe(
    "This tool's sign-in takes only apps it already knows, so Clauseo can't sign in to it.",
  );
  expect(inCard("courtlistener_us", "suggested-sign-in")).toBeNull();
});

test("a sign-in that failed as Cancel was pressed says its failure: the card says what the host answered", async () => {
  const tools = fakeTools();
  tools.holdSignIn = true;
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools });
  await press(inCard("courtlistener_us", "suggested-add"));
  // the cancel reaches the host after the sign-in ended: none is waiting, so it is answered Done and stops nothing
  tools.cancelSuggestedSignIn = (id) => {
    tools.suggestedSent.push({ command: "cancel_sign_in", id });
    return Promise.resolve(null);
  };
  await press(inCard("courtlistener_us", "suggested-cancel"));
  await act(async () => tools.releaseSignIn("mcp.sign_in_failed"));
  await settle();
  expect(inCard("courtlistener_us", "suggested-refused")?.textContent).toBe(
    "The sign-in didn't finish. Try again.",
  );
  expect(inCard("courtlistener_us", "suggested-sign-in")?.textContent).toBe("Sign in");
});

test("until the host's list is in, the step holds its place before the folder's buttons, then draws there", async () => {
  // the view before the host's first: no `suggested` yet
  const tools = new FakeTools({ control: "lawyer", servers: [] });
  await mountFirstRun({ matters: [], first: SIGNED_OUT, tools });
  const hold = byId("first-tools-hold");
  expect(hold?.getAttribute("aria-hidden")).toBe("true");
  expect(hold?.textContent).toBe("");
  expect(
    hold!.compareDocumentPosition(byId("open-folder")!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(byId("first-tools")).toBeNull();
  tools.view.suggested = SUGGESTED;
  await act(async () => tools.sendView());
  await settle();
  expect(byId("first-tools-hold")).toBeNull();
  expect(byId("first-tools")).not.toBeNull();
});

test("Clauseo's card opens Settings at the connector, and the window signs in to nothing", async () => {
  const t = await mountFirstRun({
    matters: [],
    first: SIGNED_OUT,
    tools: fakeTools(),
    openSettings: true,
    app: [{ connectors_changed: CONNECTORS }],
  });
  expect(card("clauseo_case_law")?.textContent).toContain("Indian case law, by Clauseo");
  await press(inCard("clauseo_case_law", "tools-clauseo-open"));
  expect(t.only("open_settings").map((c) => c.section)).toEqual(["connectors"]);
  expect(sent(t, "connector")).toEqual([]);
});

test("a sign-in waiting in the browser never holds Open the folder", async () => {
  const tools = fakeTools();
  tools.holdSignIn = true;
  const t = await mountFirstRun({ matters: [], first: SIGNED_OUT, tools });
  await press(inCard("courtlistener_us", "suggested-add"));
  expect(inCard("courtlistener_us", "suggested-waiting")).not.toBeNull();
  expect(byId<HTMLButtonElement>("open-folder")?.disabled).toBe(false);
  await press(byId("open-folder"));
  expect(sent(t, "create_matter")).toHaveLength(1);
  expect(byId("first-tools")).toBeNull();
});
