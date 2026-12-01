// Settings › Tools' Suggested (UC-1600 on): the tools Clauseo suggests (the view's `suggested`), not yet added, as
// cards in groups by country, the lawyer's own first (tools-suggested.ts), with Clauseo's own case-law card leading
// India's (mcp-tools-clauseo.tsx). Add on an open tool saves it at once; on a sign-in tool it saves, then the section
// starts the browser sign-in, which the tool's row in the lawyer's list shows; on a key tool it opens the key field in
// the card, with the maker's key page beside it, and Save sends the key in the tool's header. An empty key is refused
// in the card; a host's refusal says its line in the card, which stays. Once the host lists the tool as added, the
// card leaves and the tool shows in the lawyer's list. The key lives only in the field's own DOM state, read as the
// form is sent, as the Tools form keeps a header's value. A program tool (runs on this computer, a community project)
// says so and who made it; its Add installs it first: the card says "Installing…" with Cancel while the host installs
// (the suggestion's `install`, or this card's add not yet answered), then Added, which it keeps (the card stays), or the
// failure's line; a cancelled install says nothing. Companies House opens its key field first, the key going to the host
// for its variable, and the field names Companies House, who gives the key and gets it. An added program a launch found
// no install of (the suggestion's `install` is `missing`: an app update needs it installed again) says so with
// Reinstall, which installs it again keeping its saved server and key; a failed reinstall offers Reinstall again.
import { SuggestedToolCard, SuggestedTools } from "@clauseo/components/clauseo/suggested-tools.tsx";
import type { Region } from "@clauseo/components/clauseo/suggested-order.ts";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { cw } from "@clauseo/components/lib/words-connectors.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { say, ui } from "@clauseo/components/lib/words-ui.ts";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { TextField } from "@clauseo/components/ui/text-field.tsx";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Group } from "./parts.tsx";
import type { McpSuggestion, ToolsAnswer } from "./tools-model.ts";
import {
  cardGroups,
  cardLine,
  costWords,
  FACTS,
  isProgram,
  programState,
  regionName,
  takesKey,
} from "./tools-suggested.ts";

/** The key field's name: what Save reads. */
const KEY = "key";

/** What a suggested tool's Add does: saves it (with the pasted key, for a key tool), or installs and saves a program,
 * and answers the host's answer. */
export type AddTool = (tool: McpSuggestion, key: string | null) => Promise<ToolsAnswer>;

/** What a program's Cancel does while it installs: stops the install. */
export type CancelInstall = (tool: McpSuggestion) => Promise<ToolsAnswer>;

export function Suggested({
  lang,
  suggested,
  clauseo,
  region,
  add,
  cancel,
  openKeyPage,
}: {
  lang: Lang;
  /** The view's suggested tools; empty while the firm decides the list. */
  suggested: readonly McpSuggestion[];
  /** Clauseo's own case-law card, where the connectors state lists the connector; else null. */
  clauseo: ReactNode | null;
  /** The lawyer's country, guessed from the time zone. */
  region: Region | null;
  add: AddTool;
  cancel: CancelInstall;
  /** Opens the tool's key page by its id (open_known_page): the host's list holds the URL, never this window. */
  openKeyPage: (tool: McpSuggestion["id"]) => void;
}) {
  const programs = suggested.some(isProgram);
  const groups = cardGroups(suggested, clauseo !== null, region);
  if (groups.length === 0) return null;
  return (
    <div data-testid="tools-suggested">
      <Group
        title={sg(lang, "Suggested tools")}
        note={sg(
          lang,
          programs
            ? "Tools for legal work. Most run online by their makers; some run on this computer."
            : "Tools for legal work, run online by their makers.",
        )}
        plate={false}
      >
        <SuggestedTools
          groups={groups.map((g) => ({
            key: g.region ?? "any",
            title: regionName(lang, g.region),
            cards: g.items.map((card) =>
              card.kind === "clauseo" ? (
                clauseo
              ) : (
                <ToolCard
                  key={card.tool.id}
                  lang={lang}
                  tool={card.tool}
                  add={add}
                  cancel={cancel}
                  openKeyPage={openKeyPage}
                />
              ),
            ),
          }))}
        />
      </Group>
    </div>
  );
}

function ToolCard({
  lang,
  tool,
  add,
  cancel,
  openKeyPage,
}: {
  lang: Lang;
  tool: McpSuggestion;
  add: AddTool;
  cancel: CancelInstall;
  openKeyPage: (tool: McpSuggestion["id"]) => void;
}) {
  const facts = FACTS[tool.id];
  const { maker } = facts;
  const program = isProgram(tool);
  // who gives a key and gets it: a web tool's maker, or the service a program sends it to
  const keyFrom = facts.keyFrom ?? maker;
  const [keyOpen, setKeyOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  // the key field takes focus as it opens, and Cancel gives it back to Add
  const focusKey = useRef<boolean | null>(null);
  useEffect(() => {
    const toKey = focusKey.current;
    if (toKey === null) return;
    focusKey.current = null;
    if (toKey) form.current?.querySelector<HTMLInputElement>(`input[name="${KEY}"]`)?.focus();
    else addButton.current?.focus();
  });

  const send = async (key: string | null) => {
    if (busy) return;
    setBusy(true);
    setLine(null);
    const answer = await add(tool, key).catch(() => "mcp.secret_store_failed" as const);
    setBusy(false);
    setLine(cardLine(lang, tool, answer));
    if (answer === null) form.current?.reset();
    // a program's add answers once installed and saved, or cancelled: either way its key field has done its work
    if (answer === null && program) setKeyOpen(false);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const key = new FormData(event.currentTarget).get(KEY);
    if (typeof key !== "string" || key.trim() === "") {
      setEmpty(true);
      setLine(null);
      return;
    }
    setEmpty(false);
    void send(key);
  };
  const keyed = takesKey(tool);
  const keyPage = tool.key_page;
  const state = program ? programState(tool, busy) : null;
  // a failure the host remembers, when this card has no line of its own (the window opened after it)
  const failed =
    line === null && state?.kind === "failed" ? cardLine(lang, tool, state.code) : null;
  const shown = line ?? failed;
  const labelled = (words: string) => `${words} ${facts.name}`;
  const addAction = (
    <Button
      ref={addButton}
      kind="tone"
      size="small"
      disabled={busy}
      aria-busy={busy}
      aria-label={labelled(cw(lang, "Add"))}
      data-testid="suggested-add"
      onClick={() => {
        if (keyed) {
          setLine(null);
          setKeyOpen(true);
          focusKey.current = true;
        } else void send(null);
      }}
    >
      {cw(lang, "Add")}
    </Button>
  );
  const reinstallAction = (
    <Button
      kind="tone"
      size="small"
      disabled={busy}
      aria-busy={busy}
      aria-label={labelled(sg(lang, "Reinstall"))}
      data-testid="suggested-reinstall"
      onClick={() => void send(null)}
    >
      {sg(lang, "Reinstall")}
    </Button>
  );
  let action;
  // an added program's own failure or missing install: Reinstall, never a second Add
  if (state?.kind === "missing" || (state?.kind === "failed" && tool.added !== undefined))
    action = reinstallAction;
  else if (state?.kind === "added")
    action = (
      <Done className="fl-research-added" testId="suggested-added">
        <Say>{sg(lang, "Added")}</Say>
      </Done>
    );
  else if (state?.kind === "installing")
    action = (
      <Button
        kind="quiet"
        size="small"
        aria-label={labelled(ui(lang, "Cancel"))}
        data-testid="suggested-cancel-install"
        onClick={() => void cancel(tool).catch(() => null)}
      >
        {ui(lang, "Cancel")}
      </Button>
    );
  else if (!keyOpen) action = addAction;

  return (
    <SuggestedToolCard
      id={tool.id}
      name={facts.name}
      // a maker whose name is the tool's says it once
      {...(maker === facts.name ? {} : { maker })}
      covers={sg(lang, facts.covers)}
      cost={costWords(lang, tool)}
      sends={
        program
          ? sg(lang, "Runs on this computer. Made by {maker}, a community project.", { maker })
          : sg(lang, "What your agent asks it, such as searches, goes to {maker}.", { maker })
      }
      {...(state?.kind === "installing"
        ? { status: sg(lang, "Installing…") }
        : state?.kind === "missing"
          ? { status: sg(lang, "Needs installing again before your agent can use it.") }
          : {})}
      action={action}
    >
      {keyOpen && state?.kind !== "installing" && state?.kind !== "added" && (
        <form
          ref={form}
          className="set-tools-key"
          noValidate
          onSubmit={submit}
          data-testid="suggested-key-form"
        >
          {keyPage !== undefined && (
            <div>
              <Button
                kind="link"
                size="small"
                data-testid="suggested-key-page"
                onClick={() => openKeyPage(tool.id)}
              >
                {sg(lang, "Get a key from {maker}", { maker: keyFrom })}
              </Button>
            </div>
          )}
          <TextField
            secret
            name={KEY}
            lang="en"
            label={sg(lang, "Key from {maker}", { maker: keyFrom })}
            note={sg(lang, "Kept on this computer and sent only to {maker}.", { maker: keyFrom })}
            invalid={empty}
            error={sg(lang, "Paste the key from {maker} first.", { maker: keyFrom })}
          />
          <div className="set-cn-actions">
            <Button
              kind="tone"
              size="small"
              type="submit"
              disabled={busy}
              aria-busy={busy}
              data-testid="suggested-key-save"
            >
              {mt(lang, "Save")}
            </Button>
            <Button
              kind="quiet"
              size="small"
              onClick={() => {
                setKeyOpen(false);
                setEmpty(false);
                setLine(null);
                focusKey.current = false;
              }}
            >
              {ui(lang, "Cancel")}
            </Button>
          </div>
        </form>
      )}
      {shown !== null && (
        <p className="set-note" role="status" data-testid="suggested-refused">
          {say(shown)}
        </p>
      )}
    </SuggestedToolCard>
  );
}
