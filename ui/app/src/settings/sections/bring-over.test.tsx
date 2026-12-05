// @vitest-environment happy-dom
// Settings › Bring over from other apps over the real settings window and FakeTransport (bring-over-fake.ts), one test
// a behaviour: what's found on this computer, the steps to an export, an export listed with search and select all,
// chats brought over into a new matter and then marked, a bad zip's line, an app's chats, an app's skills previewed,
// tools from another app, no section without the export picker, the looking and failed states, a cancelled or failed
// picker, and the line for chats past one list.
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { stubFonts } from "../../room/thread/testing.ts";
import { FakeBringOver } from "./bring-over-fake.ts";
import { mount, type Rig } from "./bring-over-rig.tsx";
import { remote } from "./tools-fake.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();
vi.mock("../../transport/window-title.ts", () => ({ setWindowTitle: () => {} }));

let rig: Rig | null = null;

afterEach(async () => {
  await rig?.unmount();
  rig = null;
});

const type = async (r: Rig, testid: string, text: string) => {
  const input = r.q(`[data-testid="${testid}"]`) as HTMLInputElement;
  await act(async () => {
    Reflect.set(HTMLInputElement.prototype, "value", text, input);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await r.settle();
};

test("what's found: where chats go, each app's count, and None where an app has nothing", async () => {
  rig = await mount();
  expect(rig.pane().textContent).toContain("Bring over from other apps");
  expect(rig.text("bo-where-line")).toBe("A new matter, Imported chats, in Documents/Clauseo");
  expect(rig.text("bo-count-codex")).toBe("2 chats on this computer");
  expect(rig.text("bo-count-claude_code")).toBe("None on this computer");
  expect(rig.q('[data-testid="bo-look-claude_code"]')).toBeNull();
});

test("How to get it shows ChatGPT's steps in order, and Open ChatGPT's settings opens that page by name", async () => {
  rig = await mount();
  await rig.press("bo-how-chatgpt");
  const steps = [
    ...rig.pane().querySelectorAll('[data-testid="bo-guide-chatgpt"] .bo-step > span'),
  ];
  expect(steps.map((s) => s.textContent)).toEqual([
    "Open ChatGPT's settings in your browser.",
    "Go to Data controls. Under Export data, press Export, then Confirm export.",
    "ChatGPT emails you when the file is ready. That can take from a few minutes to a few days.",
    "In the email, press Download data export. The link works for 24 hours.",
    "Come back here and press Choose the zip.",
  ]);
  await rig.press("bo-open-chatgpt");
  const opened = rig.transport.calls.filter((c) => c.call === "dispatch");
  expect(JSON.stringify(opened)).toContain('"open_known_page":{"page":"chatgpt_data_controls"}');
});

test("an export lists its chats; search narrows them, Select all ticks what it shows, and they come over once", async () => {
  rig = await mount();
  await rig.press("bo-choose-chatgpt");
  expect(rig.text("bo-count")).toBe("6 chats found");
  expect(rig.text("bo-bring")).toBe("Bring over 6 chats");
  expect(rig.text("bo-left-out")).toContain("1 left out");
  await type(rig, "bo-search", "lease");
  expect(rig.titles()).toEqual(["Lease review for the Andheri office"]);
  // Select all off clears what the search shows only
  const all = rig.pane().querySelector<HTMLElement>(".bo-all button");
  await rig.click(all);
  expect(rig.text("bo-bring")).toBe("Bring over 5 chats");
  await type(rig, "bo-search", "");
  await rig.press("bo-bring");
  expect(rig.host.sent.map((c) => Object.keys(c)[0])).toEqual(["create_matter", "import_chats"]);
  expect(rig.text("bo-done")).toContain("Brought over 5 chats into Imported chats.");
  // the matter is known now, and a second look marks them
  expect(rig.text("bo-where-line")).toBe(
    "The matter Imported chats, in Documents/Clauseo/Imported chats",
  );
  await rig.press("bo-choose-chatgpt");
  expect(rig.pane().querySelectorAll(".bo-chat[data-imported]")).toHaveLength(5);
  expect(rig.text("bo-bring")).toBe("Bring over 1 chat");
});

test("everything already brought over: the list says so and offers no Bring over", async () => {
  const host = new FakeBringOver();
  for (const key of ["codex:a", "codex:b"]) host.imported.add(key);
  rig = await mount(host);
  await rig.press("bo-look-codex");
  expect(rig.text("bo-all-there")).toBe("All of these are in Imported chats already.");
  expect(rig.q('[data-testid="bo-bring"]')).toBeNull();
});

test("a zip cut short, one with no chats, and an expired list each say what to do", async () => {
  rig = await mount(new FakeBringOver(), { exportPath: "/Users/r/Downloads/cut.zip" });
  await rig.press("bo-choose-claude");
  expect(rig.text("bo-trouble")).toContain("It may not have finished downloading");
  await rig.unmount();
  rig = await mount(new FakeBringOver(), { exportPath: "/Users/r/Downloads/photos.zip" });
  await rig.press("bo-choose-claude");
  expect(rig.text("bo-trouble")).toBe(
    "There are no chats in that file. Choose the zip from ChatGPT's or Claude's email.",
  );
  await rig.unmount();
  const host = new FakeBringOver();
  host.refuseNext = "chats.preview_expired";
  rig = await mount(host);
  await rig.press("bo-look-codex");
  await rig.press("bo-bring");
  expect(rig.text("bo-trouble")).toContain("This list is out of date.Look again");
});

test("Cancel in the export picker reads nothing, and leaves a list already shown where it was", async () => {
  rig = await mount(new FakeBringOver(), { exportPath: null });
  await rig.press("bo-choose-chatgpt");
  expect(rig.q('[data-testid="bo-list"]')).toBeNull();
  expect(rig.q('[data-testid="bo-reading"]')).toBeNull();
  await rig.press("bo-look-codex");
  const listed = rig.titles();
  expect(listed.length).toBeGreaterThan(0);
  await rig.press("bo-choose-claude");
  expect(rig.titles()).toEqual(listed);
  expect(rig.q('[data-testid="bo-trouble"]')).toBeNull();
});

test("an export picker that fails says so in plain words, with Try again", async () => {
  let opens = 0;
  rig = await mount(new FakeBringOver(), {
    exportPath: () => {
      opens += 1;
      if (opens === 1) throw new Error("the dialog failed");
      return "/Users/r/Downloads/chatgpt-export.zip";
    },
  });
  await rig.press("bo-choose-chatgpt");
  expect(rig.text("bo-trouble")).toBe("Clauseo couldn't open the file picker.Try again");
  await rig.press("bo-picker-again");
  expect(rig.text("bo-count")).toBe("6 chats found");
});

test("the page says it is looking until other apps are found, and a failed look is no zero but Try again", async () => {
  const looking = new FakeBringOver();
  looking.holdOtherApps = true;
  rig = await mount(looking);
  const status = rig.q('[data-testid="bo-looking"]');
  expect(status?.getAttribute("role")).toBe("status");
  expect(status?.textContent).toBe("Looking for other apps on this computer…");
  await rig.unmount();
  const failing = new FakeBringOver();
  failing.failOtherApps = 1;
  rig = await mount(failing);
  expect(rig.q('[data-testid="bo-count-codex"]')).toBeNull();
  const failed = rig.q('[data-testid="bo-look-failed"]');
  expect(failed?.getAttribute("role")).toBe("alert");
  expect(failed?.textContent).toBe(
    "Clauseo couldn't look for other apps on this computer.Try again",
  );
  await rig.press("bo-look-again");
  expect(rig.text("bo-count-codex")).toBe("2 chats on this computer");
});

test("more chats than one list holds: an export says choose the zip again, an app says look again", async () => {
  const host = new FakeBringOver();
  host.more = 1240;
  rig = await mount(host);
  await rig.press("bo-choose-chatgpt");
  expect(rig.text("bo-more")).toBe(
    "1,240 more than one list holds. Bring these over, then choose the zip again for the rest.",
  );
  await rig.press("bo-look-codex");
  expect(rig.text("bo-more")).toBe(
    "There are more on this computer than one list holds. Bring these over, then look at them again for the rest.",
  );
});

test("an app's skills preview where they were found, and tools from another app come over by its import", async () => {
  rig = await mount(new FakeBringOver(), {
    imports: {
      claude_desktop: { add: [remote("drive", "https://drive.example.com/mcp")], skip: [] },
    },
  });
  expect(rig.text("bo-skills-claude_code")).toContain("2 skills on this computer");
  await rig.press("bo-skills-look-claude_code");
  expect(rig.text("bo-skills-from")).toBe("Found in ~/.claude/skills");
  expect(rig.pane().querySelectorAll('[data-testid="add-skill-skill"]')).toHaveLength(2);
  expect(rig.q('[data-testid="bo-tools-none"]')).toBeNull();
  expect(rig.text("bo-tools-claude_desktop")).toBe("1 tool set up in Claude Desktop");
  await rig.press("bo-tools-bring-claude_desktop");
  expect(rig.text("bo-tools-lines")).toContain("Imported 1 tool.");
});

test("no tools left to bring over says so, with the way to add one by its address", async () => {
  rig = await mount();
  expect(rig.text("bo-tools-none")).toBe(
    "No tools left to bring over from Claude Desktop, Claude Code or Codex.",
  );
  expect(rig.pane().textContent).toContain("add it in Tools by its web address");
});

test("a folder picker that fails says so beside the destination, with Try again; a cancelled one changes nothing", async () => {
  let opens = 0;
  rig = await mount(new FakeBringOver(), {
    folder: () => {
      opens += 1;
      if (opens === 1) throw new Error("the dialog failed");
      if (opens === 2) return null;
      return { folder: "f1", display: "Documents/Cases" };
    },
  });
  const before = rig.text("bo-where-line");
  await rig.press("bo-change-folder");
  expect(rig.text("bo-folder-failed")).toBe("Clauseo couldn't open the folder picker.Try again");
  expect(rig.text("bo-where-line")).toBe(before);
  await rig.press("bo-folder-again");
  expect(rig.q('[data-testid="bo-folder-failed"]')).toBeNull();
  expect(rig.text("bo-where-line")).toBe(before);
  await rig.press("bo-change-folder");
  expect(rig.text("bo-where-line")).toBe("A new matter, Imported chats, in Documents/Cases");
});

test("the folder picker's Try again waits while chats are read, as Change folder does", async () => {
  const host = new FakeBringOver();
  rig = await mount(host, {
    folder: () => {
      throw new Error("the dialog failed");
    },
  });
  await rig.press("bo-change-folder");
  expect(rig.q('[data-testid="bo-folder-failed"]')).not.toBeNull();
  host.hold = true;
  await rig.press("bo-look-codex");
  expect(rig.q('[data-testid="bo-reading"]')).not.toBeNull();
  const again = rig.q('[data-testid="bo-folder-again"]') as HTMLButtonElement;
  const change = rig.q('[data-testid="bo-change-folder"]') as HTMLButtonElement;
  expect([again.disabled, change.disabled]).toEqual([true, true]);
});
