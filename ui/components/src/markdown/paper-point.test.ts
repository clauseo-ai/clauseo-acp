// Where a file link in an answer points inside its file (paper-point.ts): the form Clauseo's instructions ask for, the
// forms agents write besides, and every fragment that names neither a page nor words pointing nowhere.
import { describe, expect, test } from "vitest";
import { paperPointOf } from "./paper-point.ts";

describe("a page and words", () => {
  test("as the instructions write it", () => {
    expect(paperPointOf("Lease%20deed.pdf#page=6&text=not%20less%20than%20two%20months")).toEqual({
      page: 6,
      words: "not less than two months",
    });
  });

  test.each([
    ["Lease.pdf#p=6", { page: 6 }],
    ["Lease.pdf#page6", { page: 6 }],
    ["Lease.pdf#page-12", { page: 12 }],
    ["Lease.pdf#PAGE=3;search=notice", { page: 3, words: "notice" }],
    ["Lease.pdf#page=6&quote=%22two%20months%22", { page: 6, words: "two months" }],
    ["Lease.pdf#page=6&text=two+months", { page: 6, words: "two months" }],
    ["Lease.pdf#page=6&words=a%2Bb%20c", { page: 6, words: "a+b c" }],
    ["Lease.pdf#:~:text=not%20less%20than", { words: "not less than" }],
    ["Lease.pdf#page=2:~:text=pre-,not%20less,than,-after", { page: 2, words: "not less" }],
    ["Lease.pdf#text=the%20Landlord,%20the%20Tenant", { words: "the Landlord, the Tenant" }],
  ])("%s", (href, point) => {
    expect(paperPointOf(href)).toEqual(point);
  });
});

describe("points nowhere", () => {
  test.each([
    "Lease.pdf",
    "Lease.pdf#",
    "Lease.pdf#L12",
    "Lease.pdf#section-3",
    "Lease.pdf#page=0",
    "Lease.pdf#page=-2",
    "Lease.pdf#page=six",
    "Lease.pdf#page=99999999999999999999",
    "Lease.pdf#text=",
    "Lease.pdf#text=%20%20",
  ])("%s", (href) => {
    expect(paperPointOf(href)).toBeUndefined();
  });

  test("a malformed escape is read as written", () => {
    expect(paperPointOf("Lease.pdf#text=100%25%20sure%E0")).toEqual({ words: "100%25%20sure%E0" });
  });
});
