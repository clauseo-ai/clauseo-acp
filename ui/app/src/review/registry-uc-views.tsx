// UC's entries for interactive views in answers (UC-1670 to UC-1696; UC-1681, Back, retired with the wall swap): the
// view in the answer while its frame starts and when it didn't open, its line with Open beside and Expand, an earlier
// version folded to one line with Show (Hide once shown), a version whose step was undone; the view's tab of the
// right-hand pane, "View: <title>", with its versions and its close, beside the papers and a helper's tab; the view over
// the window with
// Close; the kit's filter inside a view; and the Settings switch beside the browser. The real room over FakeTransport;
// the review page loads no sealed frame, so each view waits (its page's read never answers) or didn't open (refused).
// The kit's two strings are drawn inside the sealed page, which the review can't load: they show as the kit sets them,
// a label over its field and the line under a table. Then the agent's show_view step in the step list, named for the
// lawyer (room/thread/tool-names.ts, showViewOf): running, done, tried, and the folded line's part for it, once and
// counted. Every entry is provisional, its Hindi too.
import { vw, type ViewsKey } from "@clauseo/components/lib/words-views.ts";
import { agentText, step, toolCall, TURN, userMessage, uuid } from "../testing/stream-script.ts";
import type { ToolCallStatus, ToolsSettingsView, ViewEntry } from "../transport/protocol.ts";
import type { Entry } from "./entry.ts";
import { threadHost } from "./hosts.ts";
import { RoomClicking, RoomOver } from "./states.tsx";
import { SettingsOver } from "./states-settings.tsx";
import { settledHelpers } from "./helper-card-scenes.ts";
import { roomWords, stepLiveWords, stepWords, type WordsRef } from "./words.ts";

const viewWords = (key: ViewsKey): WordsRef => ({
  file: "lib/words-views.ts",
  key,
  text: (lang) => vw(lang, key),
  later: vw.hi[key] === null,
});

const HASH = "c3".repeat(32);
const SECOND = uuid(2, 4);

/** Version `version` of the chronology, at `order`, made in `turn`. */
const view = (order: number, version: number, turn = TURN): ViewEntry => ({
  interactive_view: {
    order,
    view: uuid(version, 11),
    turn,
    name: "views/chronology.html",
    version,
    title: "Chronology of the tenancy",
    html: { hash: HASH, size_bytes: 2_400, preview: "<!doctype html>" },
    checked: "checked",
    shown_at: Date.UTC(2026, 10, 29, 9, version),
  },
});

const QUESTION = userMessage(5, 1, "Put the tenancy's dates in order, with where each comes from.");
const ANSWER = agentText(6, 1, "Here is the chronology, from the lease to the notice.");

type Kind = "pending" | "refused";
const host =
  (entries: ViewEntry[], blob: Kind = "pending") =>
  () =>
    threadHost({ entries: [QUESTION, ANSWER, ...entries], blobs: { [HASH]: blob } });

/** One version, shown. */
const one = (blob: Kind = "pending") => host([view(7, 1), step(8)], blob);
/** Two versions: the second open, the first folded. */
const two = host([view(7, 1), step(8), view(9, 2, SECOND), step(10, { turn: SECOND })]);
/** Two versions, the second's step undone. */
const undone = host([
  view(7, 1),
  step(8),
  view(9, 2, SECOND),
  step(10, { turn: SECOND, undone: true }),
]);

const room = (h: () => ReturnType<typeof threadHost>) => () => <RoomOver host={h} />;
const clicking = (h: () => ReturnType<typeof threadHost>, testId: string) => () => (
  <RoomClicking host={h} clicks={[`[data-testid="${testId}"]`]} />
);

const entry = (id: string, key: ViewsKey, render: Entry["render"]): Entry => ({
  id,
  words: viewWords(key),
  screen: "room/thread",
  render,
});

/** Settings › Web and views (Privacy until run 3), the tools on, views among them. */
const TOOLS: ToolsSettingsView = { web_search: true, browser: true, views: true };
const settings = (id: string, key: ViewsKey): Entry => ({
  id,
  words: viewWords(key),
  screen: "settings/web",
  width: 960,
  height: 700,
  render: (lang) => <SettingsOver section="web" lang={lang} tools={TOOLS} />,
});

/** The kit's filter as it stands in a view's page: its label over the field, and the line under the table. */
const kit = (id: string, key: ViewsKey): Entry => ({
  id,
  words: viewWords(key),
  screen: "room/view-page",
  width: 640,
  height: 200,
  render: (lang) => (
    <div className="p-s6 text-small text-quiet">
      <label className="flex items-center gap-s3">
        <span>{vw(lang, "Filter")}</span>
        <input type="search" className="rounded-control bg-inset px-s3 py-s1-5" />
      </label>
      <p className="mt-s3 text-ui">{vw(lang, "No rows match.")}</p>
    </div>
  ),
});

/** The agent's show_view call, as Claude names it, the `n`th of the turn. */
const showView = (status: ToolCallStatus, n = 0): ViewEntry => ({
  tool_call: {
    ...toolCall(7 + n, 610 + n, status).tool_call!,
    kind: "other",
    title: "mcp__views__show_view",
    raw_input: { inline: JSON.stringify({ path: "views/chronology.html", title: "Chronology" }) },
  },
});
/** A paper read before it, for the folded line that says two things. */
const read: ViewEntry = {
  tool_call: { ...toolCall(6, 609, "completed").tool_call!, kind: "read", title: "Read Lease.pdf" },
};
const stepHost =
  (calls: ViewEntry[], running = false) =>
  () =>
    threadHost({
      entries: [QUESTION, ...calls, ...(running ? [] : [step(20)])],
      ...(running ? { status: "running" as const } : {}),
    });
/** The settled turn, its step group opened. */
const opened = (calls: ViewEntry[]) => () => (
  <RoomClicking host={stepHost(calls)} clicks={['[data-testid="step-group"] button']} />
);
const stepEntry = (id: string, words: WordsRef, render: Entry["render"]): Entry => ({
  id,
  words,
  screen: "room/thread",
  render,
});

/** A string of the right-hand pane's head (words-room.ts), in the room. */
const pane = (
  id: string,
  key: Parameters<typeof roomWords>[0],
  render: Entry["render"],
): Entry => ({
  id,
  words: roomWords(key),
  screen: "room/pane",
  render,
});
/** The settled answer with a helper opened in the pane, then a view put beside it: three tabs. */
const withHelper = () => {
  const helpers = settledHelpers();
  return (
    <RoomClicking
      host={() =>
        threadHost({
          ...helpers,
          entries: [...helpers.entries, view(900, 1), step(901)],
          blobs: { [HASH]: "pending" },
        })
      }
      clicks={['[data-testid="helper-card"] button', '[data-testid="view-beside"]']}
    />
  );
};

/** The line under a view whose copy the clipboard refused: the review loads no frame to ask for a copy, so the line
 * shows as the view sets it, under the view's own line. */
const uncopied: Entry = {
  id: "UC-1692",
  words: viewWords("Nothing was copied from the view."),
  screen: "room/thread",
  width: 640,
  height: 160,
  render: (lang) => (
    <div className="p-s6">
      <p className="text-small-row text-quiet">
        <bdi className="text-primary">Chronology of the tenancy</bdi> · {vw(lang, "Expand")}
      </p>
      <p className="mt-s1 text-small text-quiet" role="status">
        {vw(lang, "Nothing was copied from the view.")}
      </p>
    </div>
  ),
};

export const UC_VIEWS: Entry[] = [
  entry("UC-1670", "Building the view…", room(one())),
  entry("UC-1671", "The view didn't open.", room(one("refused"))),
  entry("UC-1672", "Version {n}", room(two)),
  entry("UC-1673", "Open beside", room(one())),
  entry("UC-1674", "Expand", room(one())),
  entry("UC-1675", "{title}, version {n}", room(two)),
  entry("UC-1676", "Show", room(two)),
  entry("UC-1677", "Hide", clicking(two, "view-show")),
  entry("UC-1678", "Undone", room(undone)),
  entry("UC-1679", "Latest", clicking(undone, "view-beside")),
  entry("UC-1680", "Versions of this view", clicking(undone, "view-beside")),
  entry("UC-1682", "Close", clicking(one(), "view-expand")),
  kit("UC-1683", "Filter"),
  kit("UC-1684", "No rows match."),
  settings("UC-1685", "Interactive views in answers"),
  settings(
    "UC-1686",
    "Chronologies, charts and tables you can sort, in the answer. Sealed off from the web.",
  ),
  stepEntry("UC-1687", stepWords("Checked the view."), opened([showView("completed")])),
  stepEntry("UC-1688", stepWords("Tried to check the view."), opened([showView("failed")])),
  stepEntry(
    "UC-1689",
    stepWords("checked the view"),
    room(stepHost([read, showView("completed")])),
  ),
  stepEntry(
    "UC-1690",
    stepWords("checked the view {n} times"),
    room(stepHost([showView("completed"), showView("completed", 1)])),
  ),
  stepEntry(
    "UC-1691",
    stepLiveWords("Checking the view."),
    room(stepHost([showView("in_progress")], true)),
  ),
  uncopied,
  // the view's tab of the right-hand pane (room-pane.tsx), alone with the papers, and beside a helper's tab
  pane("UC-1693", "View: {title}", clicking(two, "view-beside")),
  pane("UC-1694", "Close the view", clicking(two, "view-beside")),
  pane("UC-1695", "Documents and the view", clicking(two, "view-beside")),
  pane("UC-1696", "Documents, the helper and the view", withHelper),
];
