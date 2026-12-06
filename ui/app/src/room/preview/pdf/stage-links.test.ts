// @vitest-environment happy-dom
// A PDF link to the web goes out with no words of the page's (stage.ts): what a PDF shows cannot be read from it (a
// font's ToUnicode map can make the page's "secure-bank.com" read "secure-bank com"), so the link always asks before
// it opens, naming the site, whatever words its rectangle lies over. A link inside the file is pdf.js's own.
import { expect, test, vi } from "vitest";

// stage.ts loads pdf.js and its viewer in the order the viewer needs (pdfjs-viewer.ts)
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
