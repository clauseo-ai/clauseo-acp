// Whether the Word page writes (decision record 0068): decides tracked changes and answers comments from inside the
// page. Off in 0.1.1, when reviews of the page's press-to-write paths kept finding ways a press could decide or answer
// something other than what was on screen. On from 0.1.2, made safe by the host rather than by the page: every write
// says what the page shows of each change or thread at the press, read from the page itself (preview/word/
// render/shown.ts), and the host writes only where the file lists exactly that, refusing the whole write otherwise
// (crates/host/src/revisions/shown.rs). On, the Word tab (word-tab.tsx) gives the view its `review` and `comments`, and
// the wall's Tracked changes opens the page at its first change. This is the one place it is turned on.

/** Whether the Word page decides changes and answers comments itself. */
export const WORD_PAGE_WRITES: boolean = true;
