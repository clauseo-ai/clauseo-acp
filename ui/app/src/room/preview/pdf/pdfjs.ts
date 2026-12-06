// pdf.js as the PDF view runs it (decision record 0068): its legacy build, which brings polyfills for the built-ins
// older webviews lack, after the few it lacks itself (pdf-builtins.ts). The view imports pdf.js from here alone, so
// every part of it runs the same build; pdfjs-viewer.ts is its viewer.
import "@clauseo/components/lib/pdf-builtins.ts";
export * from "pdfjs-dist/legacy/build/pdf.mjs";
