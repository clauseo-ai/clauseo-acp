// @vitest-environment happy-dom
// A PDF link to the web goes out with no words of the page's (stage.ts): what a PDF shows cannot be read from it (a
// font's ToUnicode map can make the page's "secure-bank.com" read "secure-bank com"), so the link always asks before
// it opens, naming the site, whatever words its rectangle lies over. A link inside the file is pdf.js's own.
import { expect, test, vi } from "vitest";

// pdf.js 6 uses Map's getOrInsertComputed, which WebKit has and this test's Node does not
const maps = Map.prototype as unknown as {
  getOrInsertComputed?: (key: unknown, make: (key: unknown) => unknown) => unknown;
};
maps.getOrInsertComputed ??= function (this: Map<unknown, unknown>, key, make) {
  if (!this.has(key)) this.set(key, make(key));
  return this.get(key);
};
// pdf.js's viewer reads the library from the global the library sets, as the app's own chunk loads it first
await import("pdfjs-dist");
const { Stage } = await import("./stage.ts");

function stage() {
  const box = document.createElement("div");
  document.body.append(box);
  const linkOut = vi.fn();
  const made = new Stage(box, {
    page: () => {},
    zoom: () => {},
    found: () => {},
    drawn: () => {},
    text: () => {},
    linkOut,
  });
  return { box, linkOut, made };
}

test("a link to the web goes out with no words, even with the page's words under it, so it asks", () => {
  const { box, linkOut, made } = stage();
  const page = document.createElement("div");
  page.className = "page";
  const words = document.createElement("span");
  // what the text layer reads where the page shows "secure-bank.com/login"
  words.textContent = "secure-bank com/login";
  const link = document.createElement("a");
  link.href = "https://evil.example/login";
  page.append(words, link);
  box.append(page);
  link.click();
  expect(linkOut).toHaveBeenCalledWith("https://evil.example/login", "");
  made.destroy();
});

test("a link inside the file is left to pdf.js", () => {
  const { box, linkOut, made } = stage();
  const link = document.createElement("a");
  link.setAttribute("href", "#page=4");
  box.append(link);
  link.click();
  expect(linkOut).not.toHaveBeenCalled();
  made.destroy();
});
