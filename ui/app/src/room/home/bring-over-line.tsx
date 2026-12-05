// Home's card to Settings › Bring over from other apps (decision record 0066): for a lawyer coming from ChatGPT or
// Claude, one line on what can come over and the way there. Only where the host has a settings window; the page itself
// says what this computer holds, so Home reads nothing for it.
import { useState } from "react";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { IconImported } from "@clauseo/components/icons/icons.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bo } from "@clauseo/components/lib/words-bring-over.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { HostTransport } from "../../transport/host-transport.ts";
import { settingsOpener } from "../open.ts";

export function BringOverLine({ transport }: { transport: HostTransport }) {
  const { lang } = useDisplay();
  const [open] = useState(() => settingsOpener(transport, "bring_over"));
  if (open === undefined) return null;
  return (
    <div className="home-bring" data-testid="home-bring-over">
      <span className="home-bring-icon" aria-hidden>
        <IconImported size={16} />
      </span>
      <p className="home-bring-words">
        <Say>
          {bo(lang, "Coming from ChatGPT or Claude? Bring over your old chats, skills and tools.")}
        </Say>
      </p>
      <Button kind="tone" size="small" data-testid="home-bring-over-open" onClick={open}>
        {bo(lang, "Bring them over")}
      </Button>
    </div>
  );
}
