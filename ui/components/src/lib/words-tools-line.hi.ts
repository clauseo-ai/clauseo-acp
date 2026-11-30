// The Hindi of words-tools-line.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-tools-line.ts imports this file's type alone.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // a tool the firm decides, in Settings › Privacy in its switch's helper's place (and the other sections' locked rows)
  "Managed by firm": "फ़र्म द्वारा प्रबंधित",
} as const;

/** Every string, English and Hindi, for the tests that hold the voice. */
export const toolsLineWords: Hindi<keyof typeof HI> = HI;
