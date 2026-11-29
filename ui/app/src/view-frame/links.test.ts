// Where a click on a view's link goes: a place on the page scrolls, a web address goes to the computer's browser, a
// relative path is a paper of the matter at its page, and anything else goes nowhere.
import { expect, test } from "vitest";
import { LIMITS } from "./protocol.ts";
import { routeOf } from "./links.ts";

test("a relative path is a paper of the matter, decoded, with its page", () => {
  expect(routeOf("Notice%20to%20the%20bank.pdf#page=3")).toEqual({
    kind: "open",
    path: "Notice to the bank.pdf",
    page: 3,
  });
  expect(routeOf("./papers/Lease.pdf")).toEqual({ kind: "open", path: "papers/Lease.pdf" });
  expect(routeOf("/papers/Lease.pdf?x=1#zoom=2")).toEqual({
    kind: "open",
    path: "papers/Lease.pdf",
  });
  expect(routeOf("Lease.pdf#page=0")).toEqual({ kind: "open", path: "Lease.pdf" });
  expect(routeOf("Lease.pdf#page=1000000")).toEqual({ kind: "open", path: "Lease.pdf" });
  expect(routeOf("bad%zzname.pdf")).toEqual({ kind: "open", path: "bad%zzname.pdf" });
  expect(routeOf("a".repeat(LIMITS.pathMax + 1))).toEqual({ kind: "none" });
});

test("a web address goes to the browser; a place on the page scrolls; other schemes go nowhere", () => {
  expect(routeOf("https://indiankanoon.org/doc/1/")).toEqual({
    kind: "link",
    url: "https://indiankanoon.org/doc/1/",
  });
  expect(routeOf("//example.com/a")).toEqual({ kind: "link", url: "https://example.com/a" });
  expect(routeOf("#hearing-2")).toEqual({ kind: "scroll", id: "hearing-2" });
  expect(routeOf("#")).toEqual({ kind: "scroll", id: "" });
  for (const href of [
    "javascript:alert(1)",
    "mailto:a@b.c",
    "file:///etc/passwd",
    "data:text/html,x",
    "clauseo-page://localhost/frame",
    "",
    null,
  ])
    expect(routeOf(href), String(href)).toEqual({ kind: "none" });
});
