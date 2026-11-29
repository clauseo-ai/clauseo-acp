// @vitest-environment happy-dom
// The settings window follows its hash (U15, use-hash-section.ts): `#connectors` opens Tools with Clauseo connectors'
// panel once a state lists the connector, a later hash opens its section, each open a hash caused focuses the
// section's head, and a press on the side writes the hash without moving focus and drops the panel.
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { stubFonts } from "../room/thread/testing.ts";
import { mountSettings, SIGNED_IN, stateOf, type Rig } from "./sections/connectors-rig.tsx";
import { hashId, panelOf } from "./use-hash-section.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();
vi.mock("../transport/window-title.ts", () => ({ setWindowTitle: () => {} }));

let rig: Rig | null = null;

afterEach(async () => {
  await rig?.unmount();
  rig = null;
});

const head = (r: Rig) => r.el.querySelector("main h2");

/** The host's move of an open window: `location.hash = "connectors"`, and the event it fires. */
async function hostHash(id: string) {
  await act(async () => {
    history.replaceState(null, "", `/settings.html#${id}`);
    globalThis.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

const panel = (r: Rig) => r.el.querySelector('[data-testid="tools-clauseo-panel"]');

test("a hash is a section's id, #protection is the Safe workspace's, and #connectors is Tools' with its panel", () => {
  expect(hashId("#connectors")).toBe("tools");
  expect(panelOf("#connectors")).toBe("connectors");
  expect(panelOf("#tools")).toBeNull();
  expect(hashId("")).toBe("");
  expect(hashId("#protection")).toBe("workspace");
  expect(hashId("#workspace")).toBe("workspace");
  expect(hashId("#constructor")).toBe("constructor");
});

test("opened at #connectors before any state: Tools, its head focused, and the first state listing the connector opens Clauseo connectors", async () => {
  const r = await mountSettings({ hash: "#connectors" });
  rig = r;
  expect(head(r)?.textContent).toBe("Tools");
  expect(document.activeElement).toBe(head(r));
  expect(panel(r)).toBeNull();
  await r.play(stateOf({ status: SIGNED_IN }));
  expect(head(r)?.textContent).toBe("Tools");
  expect(panel(r)).not.toBeNull();
  expect(r.status()).toBe("10,000 credits left");
});

test("open on Appearance, a hashchange to #connectors opens Tools with Clauseo connectors and focuses its head", async () => {
  const r = await mountSettings({ state: stateOf({}), hash: "#appearance" });
  rig = r;
  expect(head(r)?.textContent).toBe("Appearance");
  (document.activeElement as HTMLElement | null)?.blur();
  await hostHash("connectors");
  expect(head(r)?.textContent).toBe("Tools");
  expect(panel(r)).not.toBeNull();
  expect(document.activeElement).toBe(head(r));
});

test("#connectors with a state listing none opens Tools' list, with no Clauseo card; the panel waits for a state listing it", async () => {
  const r = await mountSettings({
    state: { available: true, locked: false, connectors: [] },
    hash: "#connectors",
  });
  rig = r;
  expect(head(r)?.textContent).toBe("Tools");
  expect(panel(r)).toBeNull();
  expect(r.el.querySelector('[data-suggested="clauseo_case_law"]')).toBeNull();
  expect([...r.el.querySelectorAll(".set-nav-name")].map((n) => n.textContent)).not.toContain(
    "Connectors",
  );
  await r.play(stateOf({}));
  expect(panel(r)).not.toBeNull();
});

test("a press on the side writes the hash, moves no focus to the head, and Tools on the side opens its list, not the panel", async () => {
  const r = await mountSettings({ state: stateOf({}), hash: "#connectors" });
  rig = r;
  expect(panel(r)).not.toBeNull();
  await r.side("Appearance");
  expect(location.hash).toBe("#appearance");
  expect(document.activeElement).not.toBe(head(r));
  await r.side("Tools");
  expect(location.hash).toBe("#tools");
  expect(head(r)?.textContent).toBe("Tools");
  expect(document.activeElement).not.toBe(head(r));
  expect(panel(r)).toBeNull();
  expect(r.status()).toBe("Not added");
});

test("a second #connectors from the host while Tools' list shows opens the panel again", async () => {
  const r = await mountSettings({ state: stateOf({}), hash: "#connectors" });
  rig = r;
  const back = r.el.querySelector<HTMLButtonElement>('[data-testid="tools-clauseo-back"]');
  await act(async () => back?.click());
  expect(panel(r)).toBeNull();
  await hostHash("appearance");
  await hostHash("connectors");
  expect(panel(r)).not.toBeNull();
});
