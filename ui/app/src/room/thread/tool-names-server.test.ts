// A tool titled by its server and its name with a colon between ("browser: agent_browser_tools_profiles"), as an
// adapter sent one to a helper in the 29 Nov test: never shown as it came, on the live line or once over.
import { expect, test } from "vitest";
import type { ToolCallEntry } from "../../transport/protocol.ts";
import { doingOf } from "./step-names.ts";
import { caseLawOf, mcpOf, toolLabelOf, toolNameOf } from "./tool-names.ts";

const call = (title: string, status: ToolCallEntry["status"] = "in_progress"): ToolCallEntry =>
  ({ tool_call: "c1", title, kind: "other", status, locations: [] }) as unknown as ToolCallEntry;

test("the browser's tool by server and name reads as looking online, never its name", () => {
  expect(toolNameOf("browser: agent_browser_tools_profiles")).toEqual({ as: "fetch" });
  const line = doingOf("en", call("browser: agent_browser_tools_profiles"));
  expect(line).toBe("Looking online.");
  expect(line).not.toContain("agent_browser");
});

test("the case-law connector's tool by server and name says what it does", () => {
  expect(caseLawOf("case-law: search_law")).toBe("search");
  expect(caseLawOf("case-law: not_a_tool")).toBeNull();
});

test("another server's tool by server and name is a name, made readable once over", () => {
  expect(toolNameOf("docs: list_pages")).toEqual({ as: null });
  expect(mcpOf("docs: list_pages")).toEqual({ server: "docs", tool: "list_pages" });
  expect(toolLabelOf(call("docs: list_pages", "completed"))).toBe("Docs: list pages");
});

test("words with a colon stay words: a failing case for a name-shaped match", () => {
  expect(toolNameOf("Note: read the lease")).toBeUndefined();
  expect(toolNameOf("Reading: Lease.pdf")).toBeUndefined();
  expect(mcpOf("Note: read the lease")).toBeNull();
});
