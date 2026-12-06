// @vitest-environment happy-dom
// A stage (stage.ts) closed over the real pdf.js viewer and parser (testing/pdf-parser.ts). Every text layer is emptied
// node by node, never in one go (WebKit keeps the nodes a replaceChildren takes out until its low-memory handler
// runs): each page's before the box leaves the page, and any pdf.js cancels. Every page view is destroyed once the box
// is off the page and the viewer has let go of the document (destroyed while still on the page, the views left WebKit
// holding every closed viewer).
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { samplePdf } from "../../../review/pdf-sample.ts";
import { parserInThread } from "../../../testing/pdf-parser.ts";
import { memoryPaperBytes } from "../../../transport/paper-bytes.ts";
import type { Opening } from "./engine.ts";
import type { Stage as StageClass } from "./stage.ts";

let openPdf: (typeof import("./engine.ts"))["openPdf"];
let Stage: typeof StageClass;
// the viewer module reads pdf.js from globalThis, so it is loaded after the engine has loaded pdf.js
let PDFPageView: (typeof import("./pdfjs-viewer.ts"))["PDFPageView"];
let PDFViewer: (typeof import("./pdfjs-viewer.ts"))["PDFViewer"];
let TextLayerBuilder: (typeof import("./pdfjs-viewer.ts"))["TextLayerBuilder"];
let done = () => {};
const papers = memoryPaperBytes(new Map([["a", { bytes: samplePdf(), tag: "a1" }]]));
const quiet = () => {};
const events = {
  page: quiet,
  zoom: quiet,
  found: quiet,
  drawn: quiet,
  text: quiet,
  linkOut: quiet,
};

beforeAll(async () => {
  done = await parserInThread();
  ({ openPdf } = await import("./engine.ts"));
  ({ Stage } = await import("./stage.ts"));
  ({ PDFPageView, PDFViewer, TextLayerBuilder } = await import("./pdfjs-viewer.ts"));
});

let opening: Opening | null = null;
afterEach(() => {
  opening?.destroy();
  vi.restoreAllMocks();
});
afterAll(() => done());

/** A stage showing the two-page sample in a box on the page. */
async function shown() {
  opening = openPdf(papers("a"), async () => null, quiet);
  const doc = await opening.document;
  const box = document.createElement("div");
  document.body.append(box);
  const stage = new Stage(box, events);
  await stage.show(doc, null);
  return { box, stage };
}

/** A text layer as pdf.js builds one, with its words: a line, its break, another line. */
function layerWithWords(): InstanceType<typeof TextLayerBuilder> {
  const layer = new TextLayerBuilder({ pdfPage: {} as never });
  layer.div.append(
    document.createElement("span"),
    document.createElement("br"),
    document.createElement("span"),
  );
  return layer;
}

test("closing destroys every page view, each once the box is off the page", async () => {
  const { box, stage } = await shown();
  expect(stage.pages).toBe(2);
  const off = vi.spyOn(box, "remove");
  const destroyed = vi.spyOn(PDFPageView.prototype, "destroy");
  stage.destroy();
  expect(destroyed).toHaveBeenCalledTimes(2);
  expect(off).toHaveBeenCalledTimes(1);
  const [gone] = off.mock.invocationCallOrder;
  expect(destroyed.mock.invocationCallOrder.every((n) => gone !== undefined && n > gone)).toBe(
    true,
  );
});

test("closing empties every page's text layer before the box leaves the page", async () => {
  const { box, stage } = await shown();
  // each page drawn with its words (happy-dom draws none itself), as the viewer hands its page views out
  const layers: InstanceType<typeof TextLayerBuilder>[] = [];
  const view = Reflect.get(PDFViewer.prototype, "getPageView") as (
    this: InstanceType<typeof PDFViewer>,
    index: number,
  ) => { textLayer: unknown } | undefined;
  vi.spyOn(PDFViewer.prototype, "getPageView").mockImplementation(function (
    this: InstanceType<typeof PDFViewer>,
    index: number,
  ) {
    const page = view.call(this, index);
    if (page !== undefined && page.textLayer === null) {
      const layer = layerWithWords();
      layers.push(layer);
      page.textLayer = layer;
    }
    return page;
  });
  const left: number[] = [];
  vi.spyOn(box, "remove").mockImplementation(function (this: HTMLElement) {
    left.push(...layers.map((l) => l.div.childNodes.length));
    Element.prototype.remove.call(this);
  });
  stage.destroy();
  expect(layers.length).toBe(2);
  expect(left).toEqual([0, 0]);
});

test("pdf.js's text layer still has the cancel the stage wraps, and the wrap took", async () => {
  const { layersEmptiedFirst } = await import("./stage.ts");
  expect(typeof Reflect.get(TextLayerBuilder.prototype, "cancel")).toBe("function");
  expect(layersEmptiedFirst).toBe(true);
});

test("wrapping again (the module evaluated a second time) leaves the one wrap", async () => {
  const { wrapLayerCancel } = await import("./stage.ts");
  const once: unknown = Reflect.get(TextLayerBuilder.prototype, "cancel");
  expect(wrapLayerCancel()).toBe(true);
  expect(Reflect.get(TextLayerBuilder.prototype, "cancel")).toBe(once);
});

test("a text layer pdf.js cancels is emptied node by node before pdf.js clears it in one go", () => {
  const layer = layerWithWords();
  const left: number[] = [];
  vi.spyOn(layer.div, "replaceChildren").mockImplementation(function (this: HTMLElement) {
    left.push(this.childNodes.length);
  });
  layer.cancel();
  expect(left).toEqual([0]);
  expect(layer.div.childNodes.length).toBe(0);
});
