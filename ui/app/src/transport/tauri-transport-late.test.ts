import { afterEach, describe, expect, test, vi } from "vitest";

// A listener that joins a window's app feed after the host's catch-up came: first start's suggested tools (their own
// chunk, in a room already subscribed) and a settings window's stores (made as React first renders, after the display
// subscribed). The host sends the tools view and the connector state whole, in that catch-up and again only on a
// change, so a late listener hears the last of each at once (app-last.ts). The Tauri core module is replaced as in
// tauri-transport-app-events.test.ts.
const opened: { onmessage: (m: unknown) => void }[] = [];
vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => false,
  invoke: async () => null,
  Channel: class {
    onmessage: (m: unknown) => void;
    constructor(onmessage: (m: unknown) => void) {
      this.onmessage = onmessage;
      opened.push(this);
    }
  },
}));

const { TauriTransport } = await import("./tauri-transport.ts");
const { toolsCommandsOf } = await import("../settings/sections/tools-model.ts");
const { connectorsStoreOf } = await import("../store/connectors.ts");

afterEach(() => {
  opened.length = 0;
});

const settle = () => new Promise((done) => setTimeout(done, 0));

const VIEW = {
  control: "lawyer",
  servers: [],
  importable: [],
  suggested: [
    {
      id: "lex_uk",
      name: "lex-uk",
      region: "united_kingdom",
      url: "https://lex.lab.i.ai.gov.uk/mcp",
      access: "open",
      cost: "free",
      first_start: true,
    },
  ],
};
const CONNECTORS = { available: true, locked: false, connectors: [] };

/** A transport whose window already subscribed the app feed and heard the host's catch-up. */
async function caughtUp() {
  const t = new TauriTransport({ warn: () => {}, nextFrame: () => {} });
  const early: unknown[] = [];
  await t.onAppEvent((e) => early.push(e)).ready;
  const send = (message: unknown) => opened.at(-1)!.onmessage(JSON.stringify(message));
  send({ settings_changed: {} });
  send({ connectors_changed: CONNECTORS });
  send({ mcp_tools_changed: { ...VIEW, servers: [{ name: "old" }] } });
  send({ mcp_tools_changed: VIEW });
  await settle();
  expect(early).toHaveLength(4);
  return { t, send };
}

describe("a late app listener", () => {
  test("hears the last tools view and connector state at once, and nothing else again", async () => {
    const { t } = await caughtUp();
    const heard: unknown[] = [];
    t.onAppEvent((e) => heard.push(e));
    expect(heard).toEqual([{ connectors_changed: CONNECTORS }, { mcp_tools_changed: VIEW }]);
  });

  test("then hears each change as it comes, once", async () => {
    const { t, send } = await caughtUp();
    const heard: unknown[] = [];
    t.onAppEvent((e) => heard.push(e));
    heard.length = 0;
    const next = { ...VIEW, suggested: [] };
    send({ mcp_tools_changed: next });
    expect(heard).toEqual([{ mcp_tools_changed: next }]);
  });

  test("Settings › Tools and first start's tools, asked for after the catch-up, have the host's view", async () => {
    const { t } = await caughtUp();
    const commands = toolsCommandsOf(t);
    expect(commands?.current()).toEqual(VIEW);
  });

  test("the connectors store, made after the catch-up, has the host's state", async () => {
    const { t } = await caughtUp();
    const store = connectorsStoreOf(t);
    expect(store.heard()).toBe(true);
    expect(store.state()).toEqual(CONNECTORS);
  });
});
