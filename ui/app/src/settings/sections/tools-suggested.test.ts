// Suggested tools' pure parts (tools-suggested.ts, ui/components' suggested-order.ts): the country a time zone guesses,
// the parts' copy of the protocol's regions, and the key as a header sends it.
import { expect, expectTypeOf, test } from "vitest";
import { regionOfTimeZone, type Region } from "@clauseo/components/clauseo/suggested-order.ts";
import { PROGRAMS, SUGGESTED } from "./tools-fake.ts";
import {
  cardGroups,
  firstStartGroups,
  headerValue,
  placeGroups,
  programState,
  suggestionEdit,
} from "./tools-suggested.ts";
import type { McpSuggestionRegion } from "./tools-model.ts";

test("the parts' regions are the protocol's", () => {
  expectTypeOf<Region>().toEqualTypeOf<McpSuggestionRegion>();
});

test("a time zone's country: India, the UK, Canada's zones, every other America/* the US, else none", () => {
  const cases: [string | undefined, Region | null][] = [
    ["Asia/Kolkata", "india"],
    ["Asia/Calcutta", "india"],
    ["Europe/London", "united_kingdom"],
    ["America/Toronto", "canada"],
    ["America/Vancouver", "canada"],
    ["America/Halifax", "canada"],
    ["America/St_Johns", "canada"],
    ["Canada/Eastern", "canada"],
    ["America/New_York", "united_states"],
    ["America/Los_Angeles", "united_states"],
    ["America/Chicago", "united_states"],
    ["US/Pacific", "united_states"],
    ["Asia/Singapore", "singapore"],
    ["Asia/Kuala_Lumpur", "malaysia"],
    ["Asia/Kuching", "malaysia"],
    ["Europe/Berlin", "germany"],
    ["Europe/Paris", null],
    ["Asia/Dubai", null],
    ["UTC", null],
    [undefined, null],
  ];
  for (const [zone, region] of cases) expect(regionOfTimeZone(zone), zone).toBe(region);
});

test("a key as its header sends it: alone, or after Bearer, a pasted Bearer taken off and the spaces trimmed", () => {
  expect(headerValue(" abc ", false)).toBe("abc");
  expect(headerValue("abc", true)).toBe("Bearer abc");
  expect(headerValue("Bearer abc", true)).toBe("Bearer abc");
  expect(headerValue("  bearer   abc", true)).toBe("Bearer abc");
  expect(headerValue("Bearer abc", false)).toBe("abc");
  // a key that only starts with the letters is a key
  expect(headerValue("Bearerish", true)).toBe("Bearer Bearerish");
});

const ids = (groups: ReturnType<typeof cardGroups>) =>
  groups.flatMap((g) => g.items.map((c) => (c.kind === "tool" ? c.tool.id : "clauseo")));

test("first start never offers a program, even one marked for it; Settings does, and keeps it once added", () => {
  const marked = PROGRAMS.map((p) => ({ ...p, first_start: true }));
  const first = ids(firstStartGroups([...SUGGESTED, ...marked], false, null));
  expect(first).toEqual(["courtlistener_us", "vaquill_us", "lex_uk", "a2aj_canada"]);
  const added = PROGRAMS.map((p) => ({ ...p, added: p.name }));
  const settings = ids(cardGroups([...SUGGESTED, ...added], false, null));
  for (const p of PROGRAMS) expect(settings, p.id).toContain(p.id);
  // a web tool added leaves
  const web = ids(cardGroups([{ ...SUGGESTED[2]!, added: "lex-uk" }], false, null));
  expect(web).toEqual([]);
});

test("a program's state on its card: installing (the host's word or this card's add), failed, missing, added, else idle", () => {
  const p = PROGRAMS[0]!;
  expect(programState(p, false)).toEqual({ kind: "idle" });
  expect(programState(p, true)).toEqual({ kind: "installing" });
  expect(programState({ ...p, install: "installing" }, false)).toEqual({ kind: "installing" });
  expect(
    programState({ ...p, install: { failed: { code: "mcp.runtime_missing" } } }, false),
  ).toEqual({
    kind: "failed",
    code: "mcp.runtime_missing",
  });
  // a reinstall of an added tool shows its install, its failure, or that it is missing
  expect(programState({ ...p, added: "sg-eli", install: "installing" }, false)).toEqual({
    kind: "installing",
  });
  expect(programState({ ...p, added: "sg-eli" }, true)).toEqual({ kind: "installing" });
  expect(
    programState(
      { ...p, added: "sg-eli", install: { failed: { code: "mcp.install_failed" } } },
      false,
    ),
  ).toEqual({ kind: "failed", code: "mcp.install_failed" });
  expect(programState({ ...p, added: "sg-eli", install: "missing" }, false)).toEqual({
    kind: "missing",
  });
  expect(programState({ ...p, added: "sg-eli", install: "idle" }, false)).toEqual({
    kind: "added",
  });
  // missing with no server is no Reinstall
  expect(programState({ ...p, install: "missing" }, false)).toEqual({ kind: "idle" });
});

test("a web tool's save keeps its address", () => {
  expect(suggestionEdit(SUGGESTED[2]!).url).toBe("https://lex.lab.i.ai.gov.uk/mcp");
});

test("folded, Skills and connectors keeps a program installing or failed, not one idle from elsewhere", () => {
  const far = PROGRAMS.find((p) => !p.first_start && p.region !== "india")!;
  const shown = (install: NonNullable<(typeof far)["install"]>) =>
    placeGroups([{ ...far, install }], "india", true).flatMap((g) => g.items).length;
  expect(shown("installing")).toBe(1);
  expect(shown({ failed: { code: "mcp.install_failed" } })).toBe(1);
  expect(shown("idle")).toBe(0);
});
