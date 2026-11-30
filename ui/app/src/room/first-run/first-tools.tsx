// First start's suggested tools (UC-1600, UC-1632 to UC-1638, decision record 0063): on the first screen after the sign-in and
// the permissions step and before the folder question, "Suggested tools" (Settings › Tools' name for them) with the
// tools the host marks for first start, as Settings › Tools' Suggested draws them (suggested-tools.tsx, in its order: the lawyer's country first),
// with Clauseo's own case-law card where the connectors state lists it. Add sends `suggested_tool`'s `add`, which names
// the tool by id only, the one MCP command the main window may send: an open tool then says Added; a sign-in tool opens
// the browser, says "Finish signing in, in your browser." with Cancel (and, once it has waited a while, Open sign-in
// again, which starts it over: sign-in-again.tsx), then "Signed in", or the refusal's line with Sign in again (none
// after mcp.sign_in_unsupported, which another try can only meet again). A tool that takes a key is never offered here (Settings types its key). Clauseo's card opens Settings at its
// panel; this window never signs in to the connector or pays. Nothing here blocks the folder's buttons. Not now (Done once
// a tool is added) folds the step to one line, focus on it, and puts it away for good (first-tools-put-away.ts). Loaded
// in its own chunk with its own sheet as the first screen draws it (first-screen.tsx); until the host's list is in, the
// step holds its place (first-tools-hold.tsx).
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { HeadingLevel } from "@clauseo/components/clauseo/heading.tsx";
import { SuggestedToolCard, SuggestedTools } from "@clauseo/components/clauseo/suggested-tools.tsx";
import { guessRegion } from "@clauseo/components/clauseo/suggested-order.ts";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { cw } from "@clauseo/components/lib/words-connectors.ts";
import { useFirstLaunchWords } from "@clauseo/components/lib/words-first-launch.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { ui } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { ClauseoCard } from "../../settings/sections/clauseo-card.tsx";
import { SignInAgain } from "../../settings/sections/sign-in-again.tsx";
import {
  toolsCommandsOf,
  type McpSuggestion,
  type ToolsAnswer,
  type ToolsCommands,
  type ToolsView,
} from "../../settings/sections/tools-model.ts";
import {
  cardLine,
  costWords,
  FACTS,
  firstStartGroups,
  regionName,
} from "../../settings/sections/tools-suggested.ts";
import { connectorsStoreOf, useConnectors } from "../../store/connectors.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import { settingsOpener } from "../open.ts";
import { ToolsHold } from "./first-tools-hold.tsx";
import { putAwayOf } from "./first-tools-put-away.ts";

/** The step, where the window hears the tools view; nothing where it can't. `name` is the plan in play, or null while
 * both are offered. */
export function FirstTools({ transport, name }: { transport: HostTransport; name: string | null }) {
  const commands = toolsCommandsOf(transport);
  if (commands === null) return null;
  return <Step transport={transport} commands={commands} name={name} />;
}

function Step({
  transport,
  commands,
  name,
}: {
  transport: HostTransport;
  commands: ToolsCommands;
  name: string | null;
}) {
  const { lang } = useDisplay();
  const w = useFirstLaunchWords();
  const [over] = useState(() => ({
    subscribe: (wake: () => void) => commands.subscribe(() => wake()),
    view: () => commands.current(),
  }));
  const view = useSyncExternalStore(over.subscribe, over.view, over.view);
  const connectors = useConnectors(connectorsStoreOf(transport));
  const [region] = useState(guessRegion);
  const head = useId();
  // put away on an earlier start: never drawn; put away now: its one line
  const [record] = useState(() => putAwayOf(transport));
  const [away, setAway] = useState<"no" | "now" | "before">(() =>
    record.away() ? "before" : "no",
  );
  if (away === "before") return null;
  // the host's list not in yet (the view before the host's first, which carries `suggested`): the place stays held
  if (view === null || (view.control === "lawyer" && view.suggested === undefined))
    return <ToolsHold />;
  const tools = view.control === "lawyer" ? (view.suggested ?? []) : [];
  const groups = firstStartGroups(tools, connectors.connectors.length > 0, region);
  const added = groups.flatMap((g) => g.items).filter((c) => c.kind === "tool" && c.tool.added);
  if (away === "now") return <Folded lang={lang} count={added.length} />;
  if (groups.length === 0) return null;
  const openSettings = transport.openSettings;
  const openConnector =
    openSettings === undefined
      ? null
      : () => void openSettings.call(transport, "connectors").catch(() => {});
  return (
    <section className="fl-research" aria-labelledby={head} data-testid="first-tools">
      <h2 id={head} className="fl-step-head">
        <Say>{sg(lang, "Suggested tools")}</Say>
      </h2>
      <p className="fl-research-lead">
        <Say>
          {name === null
            ? sg(
                lang,
                "Claude or ChatGPT can search these for you. Add any now, or later in Settings › Tools.",
              )
            : sg(
                lang,
                "{name} can search these for you. Add any now, or later in Settings › Tools.",
                { name },
              )}
        </Say>
      </p>
      <HeadingLevel level={3}>
        <SuggestedTools
          groups={groups.map((g) => ({
            key: g.region ?? "any",
            title: regionName(lang, g.region),
            cards: g.items.map((card) =>
              card.kind === "clauseo" ? (
                <ClauseoCard
                  key="clauseo"
                  connectors={connectors}
                  lang={lang}
                  onOpen={openConnector}
                />
              ) : (
                <ToolCard
                  key={card.tool.id}
                  lang={lang}
                  tool={card.tool}
                  view={view}
                  commands={commands}
                />
              ),
            ),
          }))}
        />
      </HeadingLevel>
      <div className="fl-research-later">
        <Button
          kind="quiet"
          size="small"
          data-testid="first-tools-later"
          onClick={() => {
            record.putAway();
            setAway("now");
          }}
        >
          {added.length > 0 ? sg(lang, "Done") : w("Not now")}
        </Button>
      </div>
    </section>
  );
}

/** The step folded: how many of its tools are added, or where to add them later. The button pressed went with the
 * step, so focus comes to this line (focusable from script only) rather than falling to the page's body. */
function Folded({ lang, count }: { lang: Lang; count: number }) {
  const at = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (focused === null || focused === document.body) at.current?.focus();
  }, []);
  return (
    <div
      ref={at}
      tabIndex={-1}
      className="fl-research-folded-at"
      data-testid="first-tools-folded-at"
    >
      {count === 0 ? (
        <p className="fl-research-folded" role="status" data-testid="first-tools-folded">
          <Say>{sg(lang, "No tools added. Add them any time in Settings › Tools.")}</Say>
        </p>
      ) : (
        <Done className="fl-research-folded" testId="first-tools-folded">
          <Say>
            {count === 1
              ? sg(lang, "1 tool added")
              : sg(lang, "{count} tools added", { count: String(count) })}
          </Say>
        </Done>
      )}
    </div>
  );
}

/** One tool's card: Add until it is the lawyer's, then where it stands. */
function ToolCard({
  lang,
  tool,
  view,
  commands,
}: {
  lang: Lang;
  tool: McpSuggestion;
  view: ToolsView;
  commands: ToolsCommands;
}) {
  const facts = FACTS[tool.id];
  const { maker } = facts;
  const [busy, setBusy] = useState(false);
  // the last answer: its line under the card (none for Done, which a cancelled sign-in is answered too)
  const [answer, setAnswer] = useState<ToolsAnswer>(null);
  // the card's latest send: a sign-in started over (Open sign-in again) cancels the waiting one, whose Done then
  // speaks for nothing
  const [start, setStart] = useState(0);
  const latest = useRef(0);
  const line = cardLine(lang, tool, answer);
  const server = view.servers.find((s) => s.name === tool.added);
  const signIn = server?.sign_in ?? "not_used";
  const run = async (send: () => Promise<ToolsAnswer>, again = false) => {
    if (busy && !again) return;
    latest.current += 1;
    const mine = latest.current;
    setStart(mine);
    setBusy(true);
    setAnswer(null);
    const answered = await send().catch(() => "command.invalid" as const);
    if (latest.current !== mine) return;
    setBusy(false);
    setAnswer(answered);
  };
  const cancel = () => void commands.cancelSuggestedSignIn(tool.id).catch(() => {});
  const labelled = (words: string) => `${words} ${facts.name}`;
  let action;
  if (tool.added === undefined)
    action = (
      <Button
        kind="tone"
        size="small"
        disabled={busy}
        aria-busy={busy}
        aria-label={labelled(cw(lang, "Add"))}
        data-testid="suggested-add"
        onClick={() => void run(() => commands.addSuggested(tool.id))}
      >
        {cw(lang, "Add")}
      </Button>
    );
  else if (tool.access === "open")
    action = (
      <Done className="fl-research-added" testId="suggested-added">
        <Say>{sg(lang, "Added")}</Say>
      </Done>
    );
  else if (signIn === "waiting")
    action = (
      <Button
        kind="quiet"
        size="small"
        aria-label={labelled(ui(lang, "Cancel"))}
        data-testid="suggested-cancel"
        onClick={cancel}
      >
        {ui(lang, "Cancel")}
      </Button>
    );
  else if (signIn === "signed_in")
    action = (
      <Done className="fl-research-added" testId="suggested-signed-in">
        <Say>{sg(lang, "Signed in")}</Say>
      </Done>
    );
  // its sign-in service takes no new app: another try could only be refused again
  else if (answer !== "mcp.sign_in_unsupported")
    action = (
      <Button
        kind="tone"
        size="small"
        disabled={busy}
        aria-busy={busy}
        aria-label={labelled(cw(lang, "Sign in"))}
        data-testid="suggested-sign-in"
        onClick={() => void run(() => commands.signInSuggested(tool.id))}
      >
        {cw(lang, "Sign in")}
      </Button>
    );
  return (
    <SuggestedToolCard
      id={tool.id}
      name={facts.name}
      {...(maker === facts.name ? {} : { maker })}
      covers={sg(lang, facts.covers)}
      cost={costWords(lang, tool)}
      sends={sg(lang, "What your agent asks it, such as searches, goes to {maker}.", { maker })}
      action={action}
    >
      {signIn === "waiting" && tool.added !== undefined && (
        <>
          <p className="fl-research-note" role="status" data-testid="suggested-waiting">
            <Say>{sg(lang, "Finish signing in, in your browser.")}</Say>
          </p>
          <SignInAgain
            key={start}
            pressed={start > 0}
            lang={lang}
            name={facts.name}
            since={server?.sign_in_since}
            noteClass="fl-research-note"
            onAgain={() => void run(() => commands.signInSuggested(tool.id), true)}
          />
        </>
      )}
      {line !== null && (
        <p className="fl-research-note" role="status" data-testid="suggested-refused">
          <Say>{line}</Say>
        </p>
      )}
    </SuggestedToolCard>
  );
}

/** Whether the lawyer has no tool of their own yet, so Home points to Suggested tools: their list is in, theirs to
 * add to (not the firm's), and empty. */
const noToolsYet = (view: ToolsView | null): boolean =>
  view !== null && view.control === "lawyer" && view.servers.length === 0;

/** Home's line to Settings › Tools (home.tsx) while the lawyer has no tool: what a tool does for them, and the way there. Nothing
 * where the host has no tools view or no settings window. */
export function ToolsLine({ transport }: { transport: HostTransport }) {
  const { lang } = useDisplay();
  const [tools] = useState(() => {
    const commands = toolsCommandsOf(transport);
    return {
      open: settingsOpener(transport, "tools"),
      subscribe: (wake: () => void) => commands?.subscribe(() => wake()) ?? (() => {}),
      view: () => commands?.current() ?? null,
    };
  });
  const view = useSyncExternalStore(tools.subscribe, tools.view, tools.view);
  const { open } = tools;
  if (open === undefined || !noToolsYet(view)) return null;
  return (
    <p className="home-tools" data-testid="home-tools">
      <Say>
        {rt(
          lang,
          "Add a suggested tool, and Claude or ChatGPT can search case law and legislation for you.",
        )}
      </Say>
      <Button kind="quiet" size="small" data-testid="home-tools-open" onClick={open}>
        {sg(lang, "Suggested tools")}
      </Button>
    </p>
  );
}
