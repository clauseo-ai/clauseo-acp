// Suggested tools' pure parts (tools-suggested.ts, ui/components' suggested-order.ts): the country a time zone guesses,
// the parts' copy of the protocol's regions, and the key as a header sends it.
import { expect, expectTypeOf, test } from "vitest";
import { regionOfTimeZone, type Region } from "@clauseo/components/clauseo/suggested-order.ts";
import { headerValue } from "./tools-suggested.ts";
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
