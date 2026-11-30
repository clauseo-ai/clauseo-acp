// Home's line to Settings › Tools' Suggested tools while the lawyer has no tool of their own (home.tsx): what a tool
// does for them, and the way there. It reads the tools' view the main window hears (tools-model.ts); nothing where
// the host has no tools view or no settings window, under the firm's list, or once the lawyer has a tool.
import { useState, useSyncExternalStore } from "react";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { toolsCommandsOf, type ToolsView } from "../../settings/sections/tools-model.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import { settingsOpener } from "../open.ts";

/** Whether the lawyer has no tool of their own yet: their list is in, theirs to add to (not the firm's), and empty. */
const noToolsYet = (view: ToolsView | null): boolean =>
  view !== null && view.control === "lawyer" && view.servers.length === 0;

/** The line, while the lawyer has no tool. */
export function ToolsLine({ transport }: { transport: HostTransport }) {
  const { lang } = useDisplay();
  const [tools] = useState(() => {
    const commands = toolsCommandsOf(transport);
    return {
      open: settingsOpener(transport, "tools"),
      subscribe: (wake: () => void) => commands?.subscribe(() => wake()) ?? (() => {}),
      view: () => commands?.current() ?? null,
    };
  });
  const view = useSyncExternalStore(tools.subscribe, tools.view, tools.view);
  const { open } = tools;
  if (open === undefined || !noToolsYet(view)) return null;
  return (
    <p className="home-tools" data-testid="home-tools">
      <Say>
        {rt(lang, "Add a suggested tool, and Clauseo can search case law and legislation for you.")}
      </Say>
      <Button kind="quiet" size="small" data-testid="home-tools-open" onClick={open}>
        {sg(lang, "Suggested tools")}
      </Button>
    </p>
  );
}
