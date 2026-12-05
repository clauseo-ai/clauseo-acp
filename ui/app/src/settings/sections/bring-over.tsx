// Settings › Bring over from other apps (decision record 0066): old chats from ChatGPT, Claude, Claude Code and Codex
// as documents in a matter (bring-over-chats.tsx), then skills (bring-over-skills.tsx) and tools
// (bring-over-tools.tsx) from the same apps. What this computer holds is read once as the section opens
// (`other_apps`), and again after an import; until it answers the section says it is looking, and when it could not
// look it says so, with Try again, never as zero chats.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bo } from "@clauseo/components/lib/words-bring-over.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { SectionContext } from "../sections.tsx";
import { OldChats } from "./bring-over-chats.tsx";
import { useOtherApps } from "./bring-over-model.ts";
import { BringSkills } from "./bring-over-skills.tsx";
import { BringTools } from "./bring-over-tools.tsx";

export function BringOverSection({ ctx }: { ctx: SectionContext }) {
  const { apps, reload, retry } = useOtherApps(ctx.transport);
  if (apps.k === "loading") return <BringOverLooking />;
  if (apps.k === "failed") return <BringOverLookFailed onRetry={retry} />;
  return (
    <div className="set-tools bo" data-testid="bring-over-section">
      <OldChats transport={ctx.transport} found={apps.found} reload={reload} />
      <BringSkills transport={ctx.transport} found={apps.found} reload={reload} />
      <BringTools transport={ctx.transport} />
    </div>
  );
}

/** Until `other_apps` first answers: the page is looking, announced. */
export function BringOverLooking() {
  const { lang } = useDisplay();
  return (
    <div className="set-tools bo" data-testid="bring-over-section">
      <p className="bo-reading" role="status" data-testid="bo-looking">
        {bo(lang, "Looking for other apps on this computer…")}
      </p>
    </div>
  );
}

/** `other_apps` did not answer: said in plain words, with Try again. */
export function BringOverLookFailed({ onRetry }: { onRetry: () => void }) {
  const { lang } = useDisplay();
  return (
    <div className="set-tools bo" data-testid="bring-over-section">
      <div className="bo-panel bo-trouble" role="alert" data-testid="bo-look-failed">
        <p>{bo(lang, "Clauseo couldn't look for other apps on this computer.")}</p>
        <Button kind="tone" size="small" data-testid="bo-look-again" onClick={onRetry}>
          {bo(lang, "Try again")}
        </Button>
      </div>
    </div>
  );
}
