// pdf.js's viewer, of the same legacy build as pdfjs.ts: imported after it, since the viewer reads pdf.js from
// globalThis, which that module sets.
import "./pdfjs.ts";
export * from "pdfjs-dist/legacy/web/pdf_viewer.mjs";
