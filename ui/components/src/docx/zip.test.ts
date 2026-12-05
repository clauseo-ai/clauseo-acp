// The zip reader's budget for everything read from one file, inflated: charged before a part is inflated, so reads
// begun together can't all pass the same check.
import { expect, test } from "vitest";
import { zip } from "./samples-build.ts";
import { Zip } from "./zip.ts";

test("three parts read at once under a budget for two: the third is refused", async () => {
  const part = "x".repeat(400);
  const bytes = await zip([
    { name: "a.xml", data: part },
    { name: "b.xml", data: part },
    { name: "c.xml", data: part },
  ]);
  const z = new Zip(bytes, 1000);
  const got = await Promise.allSettled([z.read("a.xml"), z.read("b.xml"), z.read("c.xml")]);
  expect(got.map((g) => g.status)).toEqual(["fulfilled", "fulfilled", "rejected"]);
  expect(got[2]).toMatchObject({ reason: { why: "too_large" } });
});
