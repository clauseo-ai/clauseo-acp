// The PDF parser's worker (ui/app/src/room/preview/pdf/engine.ts starts it through trusted-types.ts): pdf.js's legacy
// parser, after the built-ins it uses that older webviews lack (pdf-builtins.ts). pdf.js's module starts itself when it
// finds itself in a worker, so importing it is all this does.
import "./pdf-builtins.ts";
import "pdfjs-dist/legacy/build/pdf.worker.min.mjs";
