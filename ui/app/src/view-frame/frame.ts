// frame.js: the sealed frame's starter page loads this, from `<page-origin>/view/frame.js` (vite.view.config.ts builds
// it). Clauseo's faces come from fonts.css, their one home; the starter points each file at the page's own address.
import fontsCss from "../styles/fonts.css?raw";
import { startFrame } from "./starter.ts";

startFrame(window, fontsCss);
