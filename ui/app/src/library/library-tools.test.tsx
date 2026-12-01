// @vitest-environment happy-dom
// Skills and connectors' suggested tools in the real room over FakeTransport and Settings › Tools' fake host: the
// Connectors list shows them between what comes with Clauseo and the lawyer's own, the few first with Show all; Add
// sends the suggested tool's add by id (first start's command, the one the main window may send) and the card says
// Added; a tool already added says Added from the start; a key tool or a program says Add in Settings, which opens
// Settings at Tools and sends nothing.
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import type { McpSuggestionId, QueryResult } from "../transport/bindings.ts";
import { mountRoom, type Harness } from "../room/thread/harness.ts";
import { provideTools } from "../settings/sections/tools-model.ts";
import { FakeTools, PROGRAMS, remote, SUGGESTED } from "../settings/sections/tools-fake.ts";
import type { AddonView } from "./addons.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  document.body.replaceChildren();
});

const LEX = SUGGESTED.find((s) => s.id === "lex_uk")!;
const ALL = [...SUGGESTED, ...PROGRAMS];
/** The browser, which comes with Clauseo. */
const BROWSER: AddonView = {
  kind: "tool",
  id: "browser",
  name: "browser",
  description: "",
  source: "built_in",
  scope: "all",
  on: true,
  status: "ready",
  can_remove: false,
  locked: false,
};

/** The room with the place open on Connectors; the lawyer's tools hold Lex when `lex`. */
async function open(lex = false) {
  h = await mountRoom({
    next: { parts: ["app"], query: () => ({ threads: [] }) },
    query: (query) => {
      if (typeof query === "object" && "list_addons" in query)
        return { addons: { items: [BROWSER] } } as QueryResult;
      throw new Error(`not scripted: ${JSON.stringify(query)}`);
    },
    openSettings: () => {},
  });
  const tools = new FakeTools({
    control: "lawyer",
    servers: lex ? [remote("lex-uk", LEX.url ?? "")] : [],
    suggested: ALL,
  });
  provideTools(h.transport, tools);
  await h.settle();
  await h.click(h.one("library-entry"));
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  await h.settle();
  const tab = [...h.host.querySelectorAll('[role="tab"]')].find(
    (e) => e.textContent === "Connectors",
  );
  await h.click(tab);
  return { tools };
}

const section = () => h!.one("library-suggested-tools");
const cards = () =>
  [...section()!.querySelectorAll('[data-testid="suggested-card"]')].map((c) =>
    c.getAttribute("data-suggested"),
  );
const card = (id: McpSuggestionId) => section()!.querySelector(`[data-suggested="${id}"]`)!;
const inCard = (id: McpSuggestionId, testId: string) =>
  card(id).querySelector<HTMLElement>(`[data-testid="${testId}"]`);

test("Connectors lists the suggested tools between Comes with Clauseo and your own, the few, then Show all", async () => {
  await open();
  const list = h!.host.querySelector(".lib-list")!;
  const heads = [...list.querySelectorAll(":scope > .lib-group > .lib-group-head")].map(
    (e) => e.textContent,
  );
  expect(heads).toEqual([
    "Comes with Clauseo",
    "Suggested tools",
    "Your own connectorsMCP servers",
  ]);
  // the few: first start's four, and whatever the lawyer's country adds
  const few = cards();
  for (const id of ["courtlistener_us", "vaquill_us", "lex_uk", "a2aj_canada"])
    expect(few).toContain(id);
  expect(few.length).toBeLessThan(ALL.length);
  const more = h!.one("suggested-tools-all")!;
  expect(more.textContent).toBe(`Show all ${ALL.length} suggested tools`);
  await h!.click(more);
  expect(new Set(cards())).toEqual(new Set(ALL.map((s) => s.id)));
  expect(h!.one("suggested-tools-all")!.textContent).toBe("Show fewer");
});

test("Add sends the suggested tool's add by id, as first start does, and the card then says Added", async () => {
  const { tools } = await open();
  expect(inCard("lex_uk", "suggested-added")).toBeNull();
  await h!.click(inCard("lex_uk", "suggested-add"));
  await h!.settle();
  expect(tools.suggestedSent).toEqual([{ command: "add", id: "lex_uk" }]);
  expect(tools.current().servers.map((s) => s.name)).toEqual(["lex-uk"]);
  expect(inCard("lex_uk", "suggested-add")).toBeNull();
  expect(inCard("lex_uk", "suggested-added")?.textContent).toBe("Added");
});

test("a tool the lawyer already added says Added, with no Add", async () => {
  await open(true);
  expect(inCard("lex_uk", "suggested-added")?.textContent).toBe("Added");
  expect(inCard("lex_uk", "suggested-add")).toBeNull();
  expect(inCard("a2aj_canada", "suggested-add")).not.toBeNull();
});

test("a key tool or a program says Add in Settings, which opens Settings at Tools and sends nothing", async () => {
  const { tools } = await open();
  await h!.click(h!.one("suggested-tools-all"));
  expect(inCard("govinfo_us", "suggested-add")).toBeNull();
  expect(inCard("eur_lex", "suggested-add")).toBeNull();
  const button = inCard("govinfo_us", "suggested-in-settings")!;
  expect(button.textContent).toBe("Add in Settings");
  expect(inCard("eur_lex", "suggested-in-settings")).not.toBeNull();
  await h!.click(button);
  const opened = h!.transport.calls.flatMap((c) => (c.call === "open_settings" ? [c.section] : []));
  expect(opened).toEqual(["tools"]);
  expect(tools.suggestedSent).toEqual([]);
  expect(tools.programsSent).toEqual([]);
  expect(tools.saves).toEqual([]);
});
