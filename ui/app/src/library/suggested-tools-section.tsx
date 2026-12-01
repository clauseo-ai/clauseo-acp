// Skills and connectors' suggested tools, in the Connectors list between what comes with Clauseo and the lawyer's own:
// a group in the list's form headed as Settings › Tools heads it, its line, then the tools Clauseo suggests as the
// main window's cards (suggested-tool-card.tsx, first start's add by id), in Settings' order by country, the
// lawyer's first. Every one shows, added ones saying where they stand; it opens on the few (first start's, the
// lawyer's country's and the added ones) with Show all under them, as the suggested skills do. A tool that takes a
// key, or runs on this computer, says Add in Settings, which opens Settings at Tools. Nothing while the tools view has
// not come, the firm decides the list, or the host suggests none.
import { guessRegion } from "@clauseo/components/clauseo/suggested-order.ts";
import { SuggestedTools } from "@clauseo/components/clauseo/suggested-tools.tsx";
import { HeadingLevel } from "@clauseo/components/clauseo/heading.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useId, useState, useSyncExternalStore } from "react";
import { quietly } from "../room/open.ts";
import { toolsCommandsOf, type ToolsCommands } from "../settings/sections/tools-model.ts";
import { inFew, isProgram, placeGroups, regionName } from "../settings/sections/tools-suggested.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import { RoomToolCard } from "./suggested-tool-card.tsx";

export function SuggestedToolsSection({
  transport,
  onChanged,
}: {
  transport: HostTransport;
  /** After an add or a sign-in: the place's list read again. */
  onChanged: () => void;
}) {
  const commands = toolsCommandsOf(transport);
  if (commands === null) return null;
  return <Section transport={transport} commands={commands} onChanged={onChanged} />;
}

function Section({
  transport,
  commands,
  onChanged,
}: {
  transport: HostTransport;
  commands: ToolsCommands;
  onChanged: () => void;
}) {
  const { lang } = useDisplay();
  const [over] = useState(() => ({
    subscribe: (wake: () => void) => commands.subscribe(() => wake()),
    view: () => commands.current(),
  }));
  const view = useSyncExternalStore(over.subscribe, over.view, over.view);
  const [region] = useState(guessRegion);
  const [whole, setWhole] = useState(false);
  const head = useId();
  if (view === null || view.control !== "lawyer" || view.suggested === undefined) return null;
  const list = view.suggested;
  const folds = list.some((s) => !inFew(s, region));
  const groups = placeGroups(list, region, folds && !whole);
  if (groups.length === 0) return null;
  const open = transport.openSettings;
  const openTools =
    open === undefined ? null : () => void quietly("open_settings", open.call(transport, "tools"));
  return (
    <section
      className="lib-group lib-suggested"
      aria-labelledby={head}
      data-testid="library-suggested-tools"
    >
      <h3 className="lib-group-head" id={head}>
        <span>{sg(lang, "Suggested tools")}</span>
      </h3>
      <p className="lib-suggested-line">
        <Say>
          {sg(
            lang,
            list.some(isProgram)
              ? "Tools for legal work. Most run online by their makers; some run on this computer."
              : "Tools for legal work, run online by their makers.",
          )}
        </Say>
      </p>
      <HeadingLevel level={4}>
        <SuggestedTools
          groups={groups.map((g) => ({
            key: g.region ?? "any",
            title: regionName(lang, g.region),
            cards: g.items.map((card) =>
              card.kind === "clauseo" ? null : (
                <RoomToolCard
                  key={card.tool.id}
                  lang={lang}
                  tool={card.tool}
                  view={view}
                  commands={commands}
                  openTools={openTools}
                  noteClass="lib-suggested-note"
                  doneClass="lib-suggested-note"
                  onAnswered={onChanged}
                />
              ),
            ),
          }))}
        />
      </HeadingLevel>
      {folds && (
        <span className="sg-skill-more">
          <Button
            kind="tone"
            size="small"
            aria-expanded={whole}
            data-testid="suggested-tools-all"
            onClick={() => setWhole(!whole)}
          >
            {whole
              ? sk(lang, "Show fewer")
              : sg(lang, "Show all {count} suggested tools", { count: list.length })}
          </Button>
        </span>
      )}
    </section>
  );
}
