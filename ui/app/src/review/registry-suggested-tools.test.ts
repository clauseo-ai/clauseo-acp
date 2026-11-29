// The suggested tools' copy review (auto/registry-uc-suggested-tools.tsx): every string of words-suggested-tools.ts has
// an entry in the registry, within UC-1600 to UC-1649, and the two sign-in error codes have their U3-err entries; each
// is in copy-approvals/, provisional in both languages until Rohan's review.
import { expect, test } from "vitest";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { APPROVALS } from "./approvals.ts";
import { REGISTRY } from "./registry.tsx";

const OURS = "lib/words-suggested-tools.ts";

test("every suggested tools string is registered once, with an id in UC-1600 to UC-1649", () => {
  const keys = Object.keys(sg.hi).sort();
  const entries = REGISTRY.filter((e) => e.words.file === OURS);
  expect(entries.map((e) => e.words.key).sort()).toEqual(keys);
  for (const e of entries) {
    const n = Number(/^UC-(\d+)$/.exec(e.id)?.[1]);
    expect(n >= 1600 && n <= 1649, e.id).toBe(true);
  }
});

test("the sign-in error codes have their U3-err entries", () => {
  const ids = REGISTRY.map((e) => e.id);
  expect(ids).toContain("U3-err-mcp.sign_in_failed");
  expect(ids).toContain("U3-err-mcp.sign_in_unsupported");
});

test("each new entry is in copy-approvals/, its English as the words file has it", () => {
  const ours = REGISTRY.filter(
    (e) => e.words.file === OURS || e.id.startsWith("U3-err-mcp.sign_in_"),
  );
  for (const e of ours) {
    const approval = APPROVALS[e.id];
    expect(approval, e.id).toBeDefined();
    expect(approval?.en, e.id).toBe(e.words.text("en"));
  }
});
