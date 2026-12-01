// @vitest-environment happy-dom
// Settings, Privacy and Web and views (run 3: the tools' switches moved there, atWeb) over FakeTransport: the section on
// the side; the group's note leading with the calm truth; one row per plan the window knows (both while it knows none,
// Claude's alone with Claude's limits only), each with its mark and exactly what goes to it, no button on any; Brave
// Search behind Web search's info icon, opening below it, in plain words (D-068); the web's row with what goes there,
// unless both tools are off; the case-law row only while that connector is on and signed in; the "On the web" group only
// when the host sends the tools' switches (SettingsView.tools), each row led by its tool's glyph with the state on it and
// one helper line at most, each switch showing its value and a flip sent as set_tool_settings with its key; a locked
// key's switch disabled, showing the host's value, its glyph locked, U11-07's line in its helper's place; the Browser
// switch's helper the same on or off (no "Not available yet" since #870), the Browser row on every platform, Windows
// included, the websites' row following either tool; the nav's icon not the web's globe; without the connector, no
// Indian Kanoon. The anonymous counts' switch (D-052) only when the host sends SettingsView.privacy, in the first
// run's words, a flip sent as set_privacy_settings, a firm's lock shown off and disabled, a host change shown live.
import axe from "axe-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { settled } from "@clauseo/components/lib/late.ts";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { connectDisplay } from "../../display/connect.ts";
import type { Platform } from "@clauseo/components/lib/display.ts";
import type { DisplayStore } from "../../room/display-store.ts";
import type { Settings } from "../../room/host-next.ts";
import { stubFonts } from "../../room/thread/testing.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type {
  AgentLimitsView,
  ConnectorsState,
  LimitsView,
  PrivacySettings,
  ToolsSettingsView,
} from "../../transport/protocol.ts";
import { IconSafeWorkspace, IconWebsite } from "@clauseo/components/icons/icons.tsx";
import { SECTIONS } from "../sections.tsx";
import { SettingsApp } from "../settings-app.tsx";

vi.mock("../../transport/window-title.ts", () => ({ setWindowTitle: () => {} }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();

const items = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => items.get(key) ?? null,
  setItem: (key: string, value: string) => void items.set(key, value),
  removeItem: (key: string) => void items.delete(key),
  clear: () => items.clear(),
});

let host: HTMLDivElement | null = null;
let root: Root | null = null;
let store: DisplayStore | null = null;

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, "", "/settings.html#privacy");
});

/** The tools' switches stand in Web and views since run 3 (web.tsx): their tests open the window there. */
const atWeb = () => history.replaceState(null, "", "/settings.html#web");

/** Takes the mounted window down, so a test can mount another. */
async function unmount() {
  await act(async () => root?.unmount());
  host?.remove();
  store?.dispose();
  root = null;
  host = null;
  store = null;
}

afterEach(unmount);

const UI: Settings["ui"] = {
  theme: "system",
  font_size: 16,
  language: "en",
  lite: "automatic",
  motion: "system",
};
const ON: ToolsSettingsView = { web_search: true, browser: true, views: true };
const PLAN: AgentLimitsView = {
  plan: "Claude Max",
  billing: "plan",
  windows: [],
  at_limit_text: "",
  freshness: "unavailable",
};

async function mount({
  tools,
  privacy,
  locked = [],
  limits,
  refuse = false,
  platform = "mac",
  connectors,
}: {
  tools?: ToolsSettingsView;
  privacy?: PrivacySettings;
  locked?: string[];
  limits?: LimitsView;
  refuse?: boolean;
  platform?: Platform;
  connectors?: ConnectorsState;
} = {}) {
  const settings: Settings = {
    ui: UI,
    locked,
    ...(tools === undefined ? {} : { tools }),
    ...(privacy === undefined ? {} : { privacy }),
  };
  const transport = new FakeTransport({
    next: {
      query: (query) => {
        if (query === "get_settings") return { settings };
        throw new Error("not scripted");
      },
      // the host refuses a write to a key its policy locks: settings.locked
      command: () => {
        if (refuse) throw { code: "settings.locked", message: "locked" };
      },
      ...(connectors === undefined ? {} : { first: () => [{ connectors_changed: connectors }] }),
    },
  });
  if (limits !== undefined) transport.limitsChanged(limits);
  const made = connectDisplay(transport).store;
  store = made;
  const el = document.createElement("div");
  host = el;
  document.body.append(el);
  root = createRoot(el);
  await act(async () =>
    root?.render(<SettingsApp store={made} transport={transport} windowControls={null} />),
  );
  await act(async () => made.setPlatform(platform));
  await act(async () => settled());
  return { el, transport };
}

const pane = (el: HTMLElement) => el.querySelector(".set-pane") as HTMLElement;
const switchNamed = (el: HTMLElement, label: string) => {
  const row = [...el.querySelectorAll(".set-row")].find((r) => r.textContent?.startsWith(label));
  return row?.querySelector<HTMLElement>('[role="switch"]') ?? null;
};

test("Privacy shows on the side, its pane headed, with no lead that repeats its first heading", async () => {
  const { el } = await mount();
  const names = [...el.querySelectorAll(".set-nav-name")].map((n) => n.textContent);
  expect(names).toContain("Privacy");
  expect(el.querySelector(".set-pane h2")?.textContent).toBe("Privacy");
  expect(el.querySelector(".set-pane-lead")).toBeNull();
  const text = pane(el).textContent ?? "";
  expect(text.split("What leaves this computer").length - 1).toBe(1);
});

const LEAD =
  "Your files stay on this computer. To answer you, only what it needs is sent, and only to the places below and to any tools you add in Skills and connectors.";
const PLAN_LINE = (name: string) =>
  `Your question, and the parts of your documents ${name} reads to answer it, which can be a whole document. Your ${name} plan's terms cover them, as when you use ${name} yourself.`;
const WEB_LINE = (names: string) =>
  `Search words, and a visit to each page read for you. Clauseo tells ${names} never to put client names or confidential details in a search.`;
const BROWSER_LINE = " With the browser on, also what is typed into a website for you.";
const CASE_LAW_LINE = (names: string) =>
  `The words of each case-law search go to Clauseo's server, which looks them up in Indian Kanoon. Clauseo doesn't attach your documents, and tells ${names} to keep client names and confidential facts out of these searches.`;
const BRAVE =
  "Claude's web searches go through Brave Search, a service Anthropic uses to run web searches.";
const STARTS =
  "At start and from time to time, Clauseo asks your plan how much of it is left. No documents or questions go with it.";
const tipButton = (el: HTMLElement, label: string) =>
  el.querySelector<HTMLElement>(`button[aria-label="${label}"]`);
const rowText = (el: HTMLElement, id: string) =>
  el.querySelector<HTMLElement>(`[data-testid="dest-${id}"]`)?.textContent ?? null;

test("knowing no plan, both plans' rows show, each naming its plan and exactly what goes to it, with its mark", async () => {
  const { el } = await mount();
  expect(rowText(el, "claude")).toBe(`Claude, on your own plan${PLAN_LINE("Claude")}`);
  expect(rowText(el, "codex")).toBe(`ChatGPT, on your own plan${PLAN_LINE("ChatGPT")}`);
  for (const [id, plan] of [
    ["claude", "claude"],
    ["codex", "chatgpt"],
  ] as const) {
    const row = el.querySelector<HTMLElement>(`[data-testid="dest-${id}"]`);
    // the plan's own mark, hidden from assistive tech, and no button
    expect(row?.querySelector(`svg[data-plan="${plan}"]`)?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(row?.querySelector("button")).toBeNull();
  }
  // never the old bare rows
  expect(pane(el).textContent).not.toContain("To Claude, on your plan");
});

test("Brave Search waits behind Web search's info icon, opens below it in plain words, and a press on it never flips the switch", async () => {
  atWeb();
  const { el, transport } = await mount({ tools: ON });
  const row = switchNamed(el, "Web search")?.closest<HTMLElement>(".set-row");
  const info = tipButton(row!, "More about Brave Search");
  expect(info).not.toBeNull();
  // outside the switch's label
  expect(info?.closest("label")).toBeNull();
  expect(document.body.textContent).not.toContain(BRAVE);
  await act(async () => info?.click());
  await act(async () => settled());
  expect(document.body.textContent).toContain(BRAVE);
  expect(document.body.textContent).not.toContain("subprocessor");
  const popup = [...document.querySelectorAll<HTMLElement>("[data-side]")].find((p) =>
    p.textContent?.includes(BRAVE),
  );
  expect(popup?.getAttribute("data-side")).toBe("bottom");
  // every button on the page has a name
  const nameOf = (b: Element) =>
    b.getAttribute("aria-label") ??
    (b.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join("")
      .trim() ??
    "";
  for (const b of document.querySelectorAll("button, [role='button']"))
    expect(nameOf(b) || b.textContent?.trim(), b.outerHTML).toBeTruthy();
  expect(transport.only("next_command")).toEqual([]);
  expect(switchNamed(el, "Web search")?.getAttribute("aria-checked")).toBe("true");
});

test("the group's note leads with the calm truth, once, under its head", async () => {
  const { el } = await mount();
  expect(el.querySelectorAll('[data-testid^="dest-"]').length).toBeGreaterThanOrEqual(2);
  const text = pane(el).textContent ?? "";
  expect(text.split(LEAD).length - 1).toBe(1);
  const note = [...el.querySelectorAll(".set-group-note")].find((n) => n.textContent === LEAD);
  expect(note?.closest("section")?.querySelector("h3")?.textContent).toBe(
    "What leaves this computer",
  );
  expect(text).not.toContain("Questions, the documents' parts they need");
});

test("with Claude's limits alone, only Claude's row shows", async () => {
  const { el } = await mount({ limits: { claude: PLAN } });
  expect(el.querySelector('[data-testid="dest-claude"]')).not.toBeNull();
  expect(el.querySelector('[data-testid="dest-codex"]')).toBeNull();
  // and the web's line names Claude alone
  expect(rowText(el, "websites")).toBe(`Web search and websites${WEB_LINE("Claude")}`);
});

test("run 3: Privacy keeps what's about data; the tools' switches stand in Web and views, named on the side", async () => {
  const { el } = await mount({
    tools: ON,
    privacy: { counts: true, crash_reports: false, counts_started: true },
  });
  // Privacy: the plans' rows and the counts' switch, and none of the web's
  expect(pane(el).querySelector("h2")?.textContent).toBe("Privacy");
  for (const name of ["Web search", "Browser", "Interactive views in answers"])
    expect(switchNamed(el, name)).toBeNull();
  expect(pane(el).textContent).not.toContain("On the web");
  expect(switchNamed(el, "Send anonymous counts")).not.toBeNull();
  // Web and views, after Privacy's move, with its lead
  const nav = [...el.querySelectorAll(".set-nav-name")].map((n) => n.textContent);
  expect(nav).toContain("Web and views");
  await act(async () => {
    history.replaceState(null, "", "/settings.html#web");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  await act(async () => settled());
  expect(pane(el).querySelector("h2")?.textContent).toBe("Web and views");
  expect(el.querySelector(".set-pane-lead")?.textContent).toBe(
    "What Clauseo can use beyond your documents.",
  );
  for (const name of ["Web search", "Browser", "Interactive views in answers"])
    expect(switchNamed(el, name)).not.toBeNull();
  expect(switchNamed(el, "Send anonymous counts")).toBeNull();
});

test("without the tools from the host, no On the web group and no switch", async () => {
  atWeb();
  const { el } = await mount();
  expect(pane(el).textContent).not.toContain("On the web");
  expect(pane(el).querySelector('[role="switch"]')).toBeNull();
});

test("with the tools, each switch shows its value, and a flip sends set_tool_settings with its key", async () => {
  atWeb();
  const { el, transport } = await mount({
    tools: { web_search: false, browser: true, views: true },
  });
  expect(pane(el).textContent).toContain("On the web");
  expect(pane(el).textContent).toContain("Changes apply to new conversations.");
  const search = switchNamed(el, "Web search");
  const browser = switchNamed(el, "Browser");
  expect(search?.getAttribute("aria-checked")).toBe("false");
  expect(browser?.getAttribute("aria-checked")).toBe("true");
  await act(async () => search?.click());
  await act(async () => settled());
  await act(async () => browser?.click());
  await act(async () => settled());
  expect(transport.only("next_command").map((c) => c.command)).toEqual([
    { set_tool_settings: { patch: { web_search: true } } },
    { set_tool_settings: { patch: { browser: false } } },
  ]);
  expect(switchNamed(el, "Web search")?.getAttribute("aria-checked")).toBe("true");
  expect(switchNamed(el, "Browser")?.getAttribute("aria-checked")).toBe("false");
});

const SEARCH_NOTE = "Search the web and read pages.";
const BROWSER_NOTE = "Clauseo uses it to open web pages. Runs on this computer.";
// the room popover's lock wording, one for both
const LOCKED = "Managed by firm";
// UEP-16, retired after #870: the browser runs without a website check, so this never shows
const NO_CHECK = "Not available yet";
/** A tool row's leading glyph, and the state drawn on it: a slash for off, a lock for a firm's lock, neither for on. */
const glyphOf = (row: Element | null | undefined) => {
  const svg = row?.querySelector('[data-part="icon"] svg');
  if (svg === null || svg === undefined) return null;
  if (svg.querySelector('[data-part="slash"]') !== null) return "off";
  if (svg.querySelector('[data-part="lock"]') !== null) return "locked";
  return "on";
};

test("a locked key's switch is disabled, shows the host's value, gives the lock's reason for its note, and a press sends nothing", async () => {
  atWeb();
  const { el, transport } = await mount({
    tools: { web_search: false, browser: true, views: true },
    locked: ["tools.web_search"],
  });
  const search = switchNamed(el, "Web search");
  const searchRow = search?.closest(".set-row");
  expect(search?.hasAttribute("data-disabled")).toBe(true);
  expect(search?.getAttribute("aria-checked")).toBe("false");
  expect(searchRow?.textContent).not.toContain(SEARCH_NOTE);
  expect(searchRow?.textContent).toBe(`Web search${LOCKED}`);
  expect(searchRow?.textContent).not.toContain("organisation");
  const browserRow = switchNamed(el, "Browser")?.closest(".set-row");
  expect(browserRow?.textContent).not.toContain(LOCKED);
  await act(async () => search?.click());
  await act(async () => settled());
  expect(transport.only("next_command")).toEqual([]);
  expect(search?.getAttribute("aria-checked")).toBe("false");
});

test("unlocked, a switch keeps its note and gives no lock's reason", async () => {
  atWeb();
  const { el } = await mount({ tools: ON });
  const searchRow = switchNamed(el, "Web search")?.closest(".set-row");
  expect(searchRow?.textContent).toContain(SEARCH_NOTE);
  expect(searchRow?.textContent).not.toContain(LOCKED);
});

test("the websites' row follows the plans' rows, shows without the tools or with either on, and names typing only with the browser on", async () => {
  for (const tools of [
    undefined,
    ON,
    { web_search: false, browser: true, views: true },
    { web_search: true, browser: false, views: true },
  ]) {
    const { el } = await mount(tools === undefined ? {} : { tools });
    const row = el.querySelector('[data-testid="dest-websites"]');
    const typed = tools?.browser === true ? BROWSER_LINE : "";
    expect(row?.textContent).toBe(
      `Web search and websites${WEB_LINE("Claude and ChatGPT")}${typed}`,
    );
    expect(row?.querySelector("button")).toBeNull();
    expect(
      row
        ?.closest(".set-row")
        ?.previousElementSibling?.querySelector("[data-testid]")
        ?.getAttribute("data-testid"),
    ).toMatch(/^dest-(claude|codex)$/);
    await unmount();
  }
});

test("each tool row leads with its glyph, hidden from assistive tech, the state drawn on it", async () => {
  atWeb();
  const { el } = await mount({ tools: { web_search: true, browser: false, views: true } });
  const searchRow = switchNamed(el, "Web search")?.closest(".set-row");
  const browserRow = switchNamed(el, "Browser")?.closest(".set-row");
  expect(glyphOf(searchRow)).toBe("on");
  expect(glyphOf(browserRow)).toBe("off");
  for (const row of [searchRow, browserRow]) {
    const svg = row?.querySelector('[data-part="icon"] svg');
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("width")).toBe("16");
  }
  // the glyph follows a flip
  await act(async () => switchNamed(el, "Browser")?.click());
  await act(async () => settled());
  expect(glyphOf(switchNamed(el, "Browser")?.closest(".set-row"))).toBe("on");
  // the switch's name is the tool's alone
  const label = switchNamed(el, "Web search")?.closest(".set-row")?.querySelector("label");
  expect(label?.textContent).toBe("Web search");
});

test("a locked tool's glyph carries the lock", async () => {
  atWeb();
  const { el } = await mount({ tools: ON, locked: ["tools.web_search"] });
  expect(glyphOf(switchNamed(el, "Web search")?.closest(".set-row"))).toBe("locked");
  expect(glyphOf(switchNamed(el, "Browser")?.closest(".set-row"))).toBe("on");
});

test("each tool row says one helper line at most, in every state", async () => {
  atWeb();
  for (const state of [
    { tools: ON },
    { tools: { web_search: false, browser: false, views: true } },
    { tools: ON, locked: ["tools.web_search", "tools.browser"] },
  ]) {
    const { el } = await mount(state);
    for (const name of ["Web search", "Browser"]) {
      const row = switchNamed(el, name)?.closest(".set-row");
      const label = row?.querySelector("label")?.textContent ?? "";
      expect(row?.textContent?.startsWith(label)).toBe(true);
      expect([SEARCH_NOTE, BROWSER_NOTE, LOCKED]).toContain(row?.textContent?.slice(label.length));
    }
    await unmount();
  }
});

test("with both tools off, no websites' row", async () => {
  const { el } = await mount({ tools: { web_search: false, browser: false, views: true } });
  expect(el.querySelector('[data-testid="dest-websites"]')).toBeNull();
  expect(pane(el).textContent).not.toContain("Search words");
});

/** Clauseo's case-law connector listed, in the given status, its switch on unless `available` is false. */
const caseLaw = (
  status: ConnectorsState["connectors"][number]["status"],
  available = true,
): ConnectorsState => ({
  available,
  locked: false,
  connectors: [{ id: "case-law", name: "Clauseo Case Law", packs: [], status }],
});

test("Clauseo's case-law row shows while that connector is on and added, out of credit too, never signed out", async () => {
  const states: [ConnectorsState | undefined, boolean][] = [
    [undefined, false],
    [caseLaw("not_added"), false],
    [caseLaw("signed_out"), false],
    [caseLaw({ signed_in: { low: false } }, false), false],
    [caseLaw({ signed_in: { low: false } }), true],
    [caseLaw({ out_of_credit: {} }), true],
    [caseLaw({ error: { message: "refused" } }), true],
  ];
  for (const [connectors, shown] of states) {
    const { el } = await mount(connectors === undefined ? {} : { connectors });
    expect(rowText(el, "case-law")).toBe(
      shown ? `Indian case law, by Clauseo${CASE_LAW_LINE("Claude and ChatGPT")}` : null,
    );
    if (shown)
      expect(
        el
          .querySelector('[data-testid="dest-case-law"]')
          ?.closest(".set-row")
          ?.previousElementSibling?.querySelector("[data-testid]")
          ?.getAttribute("data-testid"),
      ).toBe("dest-websites");
    await unmount();
  }
});

test.each([true, false])(
  "the Browser switch gives its helper whether on or off (%s), and never Not available yet",
  async (on) => {
    atWeb();
    const { el } = await mount({ tools: { web_search: true, browser: on, views: true } });
    expect(pane(el).textContent).not.toContain(NO_CHECK);
    expect(switchNamed(el, "Browser")?.closest(".set-row")?.textContent).toBe(
      `Browser${BROWSER_NOTE}`,
    );
  },
);

test.each(["mac", "linux", "windows"] as const)(
  "on %s, the Browser switch says Claude and ChatGPT use it, and that the browser runs on this computer",
  async (platform) => {
    atWeb();
    const { el } = await mount({ tools: ON, platform });
    const row = switchNamed(el, "Browser")?.closest(".set-row");
    expect(row?.textContent).toBe(
      "BrowserClauseo uses it to open web pages. Runs on this computer.",
    );
    expect(row?.querySelector("label")?.textContent).toBe("Browser");
  },
);

test("on Windows, the Browser row shows beside Web search's, both on", async () => {
  atWeb();
  const { el } = await mount({ tools: ON, platform: "windows" });
  expect(pane(el).textContent).toContain("On the web");
  expect(switchNamed(el, "Browser")?.getAttribute("aria-checked")).toBe("true");
  expect(switchNamed(el, "Web search")?.getAttribute("aria-checked")).toBe("true");
});

test("the websites' row shows while either tool is on, on Windows as elsewhere", async () => {
  const websites = async (tools: ToolsSettingsView, platform: Platform) => {
    const { el } = await mount({ tools, platform });
    const shown = el.querySelector('[data-testid="dest-websites"]') !== null;
    await unmount();
    return shown;
  };
  for (const platform of ["windows", "mac"] as const) {
    // Web search on: the websites' row shows, browser or no
    expect(await websites({ web_search: true, browser: true, views: true }, platform)).toBe(true);
    expect(await websites({ web_search: true, browser: false, views: true }, platform)).toBe(true);
    // Web search off: the browser alone keeps the row
    expect(await websites({ web_search: false, browser: true, views: true }, platform)).toBe(true);
    expect(await websites({ web_search: false, browser: false, views: true }, platform)).toBe(
      false,
    );
  }
});

test("Privacy's nav icon is neither the web's globe nor the Safe workspace's lock", () => {
  const privacy = SECTIONS.find((s) => s.id === "privacy");
  expect(privacy?.icon).toBeDefined();
  expect(privacy?.icon).not.toBe(IconWebsite);
  expect(privacy?.icon).not.toBe(IconSafeWorkspace);
});

test("without the case-law connector, the section says nothing of Indian Kanoon, in either state", async () => {
  for (const state of [{}, { tools: ON }]) {
    const { el } = await mount(state);
    expect(pane(el).textContent).not.toContain("Kanoon");
    await unmount();
  }
});

test("axe finds nothing on Privacy with the switches, one locked, and an info tip open", async () => {
  const { el } = await mount({ tools: ON, locked: ["tools.browser"] });
  await act(async () => tipButton(el, "More about Brave Search")?.click());
  await act(async () => settled());
  const results = await axe.run(document, { resultTypes: ["violations"] });
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("a write the host refuses (settings.locked) leaves the switch where it was, and says nothing new", async () => {
  atWeb();
  const { el, transport } = await mount({ tools: ON, refuse: true });
  const before = pane(el).textContent;
  await act(async () => switchNamed(el, "Web search")?.click());
  await act(async () => settled());
  expect(transport.only("next_command")).toHaveLength(1);
  expect(switchNamed(el, "Web search")?.getAttribute("aria-checked")).toBe("true");
  expect(pane(el).textContent).toBe(before);
});

const COUNTS = "Send anonymous counts";
const COUNTS_NOTE =
  "How many questions, which features, how long answers take. Never your documents, your questions or the answers." +
  " If Clauseo crashes, a short crash report goes with them, never anything from your documents.";
const PRIVACY_ON: PrivacySettings = { counts: true, crash_reports: false, counts_started: true };

test("without the privacy switches from the host, no anonymous counts' switch", async () => {
  const { el } = await mount({ tools: ON });
  expect(switchNamed(el, COUNTS)).toBeNull();
});

test("the anonymous counts' switch says the first run's words, shows the host's value, and a flip sends set_privacy_settings", async () => {
  const { el, transport } = await mount({ privacy: PRIVACY_ON });
  const counts = switchNamed(el, COUNTS);
  expect(counts?.closest(".set-row")?.textContent).toBe(`${COUNTS}${COUNTS_NOTE}`);
  expect(counts?.getAttribute("aria-checked")).toBe("true");
  await act(async () => counts?.click());
  await act(async () => settled());
  expect(transport.only("next_command").map((c) => c.command)).toEqual([
    { set_privacy_settings: { patch: { counts: false } } },
  ]);
  expect(switchNamed(el, COUNTS)?.getAttribute("aria-checked")).toBe("false");
  await act(async () => switchNamed(el, COUNTS)?.click());
  await act(async () => settled());
  expect(
    transport
      .only("next_command")
      .map((c) => c.command)
      .at(-1),
  ).toEqual({
    set_privacy_settings: { patch: { counts: true } },
  });
});

test("a firm's lock on privacy.counts shows the switch off and disabled, says so, and a press sends nothing", async () => {
  const { el, transport } = await mount({
    privacy: { ...PRIVACY_ON, counts: false },
    locked: ["privacy.counts"],
  });
  const counts = switchNamed(el, COUNTS);
  expect(counts?.getAttribute("aria-checked")).toBe("false");
  expect(counts?.hasAttribute("data-disabled")).toBe(true);
  expect(counts?.closest(".set-row")?.textContent).toBe(`${COUNTS}${COUNTS_NOTE}${LOCKED}`);
  await act(async () => counts?.click());
  await act(async () => settled());
  expect(transport.only("next_command")).toEqual([]);
});

test("the other window's change to the counts reaches the switch live", async () => {
  const { el, transport } = await mount({ privacy: PRIVACY_ON });
  expect(switchNamed(el, COUNTS)?.getAttribute("aria-checked")).toBe("true");
  await act(async () =>
    transport.settingsChanged({ ui: UI, locked: [], privacy: { ...PRIVACY_ON, counts: false } }),
  );
  expect(switchNamed(el, COUNTS)?.getAttribute("aria-checked")).toBe("false");
});

test("under What leaves this computer's rows, one line says what Clauseo fetches by itself, at start and from time to time", async () => {
  for (const state of [{}, { tools: { web_search: false, browser: false, views: true } }]) {
    const { el } = await mount(state);
    const foot = el.querySelector('[data-testid="group-foot"]');
    expect(foot?.textContent).toBe(STARTS);
    expect(foot?.closest("section")?.querySelector("h3")?.textContent).toBe(
      "What leaves this computer",
    );
    // after the plate of rows, not among them
    expect(foot?.previousElementSibling?.classList.contains("set-plate")).toBe(true);
    expect((pane(el).textContent ?? "").split(STARTS).length - 1).toBe(1);
    await unmount();
  }
});

/** The tools, interactive views (`tools.views`) on or off. */
const WITH_VIEWS = (views: boolean): ToolsSettingsView => ({ ...ON, views });
const VIEWS = "Interactive views in answers";

test("the interactive views' switch stands under the browser's, on by the host's word, and a flip sends set_tool_settings { views }", async () => {
  atWeb();
  const { el, transport } = await mount({ tools: WITH_VIEWS(true) });
  const views = switchNamed(el, VIEWS);
  expect(views?.getAttribute("aria-checked")).toBe("true");
  const row = views?.closest(".set-row");
  expect(row?.textContent).toContain(
    "Chronologies, charts and tables you can sort, in the answer. Sealed off from the web.",
  );
  expect(row?.textContent).toContain("Changes apply to new conversations.");
  expect(glyphOf(row)).toBe("on");
  // after the browser's row, in the pane's order
  const browser = switchNamed(el, "Browser")!;
  expect(browser.compareDocumentPosition(views!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await act(async () => views?.click());
  await act(async () => settled());
  expect(transport.only("next_command").map((c) => c.command)).toEqual([
    { set_tool_settings: { patch: { views: false } } },
  ]);
});

test("a firm's lock on tools.views shows the switch disabled with the lock's reason, and a press sends nothing", async () => {
  atWeb();
  const { el, transport } = await mount({ tools: WITH_VIEWS(false), locked: ["tools.views"] });
  const views = switchNamed(el, VIEWS);
  expect(views?.hasAttribute("data-disabled")).toBe(true);
  expect(views?.getAttribute("aria-checked")).toBe("false");
  const row = views?.closest(".set-row");
  expect(row?.textContent).toBe(`${VIEWS}${LOCKED}`);
  expect(glyphOf(row)).toBe("locked");
  await act(async () => views?.click());
  await act(async () => settled());
  expect(transport.only("next_command")).toEqual([]);
});

// Model training (run 4): each plan's training switch as first start draws it, the Open button, and the lawyer's tick
// as this computer keeps it (training-off.ts), "You switched it off" once ticked, so a lawyer who passed it by comes back
test("Model training: a row per plan, Claude's ticked reads You switched it off, ChatGPT's not, and Open opens its page", async () => {
  localStorage.setItem("clauseo.training-off", JSON.stringify({ claude: true }));
  const { el, transport } = await mount();
  const group = [...el.querySelectorAll("section")].find((s) =>
    s.textContent?.startsWith("Model training"),
  );
  const rows = [...(group?.querySelectorAll<HTMLElement>('[data-testid="training-row"]') ?? [])];
  const tick = (i: number) => rows[i]?.querySelector('[data-testid="training-tick"]')?.textContent;
  const box = (i: number) => rows[i]?.querySelector<HTMLElement>('[role="checkbox"]');
  expect(rows.map((r) => r.dataset["plan"])).toEqual(["claude", "chatgpt"]);
  expect(tick(0)).toBe("You switched it off");
  expect(box(0)?.getAttribute("aria-checked")).toBe("true");
  expect(tick(1)).toBe("I've switched it off");
  expect(box(1)?.getAttribute("aria-checked")).toBe("false");
  await act(async () =>
    rows[1]?.querySelector<HTMLElement>('[data-testid="training-open"]')?.click(),
  );
  // a page of the app's fixed list, by name: this window has no open_external (0028), which would refuse it
  expect(transport.knownPages()).toEqual(["chatgpt_data_controls"]);
  expect(transport.only("open_external")).toEqual([]);
  // ticked here, it is kept for the first start's panel too
  await act(async () => box(1)?.click());
  expect(JSON.parse(localStorage.getItem("clauseo.training-off") ?? "null")).toEqual({
    claude: true,
    chatgpt: true,
  });
  expect(tick(1)).toBe("You switched it off");
});
