// @vitest-environment happy-dom
// Check mode's layout findings: two labels drawn over each other, text past an edge, text under 11 px, and a page with
// nothing on it. happy-dom lays nothing out, so each label's boxes come from its data-box ("left top width height").
import { afterEach, expect, test, vi } from "vitest";
import { measure } from "./measure.ts";

const boxOf = (node: Node): DOMRect[] => {
  const box = node.parentElement?.dataset["box"];
  if (box === undefined) return [];
  const [x, y, w, h] = box.split(" ").map(Number) as [number, number, number, number];
  return [new DOMRect(x, y, w, h)];
};

function laidOut(html: string) {
  document.body.innerHTML = html;
  vi.spyOn(document, "createRange").mockImplementation(() => {
    let node: Node | null = null;
    return {
      selectNodeContents: (n: Node) => void (node = n),
      getClientRects: () => (node === null ? [] : boxOf(node)),
    } as unknown as Range;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

test("labels drawn over each other are named in pairs; text in one flow never is", () => {
  // two placed labels (a placed box is a block), and two runs of one paragraph whose line boxes touch
  laidOut(`<div>
    <span style="display:block" data-box="10 10 80 14">Notice served</span>
    <span style="display:block" data-box="40 12 80 14">Reply filed</span>
    </div><p style="display:block"><b style="display:inline" data-box="0 100 200 24">One</b>
    <i style="display:inline" data-box="0 110 200 24">paragraph</i></p>`);
  const report = measure(document, window, 300);
  expect(report.overlaps).toEqual([["Notice served", "Reply filed"]]);
  expect(report.blank).toBe(false);
  expect(report.height).toBe(300);
});

test("text past the right or left edge is named; a page with no text and no picture is blank", () => {
  laidOut(
    `<p data-box="${window.innerWidth - 20} 0 60 20">4 March 2026</p><p data-box="-30 40 60 20">Lease</p>`,
  );
  expect(measure(document, window, 60).offEdge).toEqual(["4 March 2026", "Lease"]);
  laidOut("<div></div>");
  expect(measure(document, window, 1).blank).toBe(true);
});

test("text drawn under 11 px is named, cut to 40 characters", () => {
  laidOut(`<p style="font-size: 9px" data-box="0 0 100 10">${"tiny ".repeat(12)}</p>`);
  const report = measure(document, window, 10);
  expect(report.tiny).toHaveLength(1);
  expect(report.tiny[0]!.length).toBeLessThanOrEqual(40);
});
