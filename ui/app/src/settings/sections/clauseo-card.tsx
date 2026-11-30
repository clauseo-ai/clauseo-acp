// Clauseo's own case-law card (UC-1611, UC-1625, UC-1626): where it stands (connectors-note.ts), its cost in Clauseo
// credits, where its searches go and the credit to Indian Kanoon, with its one action, Set up or Manage, read aloud with
// the card's name as the other cards' actions are ("Manage Indian case law, by Clauseo"). Settings ›
// Tools' Suggested (mcp-tools-clauseo.tsx) opens its panel with it; first start's step (room/first-run/first-tools.tsx)
// opens Settings there. Apart from the panel so the step carries none of the panel's code.
import { SuggestedToolCard } from "@clauseo/components/clauseo/suggested-tools.tsx";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { cr } from "@clauseo/components/lib/words-connectors-room.ts";
import { cw } from "@clauseo/components/lib/words-connectors.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { ConnectorsState } from "../../transport/protocol.ts";
import { connectorsNote, shownConnector } from "./connectors-note.ts";
import { CLAUSEO_CARD } from "./tools-suggested.ts";

/** Clauseo's card; `onOpen` opens its panel, and in the panel itself the card holds no action. */
export function ClauseoCard({
  connectors,
  lang,
  onOpen,
}: {
  /** The connectors' state; the card shows while it lists a connector. */
  connectors: ConnectorsState;
  lang: Lang;
  onOpen: (() => void) | null;
}) {
  const c = shownConnector(connectors);
  if (c === undefined) return null;
  const status = connectorsNote(connectors, lang);
  const name = sg(lang, "Indian case law, by Clauseo");
  const act = sg(lang, c.status === "not_added" ? "Set up" : "Manage");
  return (
    <SuggestedToolCard
      id={CLAUSEO_CARD}
      name={name}
      properName={false}
      // the panel's own block says what it covers, under its name
      {...(onOpen === null
        ? {}
        : {
            covers: cw(
              lang,
              "Judgments of the Supreme Court, the High Courts and tribunals, with statutes.",
            ),
          })}
      cost={sg(lang, "Clauseo credits")}
      sends={sg(lang, "What your agent asks it, such as searches, goes to {maker}.", {
        maker: "Clauseo",
      })}
      credit={cr(lang, "Powered by Indian Kanoon")}
      {...(status === undefined ? {} : { status })}
      action={
        onOpen === null ? undefined : (
          <Button
            kind="tone"
            size="small"
            aria-label={`${act} ${name}`}
            data-testid="tools-clauseo-open"
            onClick={onOpen}
          >
            {act}
          </Button>
        )
      }
    />
  );
}
