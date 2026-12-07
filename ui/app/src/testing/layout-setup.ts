// The app project's DOM tests lay nothing out (happy-dom gives every element an empty box), so the Word page would see
// none of its marks as shown (preview/word/render/shown.ts reads their boxes). Here every element reads one box, ten
// pixels square: drawn, with a size, inside every box above it. A test of the boxes themselves sets its own.
import { setBoxes } from "../room/preview/word/render/shown.ts";

const BOX = { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 };
setBoxes(() => BOX);
