// Whether the Word page writes (decision record 0068): decides tracked changes and answers comments from inside the
// page. Built, and off in 0.1.1: a third review of the page's press-to-write paths still found ways a press could
// decide or answer something other than what was on screen, so in 0.1.1 the page reads only, and a lawyer decides in
// the tracked-changes list (word/changes-pane.tsx), which names the changes it lists from the bytes it read. On, the
// Word tab (word-tab.tsx) gives the view its `review` and `comments`, and the wall's Tracked changes opens the page at
// its first change; the host's commands stay either way. This is the one place it is turned on.

/** Whether the Word page decides changes and answers comments itself. */
export const WORD_PAGE_WRITES: boolean = false;
