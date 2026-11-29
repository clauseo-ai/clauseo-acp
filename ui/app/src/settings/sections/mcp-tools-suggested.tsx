// Settings › Tools' Suggested (UC-1600 on): the tools Clauseo suggests (the view's `suggested`), not yet added, as
// cards in groups by country, the lawyer's own first (tools-suggested.ts), with Clauseo's own case-law card leading
// India's (mcp-tools-clauseo.tsx). Add on an open tool saves it at once; on a sign-in tool it saves, then the section
// starts the browser sign-in, which the tool's row in the lawyer's list shows; on a key tool it opens the key field in
// the card, with the maker's key page beside it, and Save sends the key in the tool's header. An empty key is refused
// in the card; a host's refusal says its line in the card, which stays. Once the host lists the tool as added, the
// card leaves and the tool shows in the lawyer's list. The key lives only in the field's own DOM state, read as the
// form is sent, as the Tools form keeps a header's value.
import { SuggestedToolCard, SuggestedTools } from "@clauseo/components/clauseo/suggested-tools.tsx";
import type { Region } from "@clauseo/components/clauseo/suggested-order.ts";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { cw } from "@clauseo/components/lib/words-connectors.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { say, ui } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { TextField } from "@clauseo/components/ui/text-field.tsx";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { refusalOf } from "./mcp-tools-refusal.ts";
import { Group } from "./parts.tsx";
import type { McpSuggestion, ToolsAnswer } from "./tools-model.ts";
import { cardGroups, costWords, FACTS, regionName } from "./tools-suggested.ts";

/** The key field's name: what Save reads. */
const KEY = "key";

/** What a suggested tool's Add does: saves it (with the pasted key, for a key tool), and answers the save's answer. */
export type AddTool = (tool: McpSuggestion, key: string | null) => Promise<ToolsAnswer>;

/** A refusal's line on a card; none for Cancel in the host's own confirm. A name the lawyer already gave another tool
 * says so, since the card has no name to change. */
function cardLine(lang: Lang, tool: McpSuggestion, answer: ToolsAnswer): string | null {
  if (answer === null || answer === "mcp.save_declined") return null;
  if (answer === "mcp.name_taken")
    return sg(lang, "You already have a tool named {name}. Rename or remove it to add this one.", {
      name: tool.name,
    });
  return refusalOf(lang, answer).words;
}

export function Suggested({
  lang,
  suggested,
  clauseo,
  region,
  add,
  openPage,
}: {
  lang: Lang;
  /** The view's suggested tools; empty while the firm decides the list. */
  suggested: readonly McpSuggestion[];
  /** Clauseo's own case-law card, where the connectors state lists the connector; else null. */
  clauseo: ReactNode | null;
  /** The lawyer's country, guessed from the time zone. */
  region: Region | null;
  add: AddTool;
  /** Opens a maker's page in the browser, as the app opens every outside link. */
  openPage: (url: string) => void;
}) {
  const groups = cardGroups(suggested, clauseo !== null, region);
  if (groups.length === 0) return null;
  return (
    <div data-testid="tools-suggested">
      <Group
        title={sg(lang, "Suggested")}
        note={sg(lang, "Tools for legal work, run online by their makers.")}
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
                  openPage={openPage}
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
  openPage,
}: {
  lang: Lang;
  tool: McpSuggestion;
  add: AddTool;
  openPage: (url: string) => void;
}) {
  const facts = FACTS[tool.id];
  const { maker } = facts;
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
  const keyed = typeof tool.access === "object";
  const keyPage = tool.key_page;

  return (
    <SuggestedToolCard
      id={tool.id}
      name={facts.name}
      // a maker whose name is the tool's says it once
      {...(maker === facts.name ? {} : { maker })}
      covers={sg(lang, facts.covers)}
      cost={costWords(lang, tool)}
      sends={sg(lang, "What your agent asks it, such as searches, goes to {maker}.", { maker })}
      action={
        keyOpen ? undefined : (
          <Button
            ref={addButton}
            kind="tone"
            size="small"
            disabled={busy}
            aria-busy={busy}
            aria-label={`${cw(lang, "Add")} ${facts.name}`}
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
        )
      }
    >
      {keyOpen && (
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
                onClick={() => openPage(keyPage)}
              >
                {sg(lang, "Get a key from {maker}", { maker })}
              </Button>
            </div>
          )}
          <TextField
            secret
            name={KEY}
            lang="en"
            label={cw(lang, "API key")}
            note={sg(lang, "Kept on this computer and sent only to {maker}.", { maker })}
            invalid={empty}
            error={sg(lang, "Paste the key from {maker} first.", { maker })}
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
      {line !== null && (
        <p className="set-note" role="status" data-testid="suggested-refused">
          {say(line)}
        </p>
      )}
    </SuggestedToolCard>
  );
}
