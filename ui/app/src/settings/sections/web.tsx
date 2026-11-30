// Settings, Web and views (run 3; what Privacy held before): what Claude and ChatGPT may reach beyond the matter's
// papers. The tools' switches, web search and the browser, each led by its glyph with the state on it, one helper line
// each, each flip one patch. Web search's row carries, behind an info icon opening below it, the service Claude's web
// searches go through (Brave Search; D-068). A locked switch shows the host's value, its glyph locked, and the room's
// lock reason, "Managed by firm", in its helper's place. Nothing under the message box says whether a conversation has
// them (run 2): both are on unless the lawyer or the firm turns them off here. The Browser row is also the one place
// that says why the agent can't browse (run 2): while the switch is on and unlocked, its helper gives the download of
// Clauseo's own browser on a Mac (its share, its check, or why it failed), or why the host last found the browser not
// ready (not installed, the firm's policy, a policy it couldn't read, Windows' per-user Chrome), with Try again where a
// re-read of the policy can help (browser-note.ts, store/browser-state.ts). Under them, a group of its own: the switch
// for interactive views in answers (`tools.views`), locked as the others are. Last, the unsafe sites the lawyer let
// through, each with Remove (allowed-sites.tsx, 0053), its note saying what the unsafe-site list is.
//
// The switches are the host's: SettingsView.tools, the effective `web_search`, `browser` and `views`, in get_settings
// and settings_changed, and a flip is HostCommand::SetToolSettings { patch }, refused whole with settings.locked when
// it names a locked key, then settings_changed. Only the settings window sends it (the main window's host refuses it),
// and this pane is the only place that does. A change applies from the next conversation's start; one already open
// keeps its tools. `locked` may list `tools.web_search`, `tools.browser` and `tools.views`.
import type { ReactNode } from "react";
import { ToolGlyph } from "@clauseo/components/icons/tool-glyph.tsx";
import { tw } from "@clauseo/components/lib/words-tools.ts";
import { toolsLine } from "@clauseo/components/lib/words-tools-line.ts";
import { vw } from "@clauseo/components/lib/words-views.ts";
import { useSettingsWords } from "@clauseo/components/lib/words-settings.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { InfoTip } from "@clauseo/components/ui/info-tip.tsx";
import { SettingRow } from "@clauseo/components/ui/settings-row.tsx";
import { browserStateOf, useBrowserState } from "../../store/browser-state.ts";
import type { ToolsSettingsView } from "../../transport/protocol.ts";
import type { SectionContext } from "../sections.tsx";
import { AllowedSites } from "./allowed-sites.tsx";
import { browserNote } from "./browser-note.ts";
import { Group, PlateRow } from "./parts.tsx";

/** Each tool's glyph: web search, the browser, interactive views (`tools.views`). */
const GLYPH = { web_search: "web", browser: "browser", views: "views" } as const satisfies Record<
  keyof ToolsSettingsView,
  string
>;

function ToolRow({
  ctx,
  tools,
  tool,
  label,
  note,
  info,
  action,
}: {
  ctx: SectionContext;
  tools: ToolsSettingsView;
  tool: keyof ToolsSettingsView;
  label: string;
  note: string;
  info?: ReactNode;
  /** Optional: a button under the row's words, such as the browser's Try again; never while locked. */
  action?: ReactNode;
}) {
  const w = useSettingsWords();
  const locked = ctx.toolLocked(tool);
  const on = tools[tool];
  return (
    <PlateRow disabled={locked}>
      <SettingRow
        className="py-0"
        control="switch"
        icon={
          <ToolGlyph glyph={GLYPH[tool]} state={locked ? "locked" : on ? "on" : "off"} size={16} />
        }
        label={label}
        info={info}
        note={locked ? toolsLine(w.lang, "Managed by firm") : note}
        checked={on}
        disabled={locked}
        onCheckedChange={(next) => ctx.chooseTool(tool, next)}
      />
      {!locked && action !== undefined && <div className="set-row-act">{action}</div>}
    </PlateRow>
  );
}

export function WebAndViews({ ctx }: { ctx: SectionContext }) {
  const w = useSettingsWords();
  const { tools } = ctx.settings;
  const browserOn = tools?.browser === true;
  const browser = useBrowserState(ctx.transport);
  const said = browserOn ? browserNote(browser, ctx.display.platform) : null;
  return (
    <>
      {tools !== undefined && (
        <Group title={w.s("On the web")} note={tw(w.lang, "Changes apply to new conversations.")}>
          <ToolRow
            ctx={ctx}
            tools={tools}
            tool="web_search"
            label={w.s("Web search")}
            note={w.s("Search the web and read pages.")}
            info={
              <InfoTip label={w.s("More about Brave Search")} side="bottom">
                {w.say(
                  w.s(
                    "Claude's web searches go through Brave Search, a service Anthropic uses to run web searches.",
                  ),
                )}
              </InfoTip>
            }
          />
          <ToolRow
            ctx={ctx}
            tools={tools}
            tool="browser"
            label={w.s("Browser")}
            note={
              said === null
                ? w.s("Clauseo uses it to open web pages. Runs on this computer.")
                : w.s(said.key, said.n === undefined ? undefined : { n: said.n })
            }
            {...(said?.retry === true
              ? {
                  action: (
                    <Button
                      kind="quiet"
                      size="small"
                      data-testid="browser-try-again"
                      disabled={said.checking}
                      aria-busy={said.checking}
                      onClick={() => browserStateOf(ctx.transport).recheck()}
                    >
                      {w.s("Try again")}
                    </Button>
                  ),
                }
              : {})}
          />
        </Group>
      )}
      {/* interactive views in answers (tools.views), beside the browser: a group of its one switch, named by it */}
      {tools !== undefined && (
        <Group>
          <ToolRow
            ctx={ctx}
            tools={tools}
            tool="views"
            label={vw(w.lang, "Interactive views in answers")}
            note={`${vw(
              w.lang,
              "Chronologies, charts and tables you can sort, in the answer. Sealed off from the web.",
            )} ${tw(w.lang, "Changes apply to new conversations.")}`}
          />
        </Group>
      )}
      <AllowedSites transport={ctx.transport} />
    </>
  );
}
