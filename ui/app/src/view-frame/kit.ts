// kit.js: `window.clauseo` (kit-api.ts), what an interactive view's page may call, and kit.css, the look it may wear.
// vite.view.config.ts builds both; the starter writes them into the page before the page's own code (compose.ts).
import "./kit.css";
import { makeKit } from "./kit-api.ts";

Object.defineProperty(window, "clauseo", {
  value: Object.freeze(makeKit(window)),
  enumerable: true,
});
