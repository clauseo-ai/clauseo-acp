// First start's Skills and tools step (UC-1900 on; Rohan, 1 Dec), the app's side of first-extras.tsx: the suggested
// skills marked for first start (library/suggested-skill-cards.tsx, the lawyer's country first), each added after its
// question and undone at once while the step stands; and the suggested tools marked for first start, as run 2's step
// drew them (decision record 0063): Add sends `suggested_tool`'s `add`, which names the tool by id only, the one MCP
// command the main window may send, behind the host's native confirm; an open tool then says Added; a sign-in tool
// opens the browser, says "Finish signing in, in your browser." with Cancel (and, once it has waited a while, Open
// sign-in again), then "Signed in", or the refusal's line with Sign in again. A tool that takes a key, a program, and
// Clauseo's own case-law card are Settings' alone (the card's words would split from the thread's bare chunk, which
// shares them). Loaded in its own chunk, its cards' sheet with it (first-screen.tsx).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FirstExtrasStep } from "@clauseo/components/clauseo/first-launch/first-extras.tsx";
import { SuggestedToolCard, SuggestedTools } from "@clauseo/components/clauseo/suggested-tools.tsx";
import { guessRegion } from "@clauseo/components/clauseo/suggested-order.ts";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { fl } from "@clauseo/components/lib/words-first-launch.ts";
import { lb } from "@clauseo/components/lib/words-library.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { ui } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { Ref } from "react";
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
import type { HostTransport } from "../../transport/host-transport.ts";
import { SuggestedSkillCards } from "../../library/suggested-skill-cards.tsx";
import { addedFromAddons, useSuggestedSkills } from "../../library/suggested-skills.ts";
import type { AddonView } from "../../library/addons.ts";

export default function FirstExtras({
  transport,
  onContinue,
  onBack,
  continueRef,
  focus,
}: {
  transport: HostTransport;
  onContinue: () => void;
  onBack: () => void;
  continueRef?: Ref<HTMLButtonElement> | undefined;
  focus: boolean;
}) {
  const [region] = useState(guessRegion);
  const skills = useSuggestedSkills(transport);
  const [items, setItems] = useState<readonly AddonView[] | null>(null);
  // the lawyer's skills, read as the step comes and again after each add or undo, so each card says whether it is
  // theirs; a read that fails leaves the cards as they were
  const [read] = useState(() => () => {
    transport
      .query({ list_addons: {} })
      .then((answer) => setItems(answer.addons?.items ?? []))
      .catch(() => {});
  });
  useEffect(read, [read]);
  const commands = toolsCommandsOf(transport);
  return (
    <FirstExtrasStep
      skills={
        skills === null || skills.length === 0 ? null : (
          <SuggestedSkillCards
            transport={transport}
            list={skills}
            added={addedFromAddons(items)}
            region={region}
            firstStart
            level={3}
            onChanged={read}
          />
        )
      }
      tools={commands === null ? null : <Tools commands={commands} />}
      onContinue={onContinue}
      onBack={onBack}
      continueRef={continueRef}
      focus={focus}
    />
  );
}

/** The suggested tools marked for first start, in Settings' order, where the window hears the tools view. */
function Tools({ commands }: { commands: ToolsCommands }) {
  const { lang } = useDisplay();
  const [over] = useState(() => ({
    subscribe: (wake: () => void) => commands.subscribe(() => wake()),
    view: () => commands.current(),
  }));
  const view = useSyncExternalStore(over.subscribe, over.view, over.view);
  const [region] = useState(guessRegion);
  if (view === null || view.control !== "lawyer" || view.suggested === undefined) return null;
  const groups = firstStartGroups(view.suggested, false, region);
  if (groups.length === 0) return null;
  return (
    <SuggestedTools
      groups={groups.map((g) => ({
        key: g.region ?? "any",
        title: regionName(lang, g.region),
        cards: g.items.map((card) =>
          card.kind === "clauseo" ? null : (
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
        aria-label={labelled(lb(lang, "Add"))}
        data-testid="suggested-add"
        onClick={() => void run(() => commands.addSuggested(tool.id))}
      >
        {lb(lang, "Add")}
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
        aria-label={labelled(fl(lang, "Sign in"))}
        data-testid="suggested-sign-in"
        onClick={() => void run(() => commands.signInSuggested(tool.id))}
      >
        {fl(lang, "Sign in")}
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
          <p className="fs-extras-note" role="status" data-testid="suggested-waiting">
            <Say>{sg(lang, "Finish signing in, in your browser.")}</Say>
          </p>
          <SignInAgain
            key={start}
            pressed={start > 0}
            lang={lang}
            name={facts.name}
            since={server?.sign_in_since}
            noteClass="fs-extras-note"
            onAgain={() => void run(() => commands.signInSuggested(tool.id), true)}
          />
        </>
      )}
      {line !== null && (
        <p className="fs-extras-note" role="status" data-testid="suggested-refused">
          <Say>{line}</Say>
        </p>
      )}
    </SuggestedToolCard>
  );
}
