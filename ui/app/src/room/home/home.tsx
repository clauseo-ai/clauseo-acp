// Home's screen (home-place.tsx), its own chunk: the first screen's two ways in, the matters opened last and the
// conversations active last, and the suggested tools, as first start shows them (first-tools.tsx, with its sheet),
// standing whatever first start put away. Laid out as the first screen is, one column of its measure: the two
// buttons first, then each list under a quiet head, then the tools. "Open the folder for a matter" and "New matter"
// both open New matter, whose first question is a new folder or an existing one. A row opened leaves Home.
import "./home.css";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { useFirstLaunchWords } from "@clauseo/components/lib/words-first-launch.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { t } from "@clauseo/components/lib/words.ts";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { AllThreads } from "../all-threads.ts";
import type { Conversations } from "../conversations.ts";
import { FirstTools } from "../first-run/first-tools.tsx";
import { loadToolsSheet } from "../first-run/first-tools-sheet.ts";
import type { Matters, MattersView } from "../matters.ts";
import { openConversation } from "../open-conversation.ts";

/** How many of each list Home shows. */
const SHOWN = 5;

export function Home({
  transport,
  matters,
  conversations,
  threads,
  view,
  onNewMatter,
  onLeave,
}: {
  transport: HostTransport;
  matters: Matters;
  conversations: Conversations;
  threads: AllThreads;
  view: MattersView;
  onNewMatter: () => void;
  onLeave: () => void;
}) {
  const { lang } = useDisplay();
  const w = useFirstLaunchWords();
  const every = useSyncExternalStore(threads.subscribe, threads.view, threads.view);
  // the tools' sheet, as first start loads it beside the step
  const [styled, setStyled] = useState(false);
  useEffect(() => {
    let live = true;
    void loadToolsSheet().then(() => live && setStyled(true));
    return () => {
      live = false;
    };
  }, []);
  const lawyers = view.matters.filter((m) => m.kind !== "scratch");
  const recent = lawyers
    .filter((m) => m.last_opened !== undefined)
    .sort((a, b) => (b.last_opened ?? 0) - (a.last_opened ?? 0))
    .slice(0, SHOWN);
  const names = new Map(view.matters.map((m) => [m.matter, m.name]));
  const talks = [...every.lists.values()]
    .flat()
    .filter((c) => c.status !== "archived" && c.last_activity !== undefined)
    .sort((a, b) => (b.last_activity ?? 0) - (a.last_activity ?? 0))
    .slice(0, SHOWN);
  return (
    <div className="home" data-testid="home">
      <div className="home-acts">
        <Button kind="tone" data-testid="home-open-folder" onClick={onNewMatter}>
          {w("Open the folder for a matter")}
        </Button>
        <Button kind="quiet" data-testid="home-new-matter" onClick={onNewMatter}>
          {t(lang, "New matter")}
        </Button>
      </div>
      {recent.length > 0 && (
        <section className="home-list" aria-labelledby="home-matters">
          <h2 id="home-matters" className="home-head">
            <Say>{mt(lang, "Recent matters")}</Say>
          </h2>
          <ul>
            {recent.map((m) => (
              <li key={m.matter}>
                <button
                  type="button"
                  className="home-row"
                  data-testid="home-matter"
                  onClick={() => {
                    matters.open(m.matter);
                    onLeave();
                  }}
                >
                  <span className="home-row-title">{m.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {talks.length > 0 && (
        <section className="home-list" aria-labelledby="home-talks">
          <h2 id="home-talks" className="home-head">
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
      {styled && <FirstTools transport={transport} name={null} home />}
    </div>
  );
}
