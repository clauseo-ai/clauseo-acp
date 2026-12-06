// @vitest-environment happy-dom "Open in Word" over FakeTransport: a .doc or .docx the wall lists
// opens through open_file with its file ref, from its tile (a press, Enter or Space, its words on
// the face, its whole name in the tooltip on hover and keyboard focus) and from a change note naming
// it while the changes stand; never for a paper the wall doesn't list. A .pdf's and a .txt's tile
// opens them the same way, with the computer's default app, under Open it; a type the desktop
// doesn't open (.zip) has no press. A second
// press while an open is on its way sends nothing. A declined open is quiet; a failed one says why
// under the note and under the tiles, by its code; a path too long for Word with Show in folder
// beside it, revealing the matter's folder; a paper's context menu offers Show in Finder, revealing it by its ref. An
// open Word started in Protected View says so in a
// quiet line under the note, until the next open or Undo, and under the tiles, until the next press
// of a tile.
import {
  IconFileGeneric,
  IconFilePdf,
  IconFileWord,
  IconShowInFinder,
} from "@clauseo/components/icons/icons.tsx";
import { iconIn } from "@clauseo/components/icons/icon-in.tsx";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import axe from "axe-core";
import { act } from "react";
import { settled } from "@clauseo/components/lib/late.ts";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { MATTER, reset, step, uuid } from "../../testing/stream-script.ts";
import type { FileChange, PaperSummary, ViewEntry } from "../../transport/protocol.ts";
import { fakeNext } from "../fake-next.ts";
import { defaultOutcome, mountRoom, type Harness, type Script } from "../thread/harness.ts";
import { memoryPaperBytes } from "../../transport/paper-bytes.ts";

let h: Harness | null = null;
beforeAll(() => {
  // the page's own title, as index.html gives it, for axe's document-title rule
  const html = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "../../../index.html"),
    "utf8",
  );
  document.title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
});
afterEach(async () => {
  await h?.unmount();
  h = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const paper = (n: number, path: string): PaperSummary => ({
  file: uuid(n, 8),
  path,
  size: 1000,
  modified: 1_730_000_000_000,
});
const PAPERS = [
  paper(1, "drafts/Reply.docx"),
  paper(2, "Old notice.DOC"),
  paper(3, "Exhibit.pdf"),
  paper(4, "brief.txt"),
  paper(5, "bundle.zip"),
];

const file = (path: string): FileChange => ({
  path,
  change: "modified",
  size_bytes: 10,
  may_include_lawyer_edits: false,
});
const changed = (paths: string[], undone = false): ViewEntry =>
  step(9, { files: paths.map(file), checkpoint_after: uuid(1, 9), undone });

/** The room with H8's papers, and the reader's words loaded once a Word paper is listed. */
async function withPapers(script: Script = {}): Promise<Harness> {
  const room = await mountRoom({
    ...script,
    next: fakeNext({ matters: () => [], papers: PAPERS, parts: ["papers"] }),
  });
  await act(settled);
  await room.settle();
  return room;
}

const tiles = () => [...(h?.host.querySelectorAll("aside.room-pane li.paper-row") ?? [])];
const faceOf = (name: string) =>
  tiles()
    .find((t) => t.querySelector(".paper-name")?.textContent === name)
    ?.querySelector<HTMLButtonElement>("button.paper-open") ?? null;
const opened = () => h!.transport.only("open_file").map((c) => c.file);
const titles = (faces: readonly Element[]) =>
  faces.map((b) => b.querySelector(".paper-name")?.textContent);

test("a .doc tile opens in Word, a .txt tile with the default app, by their file refs, a .docx and a .pdf as tabs of the pane (preview/which.ts); a .zip doesn't", async () => {
  h = await withPapers();
  // a window that reads papers: a .docx and a PDF open as their tabs
  Object.assign(h.transport, { paperBytes: memoryPaperBytes(new Map()) });
  expect(titles(h.all("open-in-word"))).toEqual(["Reply.docx", "Old notice.DOC"]);
  expect(titles(h.all("open-file"))).toEqual(["Exhibit.pdf", "brief.txt"]);
  expect(faceOf("bundle.zip")?.dataset["testid"]).toBeUndefined();
  for (const name of ["Reply.docx", "Old notice.DOC", "Exhibit.pdf", "brief.txt", "bundle.zip"]) {
    await h.click(faceOf(name));
    await h.settle();
  }
  expect(opened()).toEqual([uuid(2, 8), uuid(4, 8)]);
  // a tab's panel loads the first time a document opens (room-docs.ts): waited for, as a loaded window would
  const room = h;
  for (const n of [1, 3])
    await vi.waitFor(() =>
      expect(
        room.host.querySelector(`[data-testid="doc-tab"][data-file="${uuid(n, 8)}"]`),
      ).not.toBeNull(),
    );
});

test("a paper's context menu offers Show in Finder (the computer's own words), which shows it by its ref, whatever its kind", async () => {
  h = await withPapers();
  for (const [name, n] of [
    ["Exhibit.pdf", 3],
    ["bundle.zip", 5],
  ] as const) {
    const line = faceOf(name)?.closest("li") ?? null;
    await act(async () => {
      line?.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, clientX: 40, clientY: 80 }),
      );
    });
    await h.settle();
    // the computer's own words: Show in Finder, Show in File Explorer, or on Linux (the tests' page) Show in folder
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items.map((i) => i.textContent)).toHaveLength(1);
    expect(["Show in Finder", "Show in File Explorer", "Show in folder"]).toContain(
      items[0]?.textContent,
    );
    // with the rail's own icon for it, as its other menus' items have theirs (run 3)
    expect(iconIn(items[0] ?? null, IconShowInFinder, 16)).not.toBeNull();
    const item = items[0];
    await h.click(item ?? null);
    await h.settle();
    expect(h.transport.only("reveal").at(-1)?.target).toEqual({ paper: uuid(n, 8) });
  }
  expect(opened()).toEqual([]);
});

test("a file's name stands whole in its two clamped lines where nothing needs cutting, read once", async () => {
  h = await withPapers();
  const title = faceOf("Exhibit.pdf")?.querySelector(".paper-name");
  expect(title?.classList.contains("paper-name")).toBe(true);
  expect(title?.querySelector(".paper-name-text")?.textContent).toBe("Exhibit.pdf");
  expect(title?.querySelector(".paper-name-text")?.getAttribute("aria-hidden")).toBeNull();
  // the whole name for assistive technology only while the eye's words are cut
  expect(title?.querySelector(".sr-only")?.textContent).toBe("");
});

test("every tile carries its file type's glyph by extension, at 16 px, and the Word tiles still open in Word", async () => {
  h = await withPapers();
  const glyph = (name: string) => faceOf(name)?.querySelector(".paper-glyph");
  expect(iconIn(faceOf("Reply.docx"), IconFileWord, 16, "paper-glyph")).not.toBeNull();
  expect(iconIn(faceOf("Old notice.DOC"), IconFileWord, 16, "paper-glyph")).not.toBeNull();
  expect(iconIn(faceOf("Exhibit.pdf"), IconFilePdf, 16, "paper-glyph")).not.toBeNull();
  expect(iconIn(faceOf("brief.txt"), IconFileGeneric, 16, "paper-glyph")).not.toBeNull();
  for (const name of ["Reply.docx", "Exhibit.pdf"])
    expect(glyph(name)?.getAttribute("aria-hidden")).toBe("true");
  // and its type's colour, for the wall to paint the glyph's tab: none for a plain file
  const tone = (name: string) => faceOf(name)?.closest("li.paper-row")?.getAttribute("data-file");
  expect(tone("Reply.docx")).toBe("word");
  expect(tone("Old notice.DOC")).toBe("word");
  expect(tone("Exhibit.pdf")).toBe("pdf");
  expect(tone("brief.txt")).toBeNull();
  expect(titles(h.all("open-in-word"))).toEqual(["Reply.docx", "Old notice.DOC"]);
});

test("a tile says what its press does on its face, in the language, and keeps its name's tooltip out of the title", async () => {
  h = await withPapers({ display: { language: "hi" } });
  const face = faceOf("Reply.docx");
  expect(face?.querySelector(".paper-cue")?.textContent).toBe(rdt("hi", "Open in Word"));
  expect(faceOf("Exhibit.pdf")?.querySelector(".paper-cue")?.textContent).toBe(mt("hi", "Open it"));
  expect(faceOf("bundle.zip")?.querySelector(".paper-cue")).toBeNull();
  expect(face?.getAttribute("title")).toBeNull();
  // the face's words say it: no description repeats them
  expect(face?.getAttribute("aria-describedby")).toBeNull();
});

test("the whole name shows on keyboard focus, in the tooltip, as on hover", async () => {
  h = await withPapers();
  const face = faceOf("Reply.docx");
  expect(tipText()).toBeNull();
  await act(async () => {
    face?.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    face?.focus();
  });
  await act(async () => vi.waitFor(() => expect(tipText()).toBe("Reply.docx")));
});

for (const language of ["en", "hi"] as const) {
  test(`axe finds no violation with a Word tile focused and its tooltip open: it mounts inside the wall (${language})`, async () => {
    h = await withPapers({ display: { language } });
    const face = faceOf("Reply.docx");
    await act(async () => {
      face?.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
      face?.focus();
    });
    const label = "Reply.docx";
    const popup = () =>
      [...document.body.querySelectorAll<HTMLElement>("[data-side]")].find(
        (n) => n.textContent === label,
      );
    await act(async () => vi.waitFor(() => expect(popup()).toBeDefined()));
    const results = await axe.run(document, { resultTypes: ["violations"] });
    expect(
      results.violations.map(
        (v) => `${v.id} at ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
    expect(popup()?.closest("aside.room-pane")).not.toBeNull();
    // the first tile, on the wall's top row: placed against the window, so the wall's scroll doesn't cut it off
    expect(tiles()[0]?.contains(face ?? null)).toBe(true);
    // its positioner, the first [data-side] holding the words
    expect(popup()?.getAttribute("role")).toBe("presentation");
    expect(popup()?.style.position).toBe("fixed");
  });
}

const tipText = () =>
  [...document.body.querySelectorAll('[role="tooltip"], [data-side]')]
    .map((n) => n.textContent)
    .find((t) => t === "Reply.docx") ?? null;

test("Enter and Space on a focused Word tile open it: the face is a native button with nothing in the way", async () => {
  h = await withPapers();
  const face = faceOf("Reply.docx");
  expect(face).toBeInstanceOf(HTMLButtonElement);
  expect(face?.type).toBe("button");
  for (const key of ["Enter", " "]) {
    const down = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    await act(async () => void face?.dispatchEvent(down));
    // the tile prevents neither key, so the browser's button activation runs, which is a click
    expect(down.defaultPrevented, key).toBe(false);
  }
  await h.click(face);
  expect(opened()).toEqual([uuid(1, 8)]);
});

test("a Show in Finder the desktop refuses (a paper moved or gone) says why under the tiles, as an open does", async () => {
  h = await withPapers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.transport.host.reveal = () => {
    throw { code: "command.invalid", message: "the file is not there", retryable: false };
  };
  // a .zip, which no program opens, says it too
  for (const name of ["bundle.zip", "Exhibit.pdf"]) {
    const line = faceOf(name)?.closest("li") ?? null;
    await act(async () => {
      line?.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, clientX: 40, clientY: 80 }),
      );
    });
    await h.settle();
    await h.click(document.querySelector<HTMLElement>('[role="menuitem"]'));
    await h.settle();
    expect(wallLine("wall-error")?.dataset["code"]).toBe("command.invalid");
    expect(wallLine("wall-error")?.getAttribute("role")).toBe("alert");
  }
});

test("a declined open says nothing; a failed one says why under the tiles", async () => {
  h = await withPapers();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  h.transport.host.openFile = () => {
    throw { code: "transport.unauthorized", message: "declined", retryable: false };
  };
  await h.click(faceOf("Reply.docx"));
  await h.settle();
  expect(warn).not.toHaveBeenCalled();
  h.transport.host.openFile = () => {
    throw { code: "internal", message: "no", retryable: false };
  };
  await h.click(faceOf("Reply.docx"));
  await h.settle();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(wallLine("wall-error")?.dataset["code"]).toBe("internal");
  expect(wallLine("wall-error")?.getAttribute("role")).toBe("alert");
  expect(opened()).toHaveLength(2);
});

test("a change note naming one listed Word document offers Open in Word, which opens it by its file ref", async () => {
  h = await withPapers();
  h.deliver([reset([changed(["drafts/Reply.docx", "brief.txt"])])]);
  const note = h.one("files-changed");
  const open = note?.querySelector<HTMLElement>('[data-testid="open-in-word"]');
  expect(open?.textContent).toBe("Open in Word");
  await h.click(open);
  expect(opened()).toEqual([uuid(1, 8)]);
});

// a .pdf, a .txt and two Word documents each get their own press (thread/paper-opens.test.tsx)
for (const [name, paths, undone] of [
  ["a Word document the wall doesn't list", ["Unlisted.docx"], false],
  ["a Word document whose change is undone", ["drafts/Reply.docx"], true],
] as const) {
  test(`a change note naming ${name} offers no Open in Word`, async () => {
    h = await withPapers();
    h.deliver([reset([changed([...paths], undone)])]);
    expect(h.one("files-changed")).not.toBeNull();
    expect(h.one("files-changed")?.querySelector('[data-testid="open-in-word"]')).toBeNull();
  });
}

test("without H8's list nothing offers Open in Word", async () => {
  h = await mountRoom();
  h.deliver([reset([changed(["drafts/Reply.docx"])])]);
  await act(settled);
  expect(h.one("files-changed")).not.toBeNull();
  expect(h.all("open-in-word")).toEqual([]);
});

test("two quick presses on a Word tile send one open_file; once it answers, the next press opens again", async () => {
  h = await withPapers();
  const answers: (() => void)[] = [];
  h.transport.host.openFile = () => new Promise<void>((resolve) => void answers.push(resolve));
  await h.click(faceOf("Reply.docx"));
  await h.click(faceOf("Reply.docx"));
  expect(opened()).toEqual([uuid(1, 8)]);
  // another file isn't held back by it
  await h.click(faceOf("Old notice.DOC"));
  expect(opened()).toEqual([uuid(1, 8), uuid(2, 8)]);
  await act(async () => answers.forEach((answer) => answer()));
  await h.settle();
  h.transport.host.openFile = () => {};
  await h.click(faceOf("Reply.docx"));
  expect(opened()).toEqual([uuid(1, 8), uuid(2, 8), uuid(1, 8)]);
});

test("two quick presses on the note's Open in Word send one open_file", async () => {
  h = await withPapers();
  h.transport.host.openFile = () => new Promise<void>(() => {});
  h.deliver([reset([changed(["drafts/Reply.docx"])])]);
  const open = () =>
    h!.one("files-changed")?.querySelector<HTMLElement>('[data-testid="open-in-word"]');
  await h.click(open());
  await h.click(open());
  expect(opened()).toEqual([uuid(1, 8)]);
});

const noteError = () =>
  h!.one("files-changed")?.querySelector<HTMLElement>('[data-testid="error"]') ?? null;

for (const code of [
  "internal",
  "command.conflict",
  "matter.folder_missing",
  "command.invalid",
  "matter.document_path_too_long",
]) {
  test(`a failed open from the note says why in its error line, by its code: ${code}`, async () => {
    h = await withPapers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.transport.host.openFile = () => {
      throw { code, message: "for logs", retryable: false };
    };
    h.deliver([reset([changed(["drafts/Reply.docx"])])]);
    await h.click(h.one("files-changed")?.querySelector('[data-testid="open-in-word"]'));
    await h.settle();
    expect(noteError()?.dataset["code"]).toBe(code);
    expect(noteError()?.textContent).toBe(errorWords("en", code));
    // a press that opens clears it
    h.transport.host.openFile = () => {};
    await h.click(h.one("files-changed")?.querySelector('[data-testid="open-in-word"]'));
    await h.settle();
    expect(noteError()).toBeNull();
  });
}

const PROTECTED =
  "This file's path is long, so Word opens it in Protected View. Choose Enable Editing to make changes.";
const protectedLine = () =>
  h!.one("files-changed")?.querySelector<HTMLElement>('[data-testid="open-protected-view"]') ??
  null;
const openFromNote = async () => {
  await h!.click(h!.one("files-changed")?.querySelector('[data-testid="open-in-word"]'));
  await h!.settle();
};

test("an open in Protected View says so in a quiet line under the note; the next open clears it", async () => {
  h = await withPapers();
  h.transport.host.openFile = () => ({ protected_view: true });
  h.deliver([reset([changed(["drafts/Reply.docx"])])]);
  expect(protectedLine()).toBeNull();
  await openFromNote();
  expect(protectedLine()?.textContent).toBe(PROTECTED);
  expect(protectedLine()?.getAttribute("role")).toBe("status");
  expect(protectedLine()?.closest('[role="alert"]')).toBeNull();
  expect(noteError()).toBeNull();
  // the next open clears it as it goes, and an open outside Protected View leaves it gone
  h.transport.host.openFile = () => ({ protected_view: false });
  await openFromNote();
  expect(protectedLine()).toBeNull();
});

test("an open outside Protected View, or a failed one, shows no Protected View line", async () => {
  h = await withPapers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.deliver([reset([changed(["drafts/Reply.docx"])])]);
  await openFromNote();
  expect(opened()).toHaveLength(1);
  expect(protectedLine()).toBeNull();
  h.transport.host.openFile = () => {
    throw { code: "matter.document_path_too_long", message: "for logs", retryable: false };
  };
  await openFromNote();
  expect(protectedLine()).toBeNull();
  expect(noteError()?.dataset["code"]).toBe("matter.document_path_too_long");
});

test("Undo clears the Protected View line", async () => {
  h = await withPapers();
  h.transport.host.openFile = () => ({ protected_view: true });
  h.deliver([reset([changed(["drafts/Reply.docx"])])]);
  await openFromNote();
  expect(protectedLine()).not.toBeNull();
  await h.click(h.one("undo"));
  await h.settle();
  expect(protectedLine()).toBeNull();
});

const wallLine = (testId: string) =>
  h!.host.querySelector<HTMLElement>(`aside.room-pane [data-testid="${testId}"]`);
const openFromTile = async () => {
  await h!.click(faceOf("Reply.docx"));
  await h!.settle();
};
const TOO_LONG = { code: "matter.document_path_too_long", message: "for logs", retryable: false };

test("a tile's open in Protected View says so in a quiet line under the tiles; the next press clears it", async () => {
  h = await withPapers();
  h.transport.host.openFile = () => ({ protected_view: true });
  expect(wallLine("open-protected-view")).toBeNull();
  await openFromTile();
  expect(opened()).toEqual([uuid(1, 8)]);
  expect(wallLine("open-protected-view")?.textContent).toBe(PROTECTED);
  expect(wallLine("open-protected-view")?.getAttribute("role")).toBe("status");
  expect(wallLine("wall-error")).toBeNull();
  // the line is the wall's: the thread says nothing
  expect(h.host.querySelectorAll('[data-testid="open-protected-view"]')).toHaveLength(1);
  h.transport.host.openFile = () => ({ protected_view: false });
  await openFromTile();
  expect(opened()).toHaveLength(2);
  expect(wallLine("open-protected-view")).toBeNull();
});

test("a tile's open outside Protected View, with protected_view absent, shows no line", async () => {
  h = await withPapers();
  h.transport.host.openFile = () => {};
  await openFromTile();
  expect(opened()).toEqual([uuid(1, 8)]);
  expect(wallLine("open-protected-view")).toBeNull();
  expect(wallLine("wall-error")).toBeNull();
});

test("a tile's open of a path too long for Word says why under the tiles, and Show in folder reveals the matter's folder", async () => {
  h = await withPapers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.transport.host.openFile = () => {
    throw TOO_LONG;
  };
  await openFromTile();
  expect(wallLine("wall-error")?.textContent).toBe(errorWords("en", TOO_LONG.code));
  expect(wallLine("wall-error")?.getAttribute("role")).toBe("alert");
  expect(wallLine("open-protected-view")).toBeNull();
  const reveal = wallLine("reveal");
  expect(reveal?.textContent).toBe("Show in folder");
  expect(h.transport.only("reveal")).toEqual([]);
  await h.click(reveal);
  await h.settle();
  expect(h.transport.only("reveal")).toEqual([{ call: "reveal", target: { matter: MATTER } }]);
  // the next press clears it
  h.transport.host.openFile = () => {};
  await openFromTile();
  expect(wallLine("wall-error")).toBeNull();
  expect(wallLine("reveal")).toBeNull();
});

for (const code of ["internal", "command.conflict", "matter.folder_missing", "some.newer_code"])
  test(`a tile's other failures say why under the tiles, by their code, without Show in folder: ${code}`, async () => {
    h = await withPapers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.transport.host.openFile = () => {
      throw { code, message: "for logs", retryable: false };
    };
    await openFromTile();
    expect(wallLine("wall-error")?.dataset["code"]).toBe(code);
    // an unknown code says the generic words
    expect(wallLine("wall-error")?.textContent).toBe(errorWords("en", code));
    expect(wallLine("reveal")).toBeNull();
    // the next press that opens clears it
    h.transport.host.openFile = () => {};
    await openFromTile();
    expect(wallLine("wall-error")).toBeNull();
  });

test("the note's error line for a path too long for Word has Show in folder, which reveals the matter's folder", async () => {
  h = await withPapers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.transport.host.openFile = () => {
    throw TOO_LONG;
  };
  h.deliver([reset([changed(["drafts/Reply.docx"])])]);
  await openFromNote();
  expect(noteError()?.dataset["code"]).toBe(TOO_LONG.code);
  const reveal = h.one("files-changed")?.querySelector<HTMLElement>('[data-testid="reveal"]');
  expect(reveal?.textContent).toBe("Show in folder");
  await h.click(reveal);
  await h.settle();
  expect(h.transport.only("reveal")).toEqual([{ call: "reveal", target: { matter: MATTER } }]);
  // another code offers no Show in folder
  h.transport.host.openFile = () => {
    throw { code: "internal", message: "for logs", retryable: false };
  };
  await openFromNote();
  expect(noteError()?.dataset["code"]).toBe("internal");
  expect(h.one("files-changed")?.querySelector('[data-testid="reveal"]')).toBeNull();
});

test("a declined open from the note says nothing", async () => {
  h = await withPapers();
  h.transport.host.openFile = () => {
    throw { code: "transport.unauthorized", message: "declined", retryable: false };
  };
  h.deliver([reset([changed(["drafts/Reply.docx"])])]);
  await h.click(h.one("files-changed")?.querySelector('[data-testid="open-in-word"]'));
  await h.settle();
  expect(noteError()).toBeNull();
  expect(opened()).toHaveLength(1);
});

test("Open in Word stays on the note while the lock's lines stand", async () => {
  h = await withPapers({
    dispatch: (command) => {
      if (command.undo_step !== undefined)
        throw { code: "matter.file_locked", message: "held", retryable: true };
      return defaultOutcome(command);
    },
  });
  h.deliver([reset([changed(["drafts/Reply.docx"])])]);
  await h.click(h.one("undo"));
  await act(settled);
  await h.settle();
  expect(h.one("word-lock")).not.toBeNull();
  const open = h.one("files-changed")?.querySelector<HTMLElement>('[data-testid="open-in-word"]');
  expect(open?.textContent).toBe("Open in Word");
  await h.click(open);
  expect(opened()).toEqual([uuid(1, 8)]);
});
