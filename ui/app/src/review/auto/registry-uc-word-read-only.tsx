// The Word preview's way to its tracked changes while the page reads only (room/preview/word-writes.ts, off in
// 0.1.1): the tab's quiet "Accept or reject changes", and the list's "Back to the document" when opened from it. New
// copy for Rohan; the Hindi is provisional.
import { BackToDocument, ReviewWay } from "../../room/preview/review-way.tsx";
import type { Entry } from "../entry.ts";
import { readerWords } from "../words.ts";

const UC_WORD_READ_ONLY: Entry[] = [
  {
    id: "UC-2411",
    words: readerWords("Accept or reject changes"),
    screen: "room/preview",
    render: () => <ReviewWay onPress={() => {}} />,
  },
  {
    id: "UC-2412",
    words: readerWords("Back to the document"),
    screen: "room/tracked-changes",
    render: () => <BackToDocument onPress={() => {}} />,
  },
];
export default UC_WORD_READ_ONLY;
