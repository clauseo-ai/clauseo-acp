// Set-up first (Rohan's run of the signed Mac build, 2026-11-29: the first screen asked for a folder before the sign-in
// a lawyer can't skip): until a plan can answer (installed and signed in), the first screen holds the set-up in the
// question's place under the lede, one step after another under headings in one face: the sign-in, then the Documents
// folder (the permissions step); and only then the folder, both its buttons quiet. Once a plan can answer, or while the
// new matter form is open, the plans are back at the foot and Open the folder leads.
// @vitest-environment happy-dom
import { expect, test } from "vitest";
import type { PermissionRow, PermissionsHost } from "./permissions-host.ts";
import {
  CLAUDE,
  CODEX,
  READY,
  SIGNED_IN,
  allById,
  button,
  byId,
  install,
  mountFirstRun,
  press,
  signIn,
} from "./rig.tsx";

const FRESH = [
  install(CLAUDE, { missing: { download_bytes: 112_000_000 } }),
  signIn(CLAUDE, { signed_out: {} }),
  install(CODEX, { missing: { download_bytes: 139_000_000 } }),
  signIn(CODEX, { signed_out: {} }),
];
const DOCS: PermissionRow = {
  id: "files_documents",
  state: "not_asked",
  folder: "Documents",
  settings_path: null,
  note: null,
};
const docsHost = (): PermissionsHost => ({
  list: async () => [DOCS],
  ask: async () => ({ ...DOCS, state: "granted" }),
});

const column = () => document.querySelector(".fl-ask");
const foot = () => document.querySelector(".fl-foot");
const rowsIn = (el: Element | null) =>
  [...(el?.querySelectorAll<HTMLElement>('[data-testid="plan-row"]') ?? [])].map(
    (r) => r.dataset["agent"],
  );
/** Whether `a` comes before `b` in the page. */
const before = (a: Element | null, b: Element | null) =>
  a !== null &&
  b !== null &&
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ===
    Node.DOCUMENT_POSITION_FOLLOWING;
/** Open the folder raised and large, the screen's lead, or quiet. */
const leads = () => byId("open-folder")?.className.includes("fl-open-quiet") === false;

test("a fresh computer: the sign-in comes first under the lede, then Documents, then the folder, quiet", async () => {
  await mountFirstRun({ matters: [], first: FRESH, permissions: docsHost() });
  expect(rowsIn(column())).toEqual([CLAUDE, CODEX]);
  expect(rowsIn(foot())).toEqual([]);
  const setUp = byId("first-setup");
  expect(setUp?.textContent).toContain(
    "Sign in with the plan you pay for: Claude, ChatGPT or both.",
  );
  // one set-up, its steps one after another, each under its own heading in the same face: the sign-in, then Documents
  expect(
    [...(setUp?.querySelectorAll("h2") ?? [])].map((h) => [h.className, h.textContent]),
  ).toEqual([
    ["fl-step-head", "Sign in with the plan you pay for: Claude, ChatGPT or both."],
    ["fl-perms-head", "Before your first matter"],
  ]);
  expect(setUp?.contains(byId("permissions-step"))).toBe(true);
  expect(setUp?.contains(byId("open-folder"))).toBe(false);
  // the order on the page: Sign in, the Documents folder's Allow, then Open the folder and Start a new matter
  const claude = button("Sign in with Claude");
  const step = byId("permissions-step");
  expect(step).not.toBeNull();
  expect(before(claude, step)).toBe(true);
  expect(before(step, byId("open-folder"))).toBe(true);
  expect(before(byId("open-folder"), byId("start-new-matter"))).toBe(true);
  // the folder still opens before a sign-in, but nothing raised asks for it
  expect(leads()).toBe(false);
  expect(byId("open-folder")?.hasAttribute("disabled")).toBe(false);
  // the fine print and each plan's live region stay at the foot
  expect(foot()?.querySelectorAll('[data-testid="install-said"]').length).toBe(2);
  expect(foot()?.contains(byId("counts-switch"))).toBe(true);
});

test("a sign-in that failed is still set-up: its row stays first, and the folder stays quiet", async () => {
  await mountFirstRun({
    matters: [],
    first: [
      install(CLAUDE, READY),
      signIn(CLAUDE, { failed: { code: "agent.key_denied", at: 0 } }),
      ...FRESH.slice(2),
    ],
  });
  expect(rowsIn(column())).toEqual([CLAUDE, CODEX]);
  expect(leads()).toBe(false);
});

test("a download that finished here before the sign-in is still set-up: Claude's Sign in stays first", async () => {
  await mountFirstRun({
    matters: [],
    first: [
      install(CLAUDE, "installing"),
      install(CLAUDE, READY),
      signIn(CLAUDE, { signed_out: {} }),
      ...FRESH.slice(2),
    ],
  });
  expect(rowsIn(column())).toEqual([CLAUDE, CODEX]);
  expect(column()?.contains(button("Sign in with Claude"))).toBe(true);
  expect(leads()).toBe(false);
});

test("once a plan can answer the plans go back to the foot and Open the folder leads", async () => {
  await mountFirstRun({
    matters: [],
    first: [install(CLAUDE, READY), signIn(CLAUDE, SIGNED_IN), ...FRESH.slice(2)],
  });
  expect(byId("first-setup")).toBeNull();
  expect(rowsIn(column())).toEqual([]);
  expect(rowsIn(foot())).toEqual([CLAUDE, CODEX]);
  expect(foot()?.textContent).toContain("Claude is ready");
  expect(leads()).toBe(true);
});

test("the new matter form before a sign-in: the plans wait at the foot, their Sign in still there", async () => {
  await mountFirstRun({ matters: [], first: FRESH });
  await press(byId("start-new-matter"));
  expect(byId("first-setup")).toBeNull();
  expect(rowsIn(foot())).toEqual([CLAUDE, CODEX]);
  expect(allById("plan-row").length).toBe(2);
  expect(foot()?.contains(button("Sign in with Claude"))).toBe(true);
});
