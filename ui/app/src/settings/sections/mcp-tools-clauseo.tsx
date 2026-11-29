// Clauseo's own case-law connector in Settings › Tools (UC-1611, UC-1625 to UC-1628): its card leads India's tools in
// Suggested while the connectors state lists it, with where it stands (connectors-note.ts, what the side said under
// Connectors before Connectors folded into Tools), its cost in Clauseo credits, where its searches go, and the credit
// to Indian Kanoon (clauseo-card.tsx, which first start's step shows too); its action, Set up or Manage, opens its
// panel in Tools' place. The panel is Clauseo connectors:
// Back to tools, the card again, and everything the Connectors section held (connectors.tsx, its own chunk: sign-in,
// credits, packs, spend, privacy and the key). `#connectors` opens Tools with the panel open (use-hash-section.ts).
import type { Lang } from "@clauseo/components/lib/display.ts";
import { cw } from "@clauseo/components/lib/words-connectors.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useEffect, useRef } from "react";
import type { SectionContext } from "../sections.tsx";
import { ConnectorsSection } from "./connectors-load.tsx";
import { Group } from "./parts.tsx";
import { ClauseoCard } from "./clauseo-card.tsx";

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
          <ClauseoCard connectors={ctx.connectors} lang={lang} onOpen={null} />
        </ul>
      </Group>
      <ConnectorsSection ctx={ctx} />
    </div>
  );
}
