// The document previews in the real app on Windows: the paper scheme serves the matter's files by
// handle, a PDF draws, scrolls, finds, expands and comes back, and its words go to the composer
// as a quote; a 1,000-page PDF is read in ranges; a Word document reads only (0.1.1: no key on its
// page writes), and its tracked changes are accepted, rejected and undone from the tracked-changes
// list its tab opens, each written into the file by stetdoc, the open page following in place; a
// decision while Word holds the file waits for it. Every step leaves a screenshot in the test's
// output folder (`win-*.png`), in the light look and the dark.
//
// The papers are made at test time (docs.ts); the Word document's tracked changes and comment
// are put in by stetdoc, the program the app's Word writes run. The debug e2e build takes the
// first `stetdoc` on PATH (crates/desktop's profile/stetdoc.rs), a release build only the one it
// bundles: without a stetdoc to run, the Word specs are skipped and say why.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { makeDocx, makePdf } from "./docs.ts";
import { test } from "./fixture.ts";
import { FILES_SCENARIO, openMatter } from "./flow.ts";
import { window } from "./selectors.ts";

/** A three-page notice: "rent" twice on the first page, a web link over its first line. */
const NOTICE = makePdf([
  {
    lines: [
      "Notice of termination",
      "The rent is due on the first day.",
      "Late rent bears interest.",
    ],
    link: "https://example.com/notice",
  },
  { lines: ["Schedule of the premises"] },
  { lines: ["Signed for the landlord"] },
]);

/** A thousand pages, each naming its number: the viewer reads it in ranges, never whole. */
const SCHEDULE = makePdf(
  Array.from({ length: 1000 }, (_, i) => ({ lines: [`Schedule page ${i + 1}`] })),
);

/** The stetdoc the specs and the app run: `E2E_STETDOC`, else the first on PATH. */
const STETDOC = process.env["E2E_STETDOC"] ?? "stetdoc";

function stetdoc(...args: string[]): string {
  return execFileSync(STETDOC, args, { encoding: "utf8", timeout: 60_000 });
}

/**
 * The supply terms with Asha's two changes and her comment, as stetdoc writes them; or why not,
 * when no stetdoc runs here.
 */
function supplyTerms(): { bytes: Uint8Array } | { why: string } {
  const dir = mkdtempSync(join(tmpdir(), "clauseo-e2e-docx-"));
  try {
    const file = join(dir, "Supply terms.docx");
    writeFileSync(
      file,
      makeDocx([
        { text: "Supply terms, Harbour Mills", heading: true },
        { text: "1. The Supplier shall deliver the goods within thirty days of order number 1." },
        { text: "2. The Buyer shall pay within sixty days of delivery." },
        {
          text: "3. Each order follows the standard terms of the Supplier.",
          link: { words: "the standard terms", url: "https://example.com/terms" },
        },
      ]),
    );
    const replace = ["replace", "--in-place", "--author", "Asha", file];
    stetdoc(...replace, "order number 1.", "order number 1 (as amended).");
    stetdoc(...replace, "sixty days", "forty-five days");
    stetdoc(
      "comment",
      "--in-place",
      "--author",
      "Asha",
      file,
      "thirty days",
      "Is thirty days enough here?",
    );
    return { bytes: new Uint8Array(readFileSync(file)) };
  } catch (error) {
    return { why: String(error).split("\n")[0] ?? "" };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const SUPPLY = supplyTerms();

/** The tracked changes in `file` as stetdoc reads them: author's initial, block, kind. */
function changes(file: string): string[] {
  const checked = JSON.parse(stetdoc("check", "--json", file)) as {
    existing: { author: string; changes: { block: string; kind: string }[] }[];
  };
  return checked.existing.flatMap((a) =>
    a.changes.map((c) => `${a.author[0]} ${c.block} ${c.kind}`),
  );
}

/** A screenshot of the app's window, in the test's output folder. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
}

/** The paper `name` in the matter's papers, opened in the pane. */
async function openPaper(page: Page, name: string): Promise<void> {
  await page.getByTestId("open-file").filter({ hasText: name }).click();
}

test.describe("PDF", () => {
  test.use({
    scenario: FILES_SCENARIO,
    matterFiles: { "Notice.pdf": NOTICE, "Schedule.pdf": SCHEDULE },
  });

  test("a PDF draws in the pane, pages, finds, expands and comes back, and its words go to the composer", async ({
    app,
  }, info) => {
    const page = app.page;
    await openMatter(window(page));
    await openPaper(page, "Notice.pdf");
    const view = page.getByTestId("pdf-view");
    const pages = page.getByTestId("pdf-pages");
    await expect(pages).toContainText("Page 1 of 3");
    await expect(view.locator(".textLayer").first()).toContainText("Notice of termination");
    await shot(page, info, "win-pdf-pane");

    await pages.getByRole("button", { name: "Next page" }).click();
    await expect(pages).toContainText("Page 2 of 3");

    await page.getByTestId("pdf-find").click();
    await page.getByTestId("pdf-find-row").locator("input").fill("rent");
    await expect(page.getByTestId("pdf-find-said")).toHaveText("1 of 2");
    await expect(pages).toContainText("Page 1 of 3");
    await shot(page, info, "win-pdf-find");

    await page.getByTestId("preview-expand").click();
    await expect(page.getByTestId("preview-collapse")).toBeVisible();
    await shot(page, info, "win-pdf-expanded");
    await page.getByTestId("preview-collapse").click();
    await expect(page.getByTestId("preview-expand")).toBeFocused();

    await view.locator(".textLayer span", { hasText: "The rent is due" }).first().selectText();
    await page.getByTestId("pdf-ask").click();
    await expect(page.getByTestId("quote-chip")).toContainText("The rent is due");
    await shot(page, info, "win-pdf-quote-chip");

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.getByTestId("quote-chip")).toBeVisible();
    await shot(page, info, "win-pdf-dark");
  });

  test("a 1,000-page PDF opens at its first page and Find reaches its last", async ({
    app,
  }, info) => {
    const page = app.page;
    await openMatter(window(page));
    await openPaper(page, "Schedule.pdf");
    const pages = page.getByTestId("pdf-pages");
    await expect(pages).toContainText("Page 1 of 1000");
    await expect(page.getByTestId("pdf-view").locator(".textLayer").first()).toContainText(
      "Schedule page 1",
    );
    await page.getByTestId("pdf-find").click();
    await page.getByTestId("pdf-find-row").locator("input").fill("Schedule page 1000");
    await expect(page.getByTestId("pdf-find-said")).toHaveText("1 of 1", { timeout: 120_000 });
    await expect(pages).toContainText("Page 1000 of 1000");
    await shot(page, info, "win-pdf-1000-pages");
  });
});

test.describe("Word", () => {
  test.skip("why" in SUPPLY, `no stetdoc runs here: ${"why" in SUPPLY ? SUPPLY.why : ""}`);
  test.use({
    scenario: FILES_SCENARIO,
    matterFiles: "bytes" in SUPPLY ? { "Supply terms.docx": SUPPLY.bytes } : {},
  });

  /** The matter opened, its Word file's preview opened, and its tracked changes' list from the tab. */
  async function openList(page: Page): Promise<void> {
    await openMatter(window(page));
    await page.getByTestId("open-in-word").first().click();
    await expect(page.getByTestId("word-view")).toContainText("Supply terms, Harbour Mills");
    await page.getByTestId("word-review-way").click();
    await expect(page.getByTestId("word-changes")).toBeVisible();
  }

  test("the page reads only; the list accepts, rejects and undoes, and the open page follows", async ({
    app,
    scratch,
  }, info) => {
    const page = app.page;
    const file = join(scratch.matterDir, "Supply terms.docx");
    expect(changes(file)).toEqual(["A p2 insertion", "A p3 deletion", "A p3 insertion"]);
    await openMatter(window(page));
    await page.getByTestId("open-in-word").first().click();
    const view = page.getByTestId("word-view");
    await expect(view).toContainText("Supply terms, Harbour Mills");
    // read only: no review bar keys, no Reply, and the review keys do nothing
    await expect(page.getByTestId("wv-review")).toHaveCount(0);
    await expect(page.getByTestId("wv-reply-field")).toHaveCount(0);
    await view.press("a");
    await view.press("r");
    expect(changes(file)).toHaveLength(3);
    await shot(page, info, "win-word-pane");

    await page.getByTestId("word-review-way").click();
    const list = page.getByTestId("word-changes");
    await expect(list).toBeVisible();
    await shot(page, info, "win-word-list");
    await list
      .getByRole("button", { name: /^Accept\./ })
      .first()
      .click();
    await expect.poll(() => changes(file)).toEqual(["A p3 deletion", "A p3 insertion"]);
    await list
      .getByRole("button", { name: /^Reject\./ })
      .first()
      .click();
    await expect.poll(() => changes(file)).toHaveLength(1);
    await page.getByTestId("word-changes-undo").click();
    await expect.poll(() => changes(file)).toHaveLength(2);
    // back to the page, which shows the file as it now is
    await page.getByTestId("word-back-to-document").click();
    await expect(view).toContainText("(as amended)");
    await shot(page, info, "win-word-after-list");

    await page.emulateMedia({ colorScheme: "dark" });
    await shot(page, info, "win-word-dark");
  });

  test("a decision while Word holds the file waits, and lands once it is closed, whatever Escape says meanwhile", async ({
    app,
    scratch,
    wordLock,
  }, info) => {
    const page = app.page;
    const file = join(scratch.matterDir, "Supply terms.docx");
    await openList(page);
    const held = await wordLock.hold({
      document: "Supply terms.docx",
      owner: "~$pply terms.docx",
      ownerBytes: "owner file: open in Word",
    });
    await page
      .getByTestId("word-changes")
      .getByRole("button", { name: /^Accept\./ })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Try again" })).toBeVisible();
    await shot(page, info, "win-word-lock");
    expect(changes(file)).toHaveLength(3);
    await held.release();
    await dialog.getByRole("button", { name: "Try again" }).click();
    // Escape at once, while the Try again may still be on its way: the host's answer decides, never a Cancel
    await page.keyboard.press("Escape");
    await expect.poll(() => changes(file)).toEqual(["A p3 deletion", "A p3 insertion"]);
    await expect(dialog).toBeHidden();
  });
});
