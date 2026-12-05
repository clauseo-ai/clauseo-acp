// Home's parts, its own chunk (home-row.tsx says what Home is), standing round the room's composer: over it, "Start a
// conversation" and where it goes, the open matter or the scratch matter, picked from every matter whose folder is
// found (the scratch matter first, for quick questions, then the matters opened last); under it, the conversations
// active last, each with its matter, and, until the lawyer has a tool of their own, one line pointing to Settings ›
// Tools' Suggested tools (tools-line.tsx). A row opened leaves Home. Both parts stand in the reading column's measure, at the composer's
// gutters, so their edges line up with the field's.
import "./home.css";
import { useMemo, useSyncExternalStore } from "react";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { t } from "@clauseo/components/lib/words.ts";
import { Select } from "@clauseo/components/ui/select.tsx";
import type { MatterId } from "../../transport/protocol.ts";
import type { ConversationsView } from "../conversations.ts";
import type { MattersView } from "../matters.ts";
import { taskFillOf } from "../thread/task-fill.ts";
import { firstTasks, type FirstTask } from "./tasks.ts";
import { ToolsLine } from "./tools-line.tsx";
import { BringOverLine } from "./bring-over-line.tsx";
import { openConversation } from "../open-conversation.ts";
import type { HomeProps } from "./home-place.ts";

/** How many conversations Home lists. */
const SHOWN = 6;

type PartProps = HomeProps & {
  /** Another matter picked for the new conversation. */
  onPick: (matter: MatterId) => void;
  /** A row opened something: Home closes. */
  onLeave: () => void;
};

/** The matter Home starts in, while it has no conversation yet: Home offers it first tasks. Null once it has one,
 * or while its list loads. */
const fresh = (view: MattersView, talks: ConversationsView) => {
  const open = view.open;
  if (open === null || talks.matter !== open.matter || talks.phase !== "ready") return null;
  return talks.rows.every((row) => row.thread === null) ? open : null;
};

/** Over the composer: the page's question and where the conversation goes. */
export function HomeHead({ view, talks, onPick }: PartProps) {
  const { lang } = useDisplay();
  const scratch = view.matters.find((m) => m.kind === "scratch");
  const folders = view.matters
    .filter((m) => m.kind !== "scratch" && m.folder_state !== "missing")
    .sort((a, b) => (b.last_opened ?? 0) - (a.last_opened ?? 0) || a.name.localeCompare(b.name));
  const options = [
    ...(scratch === undefined
      ? []
      : [{ value: scratch.matter, label: t(lang, "Quick questions") }]),
    ...folders.map((m) => ({ value: m.matter, label: m.name })),
  ];
  const value = view.open?.matter ?? scratch?.matter;
  return (
    <div className="home-head" data-testid="home">
      <div className="home-measure">
        <h2 className="home-title">
          <Say>
            {rt(
              lang,
              fresh(view, talks) === null ? "Start a conversation" : "Give it a first task",
            )}
          </Say>
        </h2>
        {value !== undefined && options.length > 0 && (
          <div className="home-where">
            <span aria-hidden="true">
              <Say>{rt(lang, "Ask in")}</Say>
            </span>
            <Select
              label={rt(lang, "Ask in")}
              value={value}
              options={options}
              onValueChange={onPick}
              className="home-where-pick"
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** Under the composer: the conversations active last, and the suggested tools' line. */
export function HomeRecent({
  transport,
  matters,
  conversations,
  threads,
  view,
  talks: open,
  onLeave,
}: PartProps) {
  const { lang } = useDisplay();
  const every = useSyncExternalStore(threads.subscribe, threads.view, threads.view);
  const names = new Map(
    view.matters.map((m) => [m.matter, m.kind === "scratch" ? t(lang, "Quick questions") : m.name]),
  );
  const talks = [...every.lists.values()]
    .flat()
    .filter((c) => c.status !== "archived" && c.last_activity !== undefined)
    .sort((a, b) => (b.last_activity ?? 0) - (a.last_activity ?? 0))
    .slice(0, SHOWN);
  return (
    <div className="home-foot">
      <div className="home-measure">
        <FirstTasks transport={transport} view={view} talks={open} />
        {talks.length > 0 && (
          <section className="home-list" aria-labelledby="home-talks">
            <h2 id="home-talks" className="home-list-head">
              <Say>{mt(lang, "Recent conversations")}</Say>
            </h2>
            <ul>
              {talks.map((c) => (
                <li key={c.thread}>
                  <button
                    type="button"
                    className="home-row"
                    data-testid="home-conversation"
                    onClick={() => {
                      openConversation({ matters, conversations }, c.matter, c.thread);
                      onLeave();
                    }}
                  >
                    <span className="home-row-title">
                      <Say>{c.title ?? mt(lang, "New conversation")}</Say>
                    </span>
                    <span className="home-row-note">{names.get(c.matter) ?? ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <ToolsLine transport={transport} />
        <BringOverLine transport={transport} />
      </div>
    </div>
  );
}

/** The first tasks, while the matter has no conversation yet (tasks.ts): a press puts its words in the composer. */
function FirstTasks({
  transport,
  view,
  talks,
}: {
  transport: PartProps["transport"];
  view: MattersView;
  talks: ConversationsView;
}) {
  const matter = fresh(view, talks);
  // read once per matter shown (the sample's mark is in page storage), not on each of Home's renders
  const id = matter?.matter ?? null;
  const kind = matter?.kind ?? null;
  const tasks = useMemo(
    () => (id === null || kind === null ? null : firstTasks({ matter: id, kind })),
    [id, kind],
  );
  if (tasks === null) return null;
  return <TaskCards transport={transport} tasks={tasks} />;
}

/** The first tasks' cards, on Home and on the sample matter's new conversation (sample-tasks.tsx): a press puts a
 * task's words in the composer (task-fill.ts), never sends them. */
export function TaskCards({
  transport,
  tasks,
}: {
  transport: PartProps["transport"];
  tasks: readonly FirstTask[];
}) {
  const { lang } = useDisplay();
  return (
    <ul className="home-tasks" data-testid="home-tasks">
      {tasks.map(({ kind, task }) => (
        <li key={task}>
          <button
            type="button"
            className="home-task"
            data-testid="home-task"
            onClick={() => taskFillOf(transport).fill(rt(lang, task))}
          >
            <span className="home-task-kind">
              <Say>{rt(lang, kind)}</Say>
            </span>
            <span className="home-task-words">
              <Say>{rt(lang, task)}</Say>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
