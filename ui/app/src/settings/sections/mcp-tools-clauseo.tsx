// Clauseo's own case-law connector in Settings › Tools (UC-1611, UC-1625 to UC-1628): its card leads India's tools in
// Suggested while the connectors state lists it, with where it stands (connectors-note.ts, what the side said under
// Connectors before Connectors folded into Tools), its cost in Clauseo credits, where its searches go, and the credit
// to Indian Kanoon; its action, Set up or Manage, opens its panel in Tools' place. The panel is Clauseo connectors:
// Back to tools, the card again, and everything the Connectors section held (connectors.tsx, its own chunk: sign-in,
// credits, packs, spend, privacy and the key). `#connectors` opens Tools with the panel open (use-hash-section.ts).
import { SuggestedToolCard } from "@clauseo/components/clauseo/suggested-tools.tsx";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { cr } from "@clauseo/components/lib/words-connectors-room.ts";
import { cw } from "@clauseo/components/lib/words-connectors.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useEffect, useRef } from "react";
import type { SectionContext } from "../sections.tsx";
import { ConnectorsSection } from "./connectors-load.tsx";
import { connectorsNote, shownConnector } from "./connectors-note.ts";
import { Group } from "./parts.tsx";
import { CLAUSEO_CARD } from "./tools-suggested.ts";

/** Clauseo's card; `onOpen` opens its panel, and in the panel itself the card holds no action. */
export function ClauseoCard({
  ctx,
  lang,
  onOpen,
}: {
  ctx: SectionContext;
  lang: Lang;
  onOpen: (() => void) | null;
}) {
  const c = shownConnector(ctx.connectors);
  if (c === undefined) return null;
  const status = connectorsNote(ctx.connectors, lang);
  return (
    <SuggestedToolCard
      id={CLAUSEO_CARD}
      name={sg(lang, "Indian case law, by Clauseo")}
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
          <Button kind="tone" size="small" data-testid="tools-clauseo-open" onClick={onOpen}>
            {sg(lang, c.status === "not_added" ? "Set up" : "Manage")}
          </Button>
        )
      }
    />
  );
}

/** The panel: Back to tools, then Clauseo connectors with its card and the connector's whole block. */
export function ClauseoPanel({
  ctx,
  lang,
  pressed,
  onBack,
}: {
  ctx: SectionContext;
  lang: Lang;
  /** Whether the card's action opened it, so focus goes to Back; a hash's open focuses the section's head. */
  pressed: boolean;
  onBack: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (pressed) back.current?.focus();
  }, [pressed]);
  return (
    <div className="set-tools-panel" data-testid="tools-clauseo-panel">
      <div>
        <Button
          ref={back}
          kind="quiet"
          size="small"
          data-testid="tools-clauseo-back"
          onClick={onBack}
        >
          {sg(lang, "Back to tools")}
        </Button>
      </div>
      <Group
        title={sg(lang, "Clauseo connectors")}
        note={cw(lang, "Paid sources Clauseo can search while it answers.")}
        plate={false}
      >
        <ul className="sg-cards">
          <ClauseoCard ctx={ctx} lang={lang} onOpen={null} />
        </ul>
      </Group>
      <ConnectorsSection ctx={ctx} />
    </div>
  );
}
