// @vitest-environment happy-dom
// The rail, rendered with invented matters: date groups and Pinned, each status's words and dot, the current matter's
// conversations, finding a matter by name or client, and the first launch with no matters.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test } from "vitest";
import { DEFAULT_DISPLAY, showDisplay } from "../lib/display.ts";
import { Rail, type FindableRow, type MatterRowProps, type RailGroup } from "./rail.tsx";
import { matterStatus } from "./rail-words.ts";
import {
  IconAnswerReady,
  IconChecking,
  IconHistory,
  IconLocateFolder,
  IconNeedsPermission,
  IconPin,
  IconPlanLimit,
  IconQuestion,
  IconRemoveFromList,
  IconShowInFinder,
  IconStop,
} from "../icons/icons.tsx";
import { iconIn } from "../icons/icon-in.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
let root: Root | null = null;

async function mount(node: ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(node));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  for (const n of document.body.querySelectorAll("[data-base-ui-portal]")) n.remove();
  showDisplay({ ...DEFAULT_DISPLAY, motion: "reduced" });
});

const txt = (n: Element | null | undefined) => (n?.textContent ?? "").replace(/\u00a0/g, " ");
const rows = () => [...document.querySelectorAll<HTMLButtonElement>(".room-matter-row")];
const row = (name: string) => rows().find((r) => txt(r).includes(name));

const acme: MatterRowProps = {
  name: "Acme Ltd v. State",
  note: "Recovery suit, for the plaintiff",
  hint: "Acme Ltd v. State",
};
const bharat: MatterRowProps = {
  name: "Bharat Mills v. Union of India",
  note: "Customs writ",
  hint: "Bharat Mills",
  state: "pausedSet",
  at: "6:10 pm",
};
const trust: MatterRowProps = {
  name: "Rao Family Trust",
  note: "Trust deed",
  hint: "Rao Family Trust",
  state: "paused",
  at: "6:10 pm",
};

describe("the rail's matters", () => {
  test("pinned matters stand under the other groups, above the last (the rest), and empty groups don't show", async () => {
    const groups: RailGroup[] = [
      { when: "Needs you", matters: [bharat] },
      { when: "Working", matters: [] },
      { when: "Other matters", matters: [trust] },
    ];
    await mount(<Rail open groups={groups} pinned={[{ ...acme, pinned: true }]} scratch={{}} />);
    expect([...document.querySelectorAll(".room-when")].map((h) => h.textContent)).toEqual([
      "Needs you",
      "Pinned",
      "Other matters",
    ]);
    // Quick questions, the scratch matter, heads the list above every group
    expect(rows().map((r) => r.querySelector(".room-matter-name")?.textContent)).toEqual([
      "Quick questions",
      bharat.name,
      acme.name,
      trust.name,
    ]);
  });

  test("a paused matter says until when, in yellow only while its choice is open", async () => {
    await mount(<Rail open groups={[{ when: "Today", matters: [bharat, trust] }]} />);
    const set = row("Bharat Mills");
    const open = row("Rao Family Trust");
    expect(set?.dataset["state"]).toBe("pausedSet");
    expect(txt(set)).toContain("Paused until 6:10 pm");
    expect(set?.querySelector(".room-mark[data-waits]")).toBeNull();
    expect(open?.dataset["state"]).toBe("paused");
    expect(txt(open)).toContain("Limit reached. Continue at 6:10 pm?");
    expect(open?.querySelector(".room-mark[data-waits]")).not.toBeNull();
  });

  test("each status is led by its own 14 px icon, on a yellow disc only where the matter waits on the lawyer", async () => {
    const at = (state: NonNullable<MatterRowProps["state"]>): MatterRowProps => ({
      name: `Matter ${state}`,
      note: "",
      hint: state,
      state,
      at: "6:10 pm",
    });
    const states = [
      ["question", IconQuestion, true],
      ["permission", IconNeedsPermission, true],
      ["paused", IconPlanLimit, true],
      ["ready", IconAnswerReady, false],
      ["working", IconChecking, false],
      ["stopped", IconStop, false],
      ["pausedSet", IconPlanLimit, false],
      ["limit", IconPlanLimit, false],
      ["moved", IconLocateFolder, false],
    ] as const;
    await mount(<Rail open groups={[{ when: "Today", matters: states.map(([s]) => at(s)) }]} />);
    for (const [state, Icon, waits] of states) {
      const r = row(`Matter ${state}`);
      const mark = r?.querySelector(".room-mark");
      expect(mark?.getAttribute("aria-hidden"), state).toBe("true");
      expect(mark?.hasAttribute("data-waits"), state).toBe(waits);
      expect(iconIn(mark, Icon, waits ? 11 : 14), state).not.toBeNull();
      // the words still say the state
      expect(txt(r), state).toContain(
        (matterStatus("en", state, "6:10 pm") ?? "").replace(/\u00a0/g, " "),
      );
    }
  });

  test("an idle matter has no status line, and the words name the state's time", () => {
    expect(matterStatus("en", "idle", "")).toBeNull();
    expect(matterStatus("en", "working", "4:32 pm")).toBe("Answering. Expected by 4:32\u00a0pm");
    expect(matterStatus("en", "pausedSet", "")).toBe("Paused at the plan's limit");
    expect(matterStatus("en", "paused", "9:00 am", "Tuesday")).toBe(
      "Limit reached. Continue on Tuesday at 9:00\u00a0am?",
    );
    expect(matterStatus("en", "moved", "")).toBe("Folder moved");
  });

  test("a row pressed opens its matter, and New matter calls the host", async () => {
    const opened: string[] = [];
    let added = 0;
    await mount(
      <Rail
        open
        groups={[{ when: "Today", matters: [{ ...acme, onOpen: () => opened.push("acme") }] }]}
        onNewMatter={() => (added += 1)}
      />,
    );
    await act(async () => row("Acme")?.click());
    const add = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "New matter",
    );
    await act(async () => add?.click());
    expect(opened).toEqual(["acme"]);
    expect(added).toBe(1);
  });

  test("with no matters, the rail says so in one sentence, and only that", async () => {
    await mount(<Rail open groups={[{ when: "Matters", matters: [] }]} scratch={{}} />);
    expect(txt(document.body)).toContain("No matters yet");
    expect(txt(document.body)).toContain("Add a matter's folder.");
    expect(txt(document.body)).not.toContain("reads its documents");
    expect(document.querySelector(".room-groups")).toBeNull();
    expect(document.querySelector("[data-kind=scratch]")).not.toBeNull();
  });

  test("while no list is known (empty false) the rail says nothing of no matters, and without scratch it has no foot row", async () => {
    await mount(<Rail open groups={[{ when: "Matters", matters: [] }]} empty={false} />);
    expect(txt(document.body)).not.toContain("No matters yet");
    expect(txt(document.body)).not.toContain("Add a matter's folder.");
    expect(document.querySelector("[data-kind=scratch]")).toBeNull();
    expect(
      document.querySelector("[data-testid=new-matter], .room-rail-head button"),
    ).not.toBeNull();
  });

  test("Escape inside the rail reaches onEscape; Escape in Find with words clears them, keeps focus and goes no further", async () => {
    let escaped = 0;
    await mount(
      <Rail
        open
        groups={[{ when: "Today", matters: [acme] }]}
        find={{ all: [{ ...acme, client: "" }], recent: [] }}
        onEscape={() => (escaped += 1)}
        testIds={{ find: "find" }}
      />,
    );
    const input = document.querySelector<HTMLInputElement>("[data-testid=find]");
    await act(async () => input?.focus());
    await act(async () => {
      Reflect.set(HTMLInputElement.prototype, "value", "acme", input);
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const esc = () => new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
    await act(async () => input?.dispatchEvent(esc()));
    expect(input?.value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(escaped).toBe(0);
    await act(async () => input?.dispatchEvent(esc()));
    expect(document.activeElement).toBe(input);
    expect(escaped).toBe(1);
    await act(async () => row(acme.name)?.dispatchEvent(esc()));
    expect(escaped).toBe(2);
  });

  test("test ids land on New matter, the scratch row and each row, and rows key by id", async () => {
    await mount(
      <Rail
        open
        groups={[
          {
            when: "Matters",
            matters: [
              { ...acme, id: "m1", testIds: { row: "matter-row" } },
              { ...acme, id: "m2", testIds: { row: "matter-row" } },
            ],
          },
        ]}
        scratch={{}}
        testIds={{ newMatter: "new-matter", scratch: "scratch-matter" }}
      />,
    );
    expect(document.querySelector("[data-testid=new-matter]")?.textContent).toBe("New matter");
    expect(
      document
        .querySelector("[data-testid=scratch-matter] .room-matter-row")
        ?.getAttribute("data-kind"),
    ).toBe("scratch");
    // two matters of one name both stand, each with its state
    const found = document.querySelectorAll("[data-testid=matter-row]");
    expect(found).toHaveLength(2);
    expect(found[0]?.getAttribute("data-state")).toBe("idle");
  });

  test("a matter at the plan's limit says until when, muted, or that the reset wasn't given", async () => {
    const at = (state: "limit", t: string, day?: string): MatterRowProps => ({
      ...acme,
      name: `Limit ${t} ${day ?? ""}`,
      state,
      at: t,
      ...(day === undefined ? {} : { day }),
    });
    await mount(
      <Rail
        open
        groups={[
          {
            when: "Today",
            matters: [at("limit", "6:10 pm"), at("limit", "9:00 am", "Tuesday"), at("limit", "")],
          },
        ]}
      />,
    );
    const limits = rows().filter((r) => r.dataset["state"] === "limit");
    expect(limits.map((r) => txt(r.querySelector(".min-w-0")))).toEqual([
      "Limit reached until 6:10 pm",
      "Limit reached until Tuesday 9:00 am",
      "Limit reached",
    ]);
    for (const r of limits) {
      expect(r.querySelector(".room-mark:not([data-waits])")).not.toBeNull();
      expect(r.querySelector(".text-muted")).not.toBeNull();
    }
    expect(matterStatus("hi", "limit", "")).toBe("सीमा पूरी");
  });

  test("a working matter with no end time says Answering.", () => {
    expect(matterStatus("en", "working", "")).toBe("Answering.");
    expect(matterStatus("hi", "working", "")).toBe("उत्तर दिया जा रहा है।");
  });

  test("in Hindi, the rail's words are Hindi and the matters' names stay as filed", async () => {
    showDisplay({ ...DEFAULT_DISPLAY, motion: "reduced", lang: "hi" });
    await mount(<Rail open groups={[{ when: "आज", matters: [trust] }]} scratch={{}} />);
    expect(txt(document.body)).toContain("Rao Family Trust");
    expect(txt(document.body)).toContain("त्वरित प्रश्न");
    expect(txt(document.body)).not.toMatch(/पेंसिल|स्याही|चरण|कदम|(^|\s)मैं(\s|$)/);
  });
});

describe("a matter's actions", () => {
  const current = (p: Partial<MatterRowProps>): MatterRowProps => ({
    ...acme,
    current: true,
    conversations: [],
    ...p,
  });
  const menuLabels = () =>
    [...document.querySelectorAll("[role=menuitem], [role=menuitemcheckbox]")].map((n) =>
      txt(n).trim(),
    );
  const open = async () => {
    const more = document.querySelector<HTMLButtonElement>(".room-house-more");
    await act(async () => {
      more?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      more?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      more?.click();
    });
  };

  test("with no handlers, a row has no menu: no chevron and no context menu", async () => {
    await mount(<Rail open groups={[{ when: "Today", matters: [current({}), trust] }]} />);
    expect(document.querySelector(".room-house-more")).toBeNull();
    const press = (r: HTMLButtonElement | undefined) =>
      act(async () => {
        r?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      });
    await press(row("Rao Family Trust"));
    expect(menuLabels()).toEqual([]);
  });

  test("the current matter without conversations still carries the chevron, so its actions are reached by keyboard", async () => {
    await mount(
      <Rail
        open
        groups={[
          { when: "Today", matters: [current({ conversations: undefined, onPin: () => {} })] },
        ]}
      />,
    );
    expect(document.querySelector(".room-house-more")).not.toBeNull();
    expect(document.querySelector(".room-convs, [aria-label^='Conversations in']")).toBeNull();
    await open();
    expect(menuLabels()).toEqual(["Pin to the top"]);
  });

  test("a right-click on a row with a handler opens its menu", async () => {
    await mount(
      <Rail open groups={[{ when: "Today", matters: [{ ...trust, onPin: () => {} }] }]} />,
    );
    await act(async () => {
      row("Rao Family Trust")?.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
      );
    });
    expect(menuLabels()).toEqual(["Pin to the top"]);
  });

  test("each item shows only with its handler", async () => {
    const removed: string[] = [];
    await mount(
      <Rail
        open
        groups={[{ when: "Today", matters: [current({ onRemove: () => removed.push("acme") })] }]}
      />,
    );
    await open();
    expect(menuLabels()).toEqual([
      "Remove from the listThe folder and its documents stay where they are.",
    ]);
  });

  test("Locate folder stands only while the folder has moved; Show in Finder with onReveal", async () => {
    await mount(
      <Rail
        open
        groups={[
          {
            when: "Today",
            matters: [
              current({ state: "moved", onLocate: () => {}, onReveal: () => {}, onPin: () => {} }),
            ],
          },
        ]}
      />,
    );
    await open();
    expect(menuLabels()).toEqual(["Pin to the top", "Locate folder", "Show in Finder"]);
  });

  test("each action carries its 16 px icon before its name, hidden, so the name still names the item", async () => {
    await mount(
      <Rail
        open
        groups={[
          {
            when: "Today",
            matters: [
              current({
                state: "moved",
                onLocate: () => {},
                onReveal: () => {},
                onPin: () => {},
                onRemove: () => {},
              }),
            ],
          },
        ]}
      />,
    );
    await open();
    const items = [...document.querySelectorAll("[role=menuitem], [role=menuitemcheckbox]")];
    const icons = [IconPin, IconLocateFolder, IconShowInFinder, IconRemoveFromList];
    expect(items).toHaveLength(4);
    items.forEach((item, i) => {
      const svg = iconIn(item, icons[i] ?? IconPin, 16);
      expect(svg).not.toBeNull();
      expect(svg?.closest("[aria-hidden=true]")).not.toBeNull();
    });
    expect(menuLabels()[3]).toBe(
      "Remove from the listThe folder and its documents stay where they are.",
    );
  });
});

describe("the current matter's conversations", () => {
  test("one line each; only a question says its words, and the plan shows only where it differs", async () => {
    const current: MatterRowProps = {
      ...acme,
      current: true,
      conversations: [
        { id: "a", title: "Reply to the notice", agent: "Claude", current: true },
        { id: "b", title: "Draft plaint", agent: "Claude", state: "question" },
        { id: "c", title: "Limitation", agent: "ChatGPT", state: "working", at: "4:41 pm" },
        { id: "d", title: "Annexures", agent: "Claude", state: "waiting", behind: "Draft plaint" },
      ],
    };
    await mount(<Rail open groups={[{ when: "Today", matters: [current] }]} />);
    const convs = [...document.querySelectorAll(".room-conv:not(.room-conv-new)")];
    expect(convs).toHaveLength(4);
    for (const c of convs) expect(c.querySelectorAll(".room-conv-line")).toHaveLength(1);
    expect([...document.querySelectorAll(".room-conv-ask")].map((n) => n.textContent)).toEqual([
      "A question for you",
    ]);
    expect([...document.querySelectorAll(".room-conv-plan")].map((n) => n.textContent)).toEqual([
      "ChatGPT",
    ]);
    expect(
      document.querySelector("[aria-label='Conversations in Acme Ltd v. State']"),
    ).not.toBeNull();
    expect(txt(convs[3])).toContain("Waiting for 'Draft plaint'");
    expect(document.querySelector(".room-conv-new")?.textContent).toBe("New conversation");
  });
});

describe("finding a matter", () => {
  const all: FindableRow[] = [
    { ...acme, client: "Acme Ltd" },
    { ...trust, client: "Asha Rao" },
  ];
  const find = { all, recent: [acme] };

  test("the field stands on the sticky head; focused and empty it shows the recent matters", async () => {
    await mount(<Rail open groups={[{ when: "Today", matters: [trust] }]} find={find} />);
    expect(document.querySelector(".room-rail-head .room-find")).not.toBeNull();
    const input = document.querySelector<HTMLInputElement>(".room-find input");
    await act(async () => input?.focus());
    expect([...document.querySelectorAll(".room-when")].map((h) => h.textContent)).toEqual([
      "Recent",
    ]);
    expect(rows().map((r) => r.querySelector(".room-matter-name")?.textContent)).toContain(
      acme.name,
    );
  });

  test("words in the field find a matter by its client, and say why", async () => {
    await mount(
      <Rail open groups={[{ when: "Today", matters: [acme] }]} find={{ ...find, query: "asha" }} />,
    );
    expect([...document.querySelectorAll(".room-when")].map((h) => h.textContent)).toEqual([
      "Matching matters",
    ]);
    expect(txt(document.querySelector(".room-matter-match"))).toBe("Client, Asha Rao");
  });

  test("with no recent matters, the field focused and empty keeps the date groups", async () => {
    await mount(
      <Rail open groups={[{ when: "Matters", matters: [trust] }]} find={{ all, recent: [] }} />,
    );
    const input = document.querySelector<HTMLInputElement>(".room-find input");
    await act(async () => input?.focus());
    expect([...document.querySelectorAll(".room-when")].map((h) => h.textContent)).toEqual([
      "Matters",
    ]);
  });

  test("words that match nothing say so", async () => {
    await mount(
      <Rail
        open
        groups={[{ when: "Today", matters: [acme] }]}
        find={{ ...find, query: "zebra" }}
      />,
    );
    expect(txt(document.querySelector(".room-find-none"))).toContain("No matter matches 'zebra'.");
    expect(document.querySelector(".room-groups")).toBeNull();
  });

  test("the label and the no-match line say only what the search covers", async () => {
    const cases = [
      [undefined, "Find a matter by its name or client", "Search covers names and clients."],
      ["name", "Find a matter by its name", "Search covers names."],
      ["nameClient", "Find a matter by its name or client", "Search covers names and clients."],
    ] as const;
    for (const [covers, label, none] of cases) {
      await mount(
        <Rail
          open
          groups={[{ when: "Today", matters: [acme] }]}
          find={{ ...find, query: "zebra", ...(covers === undefined ? {} : { covers }) }}
        />,
      );
      expect(txt(document.querySelector(".room-find .sr-only"))).toBe(label);
      expect(txt(document.querySelector(".room-find-none"))).toContain(none);
      await act(async () => root?.unmount());
      host?.remove();
    }
  });
});

test("a conversation's status ends its line as the matters' icon, on a yellow disc only for a question or a permission, and says what needs the lawyer", async () => {
  await mount(
    <Rail
      open
      groups={[
        {
          when: "Today",
          matters: [
            {
              ...acme,
              current: true,
              conversations: [
                { id: "a", title: "Reply", agent: "Claude", current: true },
                { id: "b", title: "Plaint", agent: "Claude", state: "question" },
                { id: "c", title: "Limitation", agent: "Claude", state: "ready" },
                { id: "d", title: "Annexures", agent: "Claude", state: "stopped", at: "4:31 pm" },
                { id: "e", title: "Dates", agent: "Claude", state: "waiting", behind: "Plaint" },
                { id: "f", title: "Inspection", agent: "Claude", state: "permission" },
              ],
            },
          ],
        },
      ]}
    />,
  );
  const conv = (id: string) => document.querySelector(`.room-conv[data-conversation="${id}"]`);
  expect(conv("a")?.querySelector(".room-mark")).toBeNull();
  const cases = [
    ["b", IconQuestion, true],
    ["c", IconAnswerReady, false],
    ["d", IconStop, false],
    ["e", IconHistory, false],
    ["f", IconNeedsPermission, true],
  ] as const;
  for (const [id, Icon, waits] of cases) {
    const mark = conv(id)?.querySelector(".room-mark");
    expect(mark?.getAttribute("aria-hidden"), id).toBe("true");
    expect(mark?.hasAttribute("data-waits"), id).toBe(waits);
    expect(iconIn(mark, Icon, waits ? 11 : 14), id).not.toBeNull();
  }
  // the words still reach assistive technology
  expect(txt(conv("d"))).toContain("Stopped at 4:31 pm");
  // said plainly under the title: a permission as a question, in the hand's weight; an answer ready and a wait muted;
  // a stop only in the tooltip and the accessible name
  expect(txt(conv("f")?.querySelector(".room-conv-ask"))).toBe("Needs your permission");
  expect(txt(conv("b")?.querySelector(".room-conv-ask"))).toBe("A question for you");
  expect(txt(conv("c")?.querySelector(".room-conv-said"))).toBe("Answer ready");
  expect(conv("d")?.querySelector(".room-conv-ask, .room-conv-said")).toBeNull();
  expect(txt(conv("e")?.querySelector(".room-conv-said"))).toBe("Waiting for 'Plaint'");
});

test("a waiting conversation's mark and words sit on its own row, the open one too, never on the answering one's", async () => {
  await mount(
    <Rail
      open
      groups={[
        {
          when: "Today",
          matters: [
            {
              ...acme,
              current: true,
              conversations: [
                {
                  id: "a",
                  title: "Read every document",
                  agent: "Claude",
                  current: true,
                  state: "waiting",
                },
                {
                  id: "b",
                  title: "My client is the aggrieved party",
                  agent: "Claude",
                  state: "working",
                },
              ],
            },
          ],
        },
      ]}
    />,
  );
  const conv = (id: string) => document.querySelector(`.room-conv[data-conversation="${id}"]`);
  expect(iconIn(conv("a")?.querySelector(".room-mark"), IconHistory, 14)).not.toBeNull();
  expect(txt(conv("a")?.querySelector(".room-conv-said"))).toBe("Waiting to answer.");
  expect(iconIn(conv("b")?.querySelector(".room-mark"), IconHistory, 14)).toBeNull();
  expect(iconIn(conv("b")?.querySelector(".room-mark"), IconChecking, 14)).not.toBeNull();
  expect(txt(conv("b")?.querySelector(".room-conv-said"))).toBe("Answering.");
});

describe("Quick questions, Home's place and the foot's line", () => {
  test("Quick questions heads the list with its icon, before every group, and leaves while Find has the focus", async () => {
    const find = { all: [{ ...acme, client: "Acme Ltd" }], recent: [acme] };
    let opened = 0;
    await mount(
      <Rail
        open
        groups={[{ when: "Today", matters: [trust] }]}
        scratch={{ onOpen: () => (opened += 1) }}
        find={find}
        testIds={{ scratch: "rail-scratch" }}
      />,
    );
    const quick = document.querySelector<HTMLButtonElement>("[data-kind=scratch]");
    expect(rows()[0]).toBe(quick);
    expect(txt(quick?.querySelector(".room-matter-name"))).toBe("Quick questions");
    expect(quick?.hasAttribute("data-icon")).toBe(true);
    expect(quick?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(quick?.closest("[data-testid=rail-scratch]")?.classList.contains("room-quick")).toBe(
      true,
    );
    await act(async () => quick?.click());
    expect(opened).toBe(1);
    await act(async () => document.querySelector<HTMLInputElement>(".room-find input")?.focus());
    expect(document.querySelector("[data-kind=scratch]")).toBeNull();
  });

  test("beside New matter stands what the room gives; the foot is one line of its place, a hairline, Settings' gear", async () => {
    await mount(
      <Rail
        open
        groups={[]}
        beside={<button type="button" data-testid="beside" />}
        place={<div data-testid="place" />}
        onSettings={() => {}}
        testIds={{ newMatter: "new-matter", settings: "open-settings" }}
      />,
    );
    const first = document.querySelector(".room-rail-head .room-rail-first");
    expect([...(first?.children ?? [])].map((c) => c.getAttribute("data-testid"))).toEqual([
      "new-matter",
      "beside",
    ]);
    const line = document.querySelector(".room-rail-foot > .room-foot-line");
    expect(
      [...(line?.children ?? [])].map((c) => c.getAttribute("data-testid") ?? c.className),
    ).toEqual(["place", "room-foot-sep", "open-settings"]);
    // the gear alone on screen, its name said to assistive technology
    const gear = line?.querySelector(".room-settings");
    expect(gear?.querySelector(".sr-only")?.textContent).toBe("Settings");
    expect(line?.querySelector(".room-foot-sep")?.getAttribute("aria-hidden")).toBe("true");
  });

  test("with no place, Settings' line has no hairline", async () => {
    await mount(<Rail open groups={[]} onSettings={() => {}} />);
    expect(document.querySelector(".room-foot-sep")).toBeNull();
    expect(document.querySelector(".room-foot-line .room-settings")).not.toBeNull();
  });
});
