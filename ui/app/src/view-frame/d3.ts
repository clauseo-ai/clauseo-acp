// d3.js: d3 v7 (its version's one home is the catalog in ui/pnpm-workspace.yaml), bundled whole by vite.view.config.ts
// as one script that puts it on `window.d3`, as d3's own UMD build does. The starter loads it before the page's code.
import * as d3 from "d3";

Object.defineProperty(window, "d3", {
  value: d3,
  enumerable: true,
  writable: true,
  configurable: true,
});
