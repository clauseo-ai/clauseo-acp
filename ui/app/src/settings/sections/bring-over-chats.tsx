// Bring over from other apps: Old chats. First where they go: the matter imported chats went into before, or a new
// matter, Imported chats, in the default location, with Change folder (the native folder dialog). Then one row per
// app: ChatGPT and Claude, whose chats come in the zip each emails, with How to get it (the steps, bring-over-guide.tsx)
// and Choose the zip; Claude Code and Codex, whose chats are on this computer, with how many and Look at them. The row
// in use holds the panel under it: reading, the list (bring-over-list.tsx), why nothing was listed with what mends it,
// or what came over.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bo, type BringOverKey } from "@clauseo/components/lib/words-bring-over.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { settingLabel, settingNote } from "@clauseo/components/ui/recipes-controls.ts";
import { Fragment, useState } from "react";
import type { ChatApp, OtherAppsFound, PickedFolder } from "../../transport/bindings.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import { Group, PlateRow } from "./parts.tsx";
import { ExportGuide, type ExportApp } from "./bring-over-guide.tsx";
import { ChatList } from "./bring-over-list.tsx";
import { count, doneLines, troubleLine } from "./bring-over-lines.ts";
import { appOf, useChats, type ChatsFlow } from "./bring-over-model.ts";

const NAMES: Record<ChatApp, string> = {
  chatgpt: "ChatGPT",
  claude: "Claude",
  claude_code: "Claude Code",
  codex: "Codex",
};

const EXPORT_LINE: Record<ExportApp, BringOverKey> = {
  chatgpt: "Chats from chatgpt.com and the ChatGPT app, from the zip file ChatGPT emails you.",
  claude: "Chats from claude.ai and the Claude app, from the zip file Claude emails you.",
};

/** The panel under the row in use: reading, the list, why nothing was listed, or what came over. */
export function ChatsPanel({
  flow,
  matterName,
  onBring,
}: {
  flow: ChatsFlow;
  matterName: string;
  onBring: () => void;
}) {
  const { lang } = useDisplay();
  const { phase } = flow;
  if (phase.k === "idle") return null;
  if (phase.k === "reading")
    return (
      <div className="bo-panel" role="status" data-testid="bo-reading">
        <p className="bo-reading">{bo(lang, "Reading the chats…")}</p>
        <p className="bo-aside">{bo(lang, "A large file can take a minute or two.")}</p>
      </div>
    );
  if (phase.k === "trouble") {
    const from = phase.from;
    const fromExport = from === null || appOf(from) === null;
    return (
      <div className="bo-panel bo-trouble" role="alert" data-testid="bo-trouble">
        <p>{say(troubleLine(lang, phase.trouble, fromExport))}</p>
        {phase.trouble.k === "expired" && from !== null && (
          <Button kind="tone" size="small" onClick={() => flow.read(from)}>
            {bo(lang, "Look again")}
          </Button>
        )}
        {phase.trouble.k === "picker" && (
          <Button
            kind="tone"
            size="small"
            data-testid="bo-picker-again"
            onClick={() => flow.chooseExport()}
          >
            {bo(lang, "Try again")}
          </Button>
        )}
      </div>
    );
  }
  if (phase.k === "done")
    return (
      <div className="bo-panel bo-done" role="status" data-testid="bo-done">
        {doneLines(lang, phase.written, phase.already, phase.matter).map((line, i) => (
          <p key={i} className={i === 0 ? "bo-done-head" : "bo-aside"}>
            {say(line)}
          </p>
        ))}
      </div>
    );
  return (
    <div className="bo-panel">
      <ChatList flow={flow} matterName={matterName} onBring={onBring} />
    </div>
  );
}

export function OldChats({
  transport,
  found,
  reload,
}: {
  transport: HostTransport;
  found: OtherAppsFound;
  reload: () => void;
}) {
  const { lang } = useDisplay();
  const flow = useChats(transport, reload);
  // the row whose press started the panel: an export's app, or a local app
  const [active, setActive] = useState<ChatApp | null>(null);
  const [guide, setGuide] = useState<ExportApp | null>(null);
  const [folder, setFolder] = useState<PickedFolder | null>(null);
  const into = found.into ?? null;
  const newName = bo(lang, "Imported chats");
  const matterName = into?.name ?? newName;
  const where =
    into !== null
      ? bo(lang, "The matter {name}, in {folder}", { name: into.name, folder: into.folder })
      : folder !== null
        ? bo(lang, "A new matter, Imported chats, in {folder}", { folder: folder.display })
        : found.new_matter_place !== undefined
          ? bo(lang, "A new matter, Imported chats, in {folder}", {
              folder: found.new_matter_place,
            })
          : bo(lang, "A new matter, Imported chats, in the folder you chose");
  const busy = flow.phase.k === "reading" || flow.phase.k === "importing";
  // the row moves only once the picker answers: a cancelled one leaves the panel where it was
  const choose = (app: ExportApp) => flow.chooseExport(() => setActive(app));
  const look = (app: "claude_code" | "codex") => {
    setActive(app);
    flow.read({ app });
  };
  const bring = () =>
    flow.bring(
      into === null ? null : { matter: into.matter, name: into.name },
      into === null ? folder : null,
      newName,
    );
  // a picker that fails says so beside the destination; a cancelled one changes nothing
  const [folderFailed, setFolderFailed] = useState(false);
  const chooseFolder =
    transport.pickChatsFolder === undefined
      ? null
      : () =>
          void transport.pickChatsFolder?.().then(
            (picked) => {
              setFolderFailed(false);
              if (picked !== null) setFolder(picked);
            },
            () => setFolderFailed(true),
          );
  const panel = (app: ChatApp) =>
    active === app && (
      <PlateRow className="bo-panel-row">
        <ChatsPanel flow={flow} matterName={matterName} onBring={bring} />
      </PlateRow>
    );
  return (
    <Group
      title={bo(lang, "Old chats")}
      note={bo(
        lang,
        "Each chat becomes a document in a matter, so Clauseo can read it, and you can find it and mention it with @.",
      )}
    >
      <PlateRow className="bo-row">
        <div className="bo-row-words" data-testid="bo-where">
          <p className={settingNote}>{bo(lang, "They go into")}</p>
          <p className={settingLabel} data-testid="bo-where-line">
            <bdi>{where}</bdi>
          </p>
        </div>
        {into === null && chooseFolder !== null && (
          <Button
            kind="quiet"
            size="small"
            disabled={busy}
            onClick={chooseFolder}
            data-testid="bo-change-folder"
          >
            {bo(lang, "Change folder")}
          </Button>
        )}
      </PlateRow>
      {folderFailed && into === null && chooseFolder !== null && (
        <FolderPickerFailed onRetry={chooseFolder} busy={busy} />
      )}
      {(["chatgpt", "claude"] as const).map((app) => (
        <Fragment key={app}>
          <PlateRow className="bo-row">
            <div className="bo-row-words" data-testid={`bo-app-${app}`}>
              <p className={settingLabel}>{NAMES[app]}</p>
              <p className={settingNote}>{say(bo(lang, EXPORT_LINE[app]))}</p>
            </div>
            <Button
              kind="quiet"
              size="small"
              aria-expanded={guide === app}
              data-testid={`bo-how-${app}`}
              onClick={() => setGuide(guide === app ? null : app)}
            >
              {guide === app ? bo(lang, "Hide the steps") : bo(lang, "How to get it")}
            </Button>
            {transport.pickExport !== undefined && (
              <Button
                kind="tone"
                size="small"
                disabled={busy}
                data-testid={`bo-choose-${app}`}
                onClick={() => choose(app)}
              >
                {bo(lang, "Choose the zip")}
              </Button>
            )}
          </PlateRow>
          {guide === app && (
            <PlateRow className="bo-panel-row">
              <ExportGuide
                app={app}
                transport={transport}
                onChoose={transport.pickExport === undefined || busy ? null : () => choose(app)}
              />
            </PlateRow>
          )}
          {panel(app)}
        </Fragment>
      ))}
      {(["claude_code", "codex"] as const).map((app) => {
        const n = app === "codex" ? found.codex_chats : found.claude_code_chats;
        return (
          <Fragment key={app}>
            <PlateRow className="bo-row">
              <div className="bo-row-words" data-testid={`bo-app-${app}`}>
                <p className={settingLabel}>{NAMES[app]}</p>
                <p className={settingNote} data-testid={`bo-count-${app}`}>
                  {n === 0
                    ? bo(lang, "None on this computer")
                    : count(lang, n, "1 chat on this computer", "{n} chats on this computer")}
                </p>
              </div>
              {n > 0 && (
                <Button
                  kind="tone"
                  size="small"
                  disabled={busy}
                  data-testid={`bo-look-${app}`}
                  onClick={() => look(app)}
                >
                  {bo(lang, "Look at them")}
                </Button>
              )}
            </PlateRow>
            {panel(app)}
          </Fragment>
        );
      })}
    </Group>
  );
}

/** The folder picker for a new matter's place did not open: said beside the destination, with Try again, which waits
 * while chats are read or brought over, as Change folder does. */
export function FolderPickerFailed({ onRetry, busy }: { onRetry: () => void; busy: boolean }) {
  const { lang } = useDisplay();
  return (
    <PlateRow className="bo-row">
      <div className="bo-panel bo-trouble" role="alert" data-testid="bo-folder-failed">
        <p>{bo(lang, "Clauseo couldn't open the folder picker.")}</p>
        <Button
          kind="tone"
          size="small"
          data-testid="bo-folder-again"
          disabled={busy}
          onClick={onRetry}
        >
          {bo(lang, "Try again")}
        </Button>
      </div>
    </PlateRow>
  );
}
