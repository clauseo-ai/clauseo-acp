// First start's Skills and tools step (UC-1900 on; Rohan, 1 Dec), the app's side of first-extras.tsx: the suggested
// skills marked for first start (library/suggested-skill-cards.tsx, the lawyer's country first), each added after its
// question and undone at once while the step stands; and the suggested tools marked for first start, as run 2's step
// drew them (decision record 0063), each the main window's card (library/suggested-tool-card.tsx), which Skills and
// connectors' Connectors list shows too. A tool that takes a key, a program, and
// Clauseo's own case-law card are Settings' alone (the card's words would split from the thread's bare chunk, which
// shares them). Loaded in its own chunk, its cards' sheet with it (first-screen.tsx).
import { useEffect, useState, useSyncExternalStore } from "react";
import { FirstExtrasStep } from "@clauseo/components/clauseo/first-launch/first-extras.tsx";
import { SuggestedTools } from "@clauseo/components/clauseo/suggested-tools.tsx";
import { guessRegion } from "@clauseo/components/clauseo/suggested-order.ts";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import type { Ref } from "react";
import { toolsCommandsOf, type ToolsCommands } from "../../settings/sections/tools-model.ts";
import { firstStartGroups, regionName } from "../../settings/sections/tools-suggested.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import { SuggestedSkillCards } from "../../library/suggested-skill-cards.tsx";
import { RoomToolCard } from "../../library/suggested-tool-card.tsx";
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
            <RoomToolCard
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
