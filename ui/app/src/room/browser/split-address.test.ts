// The address bar's parts (split-address.ts): the site first, without "www.", the rest dimmed, "/" alone dropped,
// secure for https only, and an address that isn't a web page's shown whole.
import { expect, test } from "vitest";
import { splitAddress } from "./split-address.ts";

test("the site, the rest, and whether it is secure", () => {
  expect(splitAddress("https://www.saucedemo.com/")).toEqual({
    secure: true,
    site: "saucedemo.com",
    rest: "",
  });
  expect(splitAddress("https://efiling.ecourts.gov.in/login?next=%2Fcases#top")).toEqual({
    secure: true,
    site: "efiling.ecourts.gov.in",
    rest: "/login?next=%2Fcases#top",
  });
  expect(splitAddress("http://intranet.firm:8080/docs")).toEqual({
    secure: false,
    site: "intranet.firm:8080",
    rest: "/docs",
  });
  expect(splitAddress("about:blank")).toEqual({ secure: false, site: "", rest: "about:blank" });
  expect(splitAddress("not an address")).toEqual({
    secure: false,
    site: "",
    rest: "not an address",
  });
});
