// Which rows offer "Show the result": a call of Clauseo's case-law connector never does, by its title as either agent
// names it (any tool of its server) or by Claude's tool name (decision record 0063), while the same call under any other tool's name does.
import { expect, test } from "vitest";
import { eligible } from "./eligible.ts";
import * as F from "./fixtures.ts";

test("a case-law call offers no result, by ChatGPT's title, Claude's title or Claude's tool name", () => {
  expect(eligible(F.called(F.MCP_JUDGMENTS, { title: "mcp.case-law.search_law" }))).toBe(false);
  expect(eligible(F.called(F.MCP_JUDGMENTS, { title: "`mcp.case-law.read_document`" }))).toBe(
    false,
  );
  expect(eligible(F.called(F.MCP_JUDGMENTS, { title: "mcp__case-law__citator" }))).toBe(false);
  // a tool the app doesn't know yet, of the same server
  expect(eligible(F.called(F.MCP_JUDGMENTS, { title: "mcp.case-law.new_tool" }))).toBe(false);
  expect(
    eligible(
      F.called(F.MCP_JUDGMENTS, { title: "Search", tool_name: "mcp__case-law__search_law" }),
    ),
  ).toBe(false);
});

test("the same output from another tool still offers its result", () => {
  expect(eligible(F.called(F.MCP_JUDGMENTS, { title: "mcp.courtlistener.search" }))).toBe(true);
  expect(eligible(F.called(F.MCP_JUDGMENTS, { title: "mcp.case-law-mirror.search_law" }))).toBe(
    true,
  );
});
