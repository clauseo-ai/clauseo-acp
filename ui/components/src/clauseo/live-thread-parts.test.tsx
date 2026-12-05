// @vitest-environment happy-dom
// The parts the live thread uses, with the props it added: the composer's test ids, its disabled state and no room's
// line, and its field scrolling only past six lines; the working line's error code; the change note's papers, its acts only when given, its refused undo and its
// dialog; Who without a time.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vitest";
import { TooltipProvider } from "../ui/tooltip.tsx";
import { DEFAULT_DISPLAY, showDisplay } from "../lib/display.ts";
import { QuestionLine, Who } from "./answer.tsx";
import { ChangeNote } from "./change-note.tsx";
import { IconCompare } from "../icons/icons.tsx";
import { iconIn } from "../icons/icon-in.tsx";
import { Composer, type ComposerProps } from "./composer.tsx";
import { RoomScopeProvider } from "./room-scope-provider.tsx";
import { Thread } from "./thread.tsx";
import { WorkingLine } from "./working-line.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!("fonts" in document)) {
  Object.defineProperty(document, "fonts", {
    value: { ready: Promise.resolve(), status: "loaded", load: async () => [] },
  });
}

let host: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

async function mount(node: ReactNode, lang: "en" | "hi" = "en") {
  showDisplay({ ...DEFAULT_DISPLAY, lang, motion: "reduced" });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root?.render(
      <StrictMode>
        <TooltipProvider>
          <RoomScopeProvider>{node}</RoomScopeProvider>
        </TooltipProvider>
      </StrictMode>,
    ),
  );
}

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  showDisplay(DEFAULT_DISPLAY);
});

const txt = (n: Element | null | undefined) => (n?.textContent ?? "").replace(/\u00a0/g, " ");
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const composer = (p: Partial<ComposerProps>) => (
  <Composer took={null} plan="Uses your Claude plan" hint={null} {...p} />
);
const IDS = { field: "composer", ask: "send", stop: "cancel", working: "error" };
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => txt(b) === label);

test("the composer's test ids land on the field, Ask and the working line's row", async () => {
  await mount(
    composer({
      initialText: "What did the bank know?",
      testIds: IDS,
      working: { kind: "wait", words: "Answering.", pill: null },
    }),
  );
  expect(byId("composer")?.tagName).toBe("TEXTAREA");
  expect(byId("send")?.getAttribute("type")).toBe("submit");
  expect(byId("error")?.classList.contains("working")).toBe(true);
  expect(byId("cancel")).toBeNull();
});

test("while busy the Stop test id lands on Stop", async () => {
  const onStop = vi.fn();
  await mount(composer({ busy: true, onStop, testIds: IDS }));
  expect(byId("cancel")?.getAttribute("aria-label")).toBe("Stop the answer");
  expect(byId("send")).toBeNull();
  await act(async () => byId("cancel")?.click());
  expect(onStop).toHaveBeenCalledOnce();
});

test("disabled, the field, Add papers and Ask take nothing, whatever the field holds", async () => {
  await mount(
    composer({
      initialText: "What did the bank know?",
      disabled: true,
      testIds: IDS,
      onAttach: () => {},
    }),
  );
  expect((byId("composer") as HTMLTextAreaElement | null)?.disabled).toBe(true);
  expect((byId("send") as HTMLButtonElement | null)?.disabled).toBe(true);
  expect(document.querySelector<HTMLButtonElement>(".room-field-add")?.disabled).toBe(true);
});

test("Attach files shows only with its handler, named for assistive technology, and a press reaches it", async () => {
  const onAttach = vi.fn();
  await mount(composer({}));
  expect(document.querySelector(".room-field-add")).toBeNull();
  await act(async () => root?.unmount());
  host?.remove();
  await mount(composer({ onAttach }));
  const attach = document.querySelector<HTMLButtonElement>(".room-field-add");
  expect(attach?.getAttribute("aria-label")).toBe("Attach files");
  await act(async () => attach?.click());
  expect(onAttach).toHaveBeenCalledOnce();
  // held while an answer runs: in its place, not pressable
  await act(async () => root?.unmount());
  host?.remove();
  await mount(composer({ onAttach, attachDisabled: true, busy: true }));
  expect(document.querySelector<HTMLButtonElement>(".room-field-add")?.disabled).toBe(true);
});

test("a status line with nothing to say isn't drawn; with a plan it is", async () => {
  await mount(<Composer took={null} plan="" hint={null} />);
  expect(document.querySelector(".room-status")).toBeNull();
  await act(async () => root?.unmount());
  host?.remove();
  await mount(composer({}));
  expect(txt(document.querySelector(".room-status"))).toBe("Uses your Claude plan");
});

test("the thread is marked busy while rows go in at once, and not otherwise", async () => {
  await mount(
    <>
      <Thread question="Q" who="You" busy>
        <p />
      </Thread>
    </>,
  );
  expect(document.querySelector('[role="log"]')?.getAttribute("aria-busy")).toBe("true");
  await act(async () => root?.unmount());
  host?.remove();
  await mount(
    <Thread question="Q" who="You">
      <p />
    </Thread>,
  );
  expect(document.querySelector('[role="log"]')?.hasAttribute("aria-busy")).toBe(false);
});

test("line={false} leaves no room's line at all", async () => {
  await mount(composer({ line: false }));
  expect(document.querySelector(".room-line")).toBeNull();
  expect(document.body.textContent).not.toContain("Safe workspace");
});

test("the field scrolls only past its six lines: a line a few px over, or a grown field, shows no scroll arrows", async () => {
  // happy-dom lays nothing out: the field's one line is 26 px and its words measure `words` px
  let words = 29;
  const proto = HTMLTextAreaElement.prototype;
  Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => 26 });
  Object.defineProperty(proto, "scrollHeight", { configurable: true, get: () => words });
  // the words typed: the field fits itself to each change
  const shown = async (text: string) =>
    act(async () => {
      const area = byId("composer") as HTMLTextAreaElement;
      Reflect.set(HTMLTextAreaElement.prototype, "value", text, area);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
  try {
    // Hindi's empty field: its placeholder's line 3 px over the one line, inside the fit's slack
    await mount(composer({ initialText: "", testIds: IDS }), "hi");
    const area = byId("composer") as HTMLTextAreaElement;
    expect(area.style.height).toBe("");
    expect(area.style.overflowY).toBe("hidden");
    words = 78;
    await shown("three\nlines\nof words");
    expect(area.style.height).toBe("78px");
    expect(area.style.overflowY).toBe("hidden");
    words = 200;
    await shown("eight\nlines\nof\nwords\nrun\npast\nthe\ncap");
    expect(area.style.height).toBe("156px");
    expect(area.style.overflowY).toBe("");
    words = 26;
    await shown("one line");
    expect(area.style.height).toBe("");
    expect(area.style.overflowY).toBe("hidden");
  } finally {
    Reflect.deleteProperty(proto, "clientHeight");
    Reflect.deleteProperty(proto, "scrollHeight");
  }
});

test("a wait with a code sets it as the row's data-code; without one there is none", async () => {
  await mount(
    <>
      <WorkingLine
        testId="error"
        state={{ kind: "wait", words: "The disk is full.", pill: null, code: "store.disk_full" }}
      />
      <WorkingLine testId="plain" state={{ kind: "wait", words: "Answering.", pill: null }} />
    </>,
  );
  expect(byId("error")?.getAttribute("data-code")).toBe("store.disk_full");
  expect(byId("plain")?.hasAttribute("data-code")).toBe(false);
});

const PAPERS = ["Notice to the bank.docx", "Reply, draft 2.docx"];
const NOTE_IDS = { paper: "file-changed", undo: "undo", error: "error" };

test("each paper stands in its own span, its name isolated, separated by a comma", async () => {
  await mount(<ChangeNote papers={PAPERS} testIds={NOTE_IDS} onUndo={() => {}} />);
  const spans = [...document.querySelectorAll('[data-testid="file-changed"]')];
  expect(spans.map((s) => txt(s))).toEqual(PAPERS);
  expect(spans.every((s) => s.querySelector("bdi") !== null)).toBe(true);
  expect(spans.every((s) => s.parentElement?.classList.contains("change-papers"))).toBe(true);
  expect(txt(document.querySelector(".change-papers"))).toBe(PAPERS.join(", "));
});

// a path 327 characters long, its folder name 200 characters with no break in it: the note's text column holds it and
// wraps it, and its buttons stand in their own column beside the text, never over it
const LONG = `C:\\Users\\Rohan\\Documents\\Matters\\${"a".repeat(200)}\\Deep Agreement, clause 4.1(b) tracked reply, final draft for the client file, rev 2 of 3.docx`;
const liveCss = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "live.css"),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");
/** The declarations of the rule for exactly this selector, by property. */
function declsOf(selector: string): Record<string, string> {
  const at = liveCss.indexOf(`\n  ${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  const out: Record<string, string> = {};
  for (const line of liveCss.slice(at, liveCss.indexOf("}", at)).split("\n").slice(1)) {
    const colon = line.indexOf(":");
    if (colon > 0)
      out[line.slice(0, colon).trim()] = line
        .slice(colon + 1)
        .replace(";", "")
        .trim();
  }
  return out;
}

test("a long path breaks inside the note's text column; Open in Word and Undo stand in their own column, both enabled, and Undo calls its handler", async () => {
  expect(LONG.length).toBe(327);
  const onUndo = vi.fn();
  const onOpen = vi.fn();
  await mount(
    <ChangeNote
      papers={[LONG]}
      testIds={{ ...NOTE_IDS, open: "open-in-word" }}
      onUndo={onUndo}
      open={{ label: "Open in Word", onOpen }}
    />,
  );
  const path = byId("file-changed");
  const text = document.querySelector(".change-text");
  const actions = document.querySelector(".change-actions");
  const open = byId("open-in-word");
  const undo = byId("undo");
  // the whole path, in the text column; neither button inside it
  expect(txt(path)).toBe(LONG);
  expect(text?.contains(path ?? null)).toBe(true);
  expect(text?.contains(open ?? null)).toBe(false);
  expect(text?.contains(undo ?? null)).toBe(false);
  // the buttons sit in their own column, a sibling of the text column inside the note
  expect(actions?.contains(open ?? null)).toBe(true);
  expect(actions?.contains(undo ?? null)).toBe(true);
  expect(actions?.parentElement).toBe(text?.parentElement);
  expect(actions?.parentElement?.classList.contains("change-note")).toBe(true);
  // the text column wraps, the button column keeps its size; the note wraps its columns onto lines
  expect(declsOf(".change-text")).toMatchObject({ "min-width": "0", "overflow-wrap": "anywhere" });
  expect(declsOf(".change-papers")).toMatchObject({ "min-width": "0" });
  expect(declsOf(".change-actions")).toMatchObject({ "flex-shrink": "0", "flex-wrap": "wrap" });
  expect(declsOf(".change-note")).toMatchObject({ "flex-wrap": "wrap" });
  // both buttons present and enabled, and Undo calls its handler
  for (const b of [open, undo]) {
    expect(b).not.toBeNull();
    expect(b?.hasAttribute("disabled")).toBe(false);
    expect(b?.getAttribute("aria-disabled")).not.toBe("true");
  }
  await act(async () => undo?.click());
  expect(onUndo).toHaveBeenCalledOnce();
  expect(onOpen).not.toHaveBeenCalled();
});

test("Compare and Undo show only when given", async () => {
  await mount(<ChangeNote papers={PAPERS} testIds={NOTE_IDS} />);
  expect(button("Compare")).toBeUndefined();
  expect(byId("undo")).toBeNull();
  await act(async () => root?.unmount());
  host?.remove();
  await mount(<ChangeNote papers={PAPERS} testIds={NOTE_IDS} onCompare={() => {}} />);
  expect(button("Compare")).toBeDefined();
  expect(byId("undo")).toBeNull();
});

test("Undo can be held off while Clauseo works", async () => {
  const onUndo = vi.fn();
  await mount(<ChangeNote papers={PAPERS} testIds={NOTE_IDS} onUndo={onUndo} undoDisabled />);
  const undo = byId("undo");
  // dimmed but still in the tab order
  expect(undo?.getAttribute("aria-disabled")).toBe("true");
  expect(undo?.hasAttribute("disabled")).toBe(false);
  undo?.focus();
  expect(document.activeElement).toBe(undo);
  await act(async () => undo?.click());
  expect(onUndo).not.toHaveBeenCalled();
});

test("given a state, Undo leaves it to the host to say when the changes are undone", async () => {
  const onUndo = vi.fn();
  await mount(<ChangeNote papers={PAPERS} state="changed" testIds={NOTE_IDS} onUndo={onUndo} />);
  await act(async () => byId("undo")?.click());
  expect(onUndo).toHaveBeenCalledOnce();
  expect(document.querySelector(".change-undone")).toBeNull();
  expect(byId("undo")).not.toBeNull();
});

test("a refused undo says why beside Undo, with its code", async () => {
  await mount(
    <ChangeNote
      papers={PAPERS}
      testIds={NOTE_IDS}
      onUndo={() => {}}
      error={{ words: "A document is open in another program.", code: "matter.file_locked" }}
    />,
  );
  const line = byId("error");
  expect(line?.getAttribute("role")).toBe("alert");
  expect(line?.getAttribute("data-code")).toBe("matter.file_locked");
  expect(txt(line)).toBe("A document is open in another program.");
  expect(line?.parentElement).toBe(byId("undo")?.parentElement);
});

test("one paper reads in the singular, changed and undone, in both languages", async () => {
  await mount(<ChangeNote papers={["Notice.docx"]} />);
  expect(txt(document.querySelector(".change-what"))).toBe("Clauseo changed 1 document.");
  await act(async () => root?.unmount());
  host?.remove();
  await mount(<ChangeNote papers={["Notice.docx"]} state="undone" />, "hi");
  expect(txt(document.querySelector(".change-undone"))).toBe(
    "आपने 1 दस्तावेज़ में Clauseo के बदलाव पूर्ववत किए।",
  );
});

async function openDialog(onUndo: () => void) {
  await mount(
    <ChangeNote
      papers={PAPERS}
      editedSince="Notice to the bank.docx"
      state="changed"
      testIds={NOTE_IDS}
      onUndo={onUndo}
    />,
  );
  await act(async () => byId("undo")?.click());
  // the dialog's own chunk comes in on first use
  await act(async () => {
    await import("./change-note-ask.tsx");
  });
  expect(onUndo).not.toHaveBeenCalled();
}

test("with a paper edited since, Undo asks first, and Undo anyway undoes", async () => {
  const onUndo = vi.fn();
  await openDialog(onUndo);
  await act(async () => button("Undo anyway")?.click());
  expect(onUndo).toHaveBeenCalledOnce();
});

test("the dialog's title sets the paper's name apart, so a right-to-left name can't reorder it", async () => {
  await openDialog(vi.fn());
  expect(document.body.textContent).toContain(
    "\u2068Notice to the bank.docx\u2069 changed after Clauseo's edit.",
  );
});

test("with a paper edited since, Keep current sends nothing", async () => {
  const onUndo = vi.fn();
  await openDialog(onUndo);
  const keep = button("Keep current");
  expect(keep).toBeDefined();
  await act(async () => keep?.click());
  expect(onUndo).not.toHaveBeenCalled();
});

test("askUndo: Undo waits for its answer, and a null answer undoes at once", async () => {
  let answer: (paper: string | null) => void = () => {};
  const onUndo = vi.fn();
  await mount(
    <ChangeNote
      papers={PAPERS}
      testIds={NOTE_IDS}
      state="changed"
      askUndo={() => new Promise((resolve) => (answer = resolve))}
      onUndo={onUndo}
    />,
  );
  await act(async () => byId("undo")?.click());
  expect(byId("undo")?.getAttribute("aria-disabled")).toBe("true");
  await act(async () => byId("undo")?.click());
  await act(async () => answer(null));
  expect(onUndo).toHaveBeenCalledOnce();
});

test("askUndo naming a paper asks about that paper, and Undo anyway undoes", async () => {
  const onUndo = vi.fn();
  await mount(
    <ChangeNote
      papers={PAPERS}
      testIds={NOTE_IDS}
      state="changed"
      askUndo={async () => "Reply, draft 2.docx"}
      onUndo={onUndo}
    />,
  );
  await act(async () => byId("undo")?.click());
  await act(async () => {
    await import("./change-note-ask.tsx");
  });
  expect(document.body.textContent).toContain(
    "\u2068Reply, draft 2.docx\u2069 changed after Clauseo's edit.",
  );
  expect(onUndo).not.toHaveBeenCalled();
  await act(async () => button("Undo anyway")?.click());
  expect(onUndo).toHaveBeenCalledOnce();
});

test("Who without a time says the name alone, no comma; with one, the name and the time", async () => {
  await mount(
    <>
      <QuestionLine who="You" text="What did the bank know?" />
      <Who name="Clauseo" time="4:31 pm" />
    </>,
  );
  const who = [...document.querySelectorAll(".who")].map((n) => txt(n));
  expect(who).toEqual(["You", "Clauseo, 4:31 pm"]);
});

test("the change note's Compare leads with the compare icon, hidden, not Open's arrow; the word names it", async () => {
  await mount(<ChangeNote papers={PAPERS} testIds={NOTE_IDS} onCompare={() => {}} />);
  const compare = [...document.querySelectorAll("button")].find((b) => b.textContent === "Compare");
  const svg = iconIn(compare, IconCompare, 16);
  expect(svg?.getAttribute("aria-hidden")).toBe("true");
  expect(compare?.firstElementChild).toBe(svg);
});
