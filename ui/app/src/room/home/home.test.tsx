// @vitest-environment happy-dom
// Home (home-place.ts, home-row.tsx, home.tsx) in the real room over FakeTransport: its row on the rail's foot opens the
// start screen in the centre, titled Home, the wall hidden, with the first screen's two ways in, the matters opened last
// and the conversations active last; a row opened leaves Home for what it names; the suggested tools stand there though
// first start put them away; and the screen's chunk is not loaded until Home opens.
import { afterEach, expect, test, vi } from "vitest";
import { uuid } from "../../testing/stream-script.ts";
import type { MatterSummary, ThreadSummary } from "../../transport/protocol.ts";
import { detailed, fakeNext } from "../fake-next.ts";
import { provideTools } from "../../settings/sections/tools-model.ts";
import { FakeTools, SUGGESTED } from "../../settings/sections/tools-fake.ts";
import { forgetToolsPutAway } from "../first-run/first-tools-put-away.ts";
import { mountRoom, THE_MATTER, type Harness } from "../thread/harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  localStorage.clear();
  forgetToolsPutAway();
  vi.restoreAllMocks();
});

const NOW = Date.now();
const OTHER: MatterSummary = { matter: uuid(7, 2), name: "Kapoor Exports", kind: "folder" };

const thread = (n: number, matter: MatterSummary, title: string, at: number): ThreadSummary => ({
  thread: uuid(n, 1),
  matter: matter.matter,
  agent: "claude-acp",
  status: "idle",
  title,
  last_activity: at,
});

const THREADS = [
  thread(1, THE_MATTER, "Bail conditions", NOW - 60_000),
  thread(2, OTHER, "Export credit terms", NOW - 5_000),
];

async function mount() {
  const next = fakeNext({
    matters: () => [
      detailed(THE_MATTER, { last_opened: NOW, last_activity: NOW - 60_000 }),
      detailed(OTHER, { last_opened: NOW - 3_600_000, last_activity: NOW - 5_000 }),
    ],
    threads: (m) => THREADS.filter((t) => t.matter === m),
    frames: true,
  });
  h = await mountRoom({ matters: [THE_MATTER, OTHER], threads: THREADS, next });
  provideTools(
    h.transport,
    new FakeTools({ control: "lawyer", servers: [], suggested: SUGGESTED }),
  );
  return h;
}

const texts = (id: string) => h!.all(id).map((e) => e.textContent);

/** Presses Home's row and waits for its chunk. */
async function openHome() {
  await h!.click(h!.one("home-entry"));
  await vi.waitFor(() => expect(h!.one("home")).not.toBeNull());
  await h!.settle();
}

test("Home's row opens the start screen in the centre: its two ways in, the recent matters and conversations", async () => {
  await mount();
  expect(h!.one("home")).toBeNull();
  const entry = h!.one("home-entry");
  expect(entry?.textContent).toBe("Home");
  await openHome();
  expect(entry?.getAttribute("aria-current")).toBe("page");
  expect(h!.one("home-open-folder")?.textContent).toBe("Open the folder for a matter");
  expect(h!.one("home-new-matter")?.textContent).toBe("New matter");
  // the matters opened last, the latest first; the conversations active last, each with its matter
  expect(texts("home-matter")).toEqual(["Sharma v. State of Delhi", "Kapoor Exports"]);
  // each name in the row's title, which a long name cuts with "…" as the conversations' rows do
  expect(h!.all("home-matter").map((r) => r.querySelector(".home-row-title")?.textContent)).toEqual(
    ["Sharma v. State of Delhi", "Kapoor Exports"],
  );
  expect(texts("home-conversation")).toEqual([
    "Export credit termsKapoor Exports",
    "Bail conditionsSharma v. State of Delhi",
  ]);
  // each matter's name in the row's note, which a long name cuts with "…" too (css.test.ts)
  expect(
    h!.all("home-conversation").map((r) => r.querySelector(".home-row-note")?.textContent),
  ).toEqual(["Kapoor Exports", "Sharma v. State of Delhi"]);
});

test("a conversation opened from Home leaves it for that conversation", async () => {
  await mount();
  await openHome();
  await h!.click(h!.all("home-conversation")[1] ?? null);
  await h!.settle();
  expect(h!.one("home")).toBeNull();
  expect(h!.one("home-entry")?.getAttribute("aria-current")).toBeNull();
});

test("the suggested tools stand on Home though first start put them away, with no Not now", async () => {
  localStorage.setItem("clauseo.first-tools-put-away", "1");
  await mount();
  await h!.click(h!.one("home-entry"));
  await h!.settle();
  await vi.waitFor(() =>
    expect(document.querySelector('[data-testid="first-tools"]')).not.toBeNull(),
  );
  expect(document.querySelector('[data-testid="first-tools-later"]')).toBeNull();
});
