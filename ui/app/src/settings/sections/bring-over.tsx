// Settings › Bring over from other apps (decision record 0066): old chats from ChatGPT, Claude, Claude Code and Codex
// as documents in a matter (bring-over-chats.tsx), then skills (bring-over-skills.tsx) and tools
// (bring-over-tools.tsx) from the same apps. What this computer holds is read once as the section opens
// (`other_apps`), and again after an import; until it answers the section shows nothing.
import type { SectionContext } from "../sections.tsx";
import { OldChats } from "./bring-over-chats.tsx";
import { useOtherApps } from "./bring-over-model.ts";
import { BringSkills } from "./bring-over-skills.tsx";
import { BringTools } from "./bring-over-tools.tsx";

export function BringOverSection({ ctx }: { ctx: SectionContext }) {
  const { found, reload } = useOtherApps(ctx.transport);
  if (found === null) return null;
  return (
    <div className="set-tools bo" data-testid="bring-over-section">
      <OldChats transport={ctx.transport} found={found} reload={reload} />
      <BringSkills transport={ctx.transport} found={found} reload={reload} />
      <BringTools transport={ctx.transport} />
    </div>
  );
}
