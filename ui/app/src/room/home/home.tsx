// Home's parts, its own chunk (home-row.tsx says what Home is), standing round the room's composer: over it, "Start a
// conversation" and where it goes, the open matter or the scratch matter, picked from every matter whose folder is
// found (the scratch matter first, for quick questions, then the matters opened last); under it, the conversations
// active last, each with its matter, and, until the lawyer has a tool of their own, one line pointing to Settings ›
// Tools' Suggested tools (first-tools.tsx's ToolsLine, beside the tools' model it reads). A row opened leaves Home. Both parts stand in the reading column's measure, at the composer's
// gutters, so their edges line up with the field's.
import "./home.css";
import { useSyncExternalStore } from "react";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { t } from "@clauseo/components/lib/words.ts";
import { Select } from "@clauseo/components/ui/select.tsx";
import type { MatterId } from "../../transport/protocol.ts";
import { ToolsLine } from "../first-run/first-tools.tsx";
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

/** Over the composer: the page's question and where the conversation goes. */
export function HomeHead({ view, onPick }: PartProps) {
  const { lang } = useDisplay();
  const scratch = view.matters.find((m) => m.kind === "scratch");
  const folders = view.matters
    .filter((m) => m.kind !== "scratch" && m.folder_state !== "missing")
    .sort((a, b) => (b.last_opened ?? 0) - (a.last_opened ?? 0) || a.name.localeCompare(b.name));
  const options = [
    ...(scratch === undefined
      ? []
      : [{ value: scratch.matter, label: rt(lang, "Scratch matter, for quick questions") }]),
    ...folders.map((m) => ({ value: m.matter, label: m.name })),
  ];
  const value = view.open?.matter ?? scratch?.matter;
  return (
    <div className="home-head" data-testid="home">
      <div className="home-measure">
        <h2 className="home-title">
          <Say>{rt(lang, "Start a conversation")}</Say>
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
  onLeave,
}: PartProps) {
  const { lang } = useDisplay();
  const every = useSyncExternalStore(threads.subscribe, threads.view, threads.view);
  const names = new Map(
    view.matters.map((m) => [m.matter, m.kind === "scratch" ? t(lang, "Scratch matter") : m.name]),
  );
  const talks = [...every.lists.values()]
    .flat()
    .filter((c) => c.status !== "archived" && c.last_activity !== undefined)
    .sort((a, b) => (b.last_activity ?? 0) - (a.last_activity ?? 0))
    .slice(0, SHOWN);
  return (
    <div className="home-foot">
      <div className="home-measure">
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
      </div>
    </div>
  );
}
