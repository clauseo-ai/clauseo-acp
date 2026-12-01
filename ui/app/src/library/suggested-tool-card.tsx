// A suggested tool's card in the main window (decision record 0063): first start's Skills and tools step and the
// Connectors list of Skills and connectors. Add sends `suggested_tool`'s `add`, which names the tool by id only, the
// one MCP command the main window may send, behind the host's native confirm; an open tool then says Added; a sign-in
// tool opens the browser, says "Finish signing in, in your browser." with Cancel (and, once it has waited a while, Open
// sign-in again), then "Signed in", or the refusal's line with Sign in again. A tool that takes a key, and a program,
// are added in Settings › Tools alone (the main window may not save a key or install a program): their card says Added
// once the lawyer's list holds them, else Add in Settings, which opens Settings at Tools (`openTools`; none where the
// window cannot open Settings). First start shows neither.
import { useRef, useState } from "react";
import { SuggestedToolCard } from "@clauseo/components/clauseo/suggested-tools.tsx";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { fl } from "@clauseo/components/lib/words-first-launch.ts";
import { lb } from "@clauseo/components/lib/words-library.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { ui } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { SignInAgain } from "../settings/sections/sign-in-again.tsx";
import type {
  McpSuggestion,
  ToolsAnswer,
  ToolsCommands,
  ToolsView,
} from "../settings/sections/tools-model.ts";
import {
  cardLine,
  costWords,
  FACTS,
  isProgram,
  programState,
  takesKey,
} from "../settings/sections/tools-suggested.ts";

/** One tool's card: Add until it is the lawyer's, then where it stands. */
export function RoomToolCard({
  lang,
  tool,
  view,
  commands,
  openTools = null,
  noteClass = "fs-extras-note",
  doneClass = "fl-research-added",
  onAnswered,
}: {
  lang: Lang;
  tool: McpSuggestion;
  view: ToolsView;
  commands: ToolsCommands;
  /** Opens Settings at Tools, where a key tool or a program is added; null where the window cannot. */
  openTools?: (() => void) | null;
  /** The class of the card's line under it, and of its Added. */
  noteClass?: string;
  doneClass?: string;
  /** After each answer: the place's list read again. */
  onAnswered?: () => void;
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
    onAnswered?.();
  };
  const cancel = () => void commands.cancelSuggestedSignIn(tool.id).catch(() => {});
  const labelled = (words: string) => `${words} ${facts.name}`;
  const program = isProgram(tool);
  const settingsOnly = program || takesKey(tool);
  const added = (
    <Done className={doneClass} testId="suggested-added">
      <Say>{sg(lang, "Added")}</Say>
    </Done>
  );
  // a program's install as Settings › Tools left it: installing, missing or failed say so; added says Added
  const state = program ? programState(tool, false) : null;
  let status: string | undefined;
  let action;
  if (settingsOnly) {
    if (state?.kind === "installing") status = sg(lang, "Installing…");
    else if (state?.kind === "missing")
      status = sg(lang, "Needs installing again before your agent can use it.");
    if (tool.added !== undefined && (state === null || state.kind === "added")) action = added;
    else if (state?.kind !== "installing" && openTools !== null)
      action = (
        <Button
          kind="tone"
          size="small"
          aria-label={labelled(sg(lang, "Add in Settings"))}
          data-testid="suggested-in-settings"
          onClick={openTools}
        >
          {sg(lang, "Add in Settings")}
        </Button>
      );
  } else if (tool.added === undefined)
    action = (
      <Button
        kind="tone"
        size="small"
        disabled={busy}
        aria-busy={busy}
        aria-label={labelled(lb(lang, "Add"))}
        data-testid="suggested-add"
        onClick={() => void run(() => commands.addSuggested(tool.id))}
      >
        {lb(lang, "Add")}
      </Button>
    );
  else if (tool.access === "open") action = added;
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
      <Done className={doneClass} testId="suggested-signed-in">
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
        aria-label={labelled(fl(lang, "Sign in"))}
        data-testid="suggested-sign-in"
        onClick={() => void run(() => commands.signInSuggested(tool.id))}
      >
        {fl(lang, "Sign in")}
      </Button>
    );
  // a program's last install failure, as Settings › Tools left it
  const failed = state?.kind === "failed" ? cardLine(lang, tool, state.code) : null;
  const shown = line ?? failed;
  return (
    <SuggestedToolCard
      id={tool.id}
      name={facts.name}
      {...(maker === facts.name ? {} : { maker })}
      covers={sg(lang, facts.covers)}
      cost={costWords(lang, tool)}
      sends={
        program
          ? sg(lang, "Runs on this computer. Made by {maker}, a community project.", { maker })
          : sg(lang, "What your agent asks it, such as searches, goes to {maker}.", { maker })
      }
      {...(status === undefined ? {} : { status })}
      action={action}
    >
      {signIn === "waiting" && tool.added !== undefined && (
        <>
          <p className={noteClass} role="status" data-testid="suggested-waiting">
            <Say>{sg(lang, "Finish signing in, in your browser.")}</Say>
          </p>
          <SignInAgain
            key={start}
            pressed={start > 0}
            lang={lang}
            name={facts.name}
            since={server?.sign_in_since}
            noteClass={noteClass}
            onAgain={() => void run(() => commands.signInSuggested(tool.id), true)}
          />
        </>
      )}
      {shown !== null && (
        <p className={noteClass} role="status" data-testid="suggested-refused">
          <Say>{shown}</Say>
        </p>
      )}
    </SuggestedToolCard>
  );
}
