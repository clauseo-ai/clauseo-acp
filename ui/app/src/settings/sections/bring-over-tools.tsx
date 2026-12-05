// Bring over from other apps: Tools, by Settings › Tools' own import (tools-model.ts's `mcpImport`, behind the host's
// confirm; its lines from mcp-tools-refusal.ts): one row per app the host found with tools not here yet, and its
// Bring them over; else one line that none is left. Then where ChatGPT's and Claude's own tools live (each account), and
// how to add the same tool here by its web address, with Open Tools.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bo } from "@clauseo/components/lib/words-bring-over.ts";
import { mw } from "@clauseo/components/lib/words-mcp-tools.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { settingLabel, settingNote } from "@clauseo/components/ui/recipes-controls.ts";
import { useState, useSyncExternalStore } from "react";
import type { HostTransport } from "../../transport/host-transport.ts";
import { importLines, refusalOf, SOURCE_NAME } from "./mcp-tools-refusal.ts";
import { Group, PlateRow } from "./parts.tsx";
import { toolsCommandsOf, type ImportSource, type ToolsView } from "./tools-model.ts";
import { count } from "./bring-over-lines.ts";

/** Opens Settings › Tools: the window follows its address's hash (use-hash-section.ts). */
const openTools = () => {
  window.location.hash = "#tools";
};

export function BringTools({ transport }: { transport: HostTransport }) {
  const { lang } = useDisplay();
  const [store] = useState(() => {
    const commands = toolsCommandsOf(transport);
    return {
      commands,
      subscribe: (wake: () => void) => commands?.subscribe(() => wake()) ?? (() => {}),
      view: (): ToolsView | null => commands?.current() ?? null,
    };
  });
  const view = useSyncExternalStore(store.subscribe, store.view, store.view);
  const [importing, setImporting] = useState<ImportSource | null>(null);
  const [lines, setLines] = useState<string[] | null>(null);
  const { commands } = store;
  const firm = view?.control === "firm_managed";
  const imports = view === null || firm ? [] : view.importable;
  const bring = async (source: ImportSource) => {
    if (commands === null || importing !== null) return;
    setImporting(source);
    const answer = await commands.mcpImport(source).catch(() => "mcp.secret_store_failed" as const);
    setImporting(null);
    if (answer === "mcp.save_declined" || answer === null) return;
    setLines(
      typeof answer === "object" ? importLines(lang, answer) : [refusalOf(lang, answer).words],
    );
  };
  return (
    <Group title={mw(lang, "Tools")}>
      {imports.map(({ source, count: n }) => (
        <PlateRow key={source} className="bo-row">
          <div className="bo-row-words" data-testid={`bo-tools-${source}`}>
            <p className={settingLabel}>
              {count(lang, n, "1 tool set up in {source}", "{n} tools set up in {source}", {
                source: SOURCE_NAME[source],
              })}
            </p>
          </div>
          <Button
            kind="tone"
            size="small"
            disabled={importing !== null}
            aria-busy={importing === source}
            data-testid={`bo-tools-bring-${source}`}
            onClick={() => void bring(source)}
          >
            {importing === source
              ? mw(lang, "Importing…")
              : n === 1
                ? bo(lang, "Bring it over")
                : bo(lang, "Bring them over")}
          </Button>
        </PlateRow>
      ))}
      {imports.length === 0 && (
        <PlateRow>
          <p className={settingNote} data-testid="bo-tools-none">
            {bo(lang, "No tools left to bring over from Claude Desktop, Claude Code or Codex.")}
          </p>
        </PlateRow>
      )}
      {lines !== null && lines.length > 0 && (
        <PlateRow>
          <div className="bo-done" role="status" data-testid="bo-tools-lines">
            {lines.map((line, i) => (
              <p key={i} className={i === 0 ? "bo-done-head" : "bo-aside"}>
                {say(line)}
              </p>
            ))}
          </div>
        </PlateRow>
      )}
      <PlateRow className="bo-row">
        <div className="bo-row-words">
          <p className={settingNote}>
            {say(
              bo(
                lang,
                "ChatGPT's apps and connectors are kept in your ChatGPT account. To use the same tool here, add it in Tools by its web address.",
              ),
            )}
          </p>
          <p className={settingNote}>
            {say(
              bo(
                lang,
                "Connectors you use in Claude and Claude Cowork are kept in your Claude account. To use one here, add it in Tools by its web address.",
              ),
            )}
          </p>
        </div>
        <Button kind="quiet" size="small" onClick={openTools} data-testid="bo-open-tools">
          {bo(lang, "Open Tools")}
        </Button>
      </PlateRow>
    </Group>
  );
}
