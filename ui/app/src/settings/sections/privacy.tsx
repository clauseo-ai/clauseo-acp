// Settings, Privacy: what leaves this computer, and who sees it (design/03-system/src/pages/settings/sections-c.tsx,
// Privacy), holding only what is true now, icons first and in the fewest words (DESIGN.md §Icons). The group's note
// says once what goes to a plan; then one row per plan the window knows, naming where. Then a row for the websites Clauseo visits, its explanation behind an info
// icon, unless the host's switches have both tools off. Under the rows, one line on what Clauseo fetches by itself
// when it starts (D-064): each plan's limits. Then the tools' switches, web search and the browser, each led
// by its glyph with the state on it, one helper line each, each flip one patch. Web search's row carries, behind an
// info icon opening below it, the service Claude's web searches go through (Brave Search; D-068). A locked switch shows the host's value,
// its glyph locked, and the room's lock reason, "Managed by firm", in its helper's place. Nothing under the message box
// says whether a conversation has them (run 2): both are on unless the lawyer or the firm turns them off here. The
// Browser row is also the one place that says why the agent can't browse (run 2): while the switch is on and unlocked,
// its helper gives the download of Clauseo's own browser on a Mac (its share, its check, or why it failed), or why the
// host last found the browser not ready (not installed, the firm's policy, a policy it couldn't read, Windows'
// per-user Chrome), with Try again where a re-read of the policy can help (browser-note.ts, store/browser-state.ts).
// Then the anonymous counts' switch (D-052), in the first run's words (UD1's "Send anonymous counts" and what they
// hold), the same `privacy.counts` the first run writes: SettingsView.privacy, a flip one SetPrivacySettings patch,
// settings_changed to both windows. A firm's lock shows it off and disabled, with "Managed by firm" under its line.
// After the first run's line, one sentence of Settings' own: crash reports go with counts (0060).
// Left out until something stands behind them: a case-law source's row, the row for Clauseo's anonymous counts, and
// the crash report switch.
//
// First of all, where the desktop lists one, the Permissions group: the first-start step's rows (permissions.tsx).
// Last, the sites allowed past the unsafe-site list, each with Remove (allowed-sites.tsx, 0053).
//
// The switches are the host's: SettingsView.tools, the effective `web_search` and `browser`, in get_settings and
// settings_changed, and a flip is HostCommand::SetToolSettings { patch }, refused whole with settings.locked when it
// names a locked key, then settings_changed. Only the settings window sends it (the main window's host refuses it),
// and this pane is the only place that does. A change applies from the next conversation's start; one already open
// keeps its tools. `locked` may list `tools.web_search` and `tools.browser`. Under them, a group of its own: the switch
// for interactive views in answers (`tools.views`), locked as the others are.
import { fl } from "@clauseo/components/lib/words-first-launch.ts";
import type { ReactNode } from "react";
import { useSettingsWords } from "@clauseo/components/lib/words-settings.ts";
import { ToolGlyph } from "@clauseo/components/icons/tool-glyph.tsx";
import { tw } from "@clauseo/components/lib/words-tools.ts";
import { toolsLine } from "@clauseo/components/lib/words-tools-line.ts";
import { vw } from "@clauseo/components/lib/words-views.ts";
import { InfoTip } from "@clauseo/components/ui/info-tip.tsx";
import { SettingRow } from "@clauseo/components/ui/settings-row.tsx";
import { PLAN_NAME } from "../../room/limits/plan-model.ts";
import { browserStateOf, useBrowserState } from "../../store/browser-state.ts";
import type { AgentKind, ToolsSettingsView } from "../../transport/protocol.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { browserNote } from "./browser-note.ts";
import type { SectionContext } from "../sections.tsx";
import { AllowedSites } from "./allowed-sites.tsx";
import { PermissionsGroup } from "./permissions.tsx";
import { Group, PlateRow } from "./parts.tsx";
import { KINDS } from "./usage-note.ts";

/** The plans this window knows of, in the design's order: those in the limits view, or both while it has none. */
function plansOf(ctx: SectionContext): readonly AgentKind[] {
  const known = KINDS.filter((kind) => ctx.limits[kind] !== undefined);
  return known.length > 0 ? known : KINDS;
}

function Dest({ kind }: { kind: AgentKind }) {
  const w = useSettingsWords();
  const name = PLAN_NAME[kind];
  return (
    <div className="set-dest set-dest-alone" data-testid={`dest-${kind}`}>
      <p className="set-dest-to">
        <span>{w.say(w.s("To {name}, on your plan", { name }))}</span>
      </p>
    </div>
  );
}

/** The websites Clauseo visits: the pages it reads, and those its browser opens, go to them from this computer. */
function WebsitesDest() {
  const w = useSettingsWords();
  return (
    <div className="set-dest set-dest-alone" data-testid="dest-websites">
      <p className="set-dest-to">
        <span>{w.say(w.s("To the websites Clauseo visits"))}</span>
        <InfoTip label={w.s("About websites")}>
          {w.say(w.s("Websites see Clauseo's visits, as they see any browser's."))}
        </InfoTip>
      </p>
    </div>
  );
}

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

/** The anonymous counts' switch, as the first run's: on unless the lawyer or the firm turned it off. */
function CountsRow({ ctx }: { ctx: SectionContext }) {
  const w = useSettingsWords();
  const locked = ctx.countsLocked();
  const on = !locked && ctx.settings.privacy?.counts === true;
  return (
    <Group>
      <PlateRow disabled={locked}>
        <SettingRow
          className="py-0"
          control="switch"
          label={fl(w.lang, "Send anonymous counts")}
          note={`${fl(
            w.lang,
            "How many questions, which features, how long answers take. Never your papers, your questions or the answers.",
          )} ${w.s("If Clauseo crashes, a short crash report goes with them, never anything from your papers.")}`}
          managed={locked ? w.s("Managed by firm") : undefined}
          checked={on}
          disabled={locked}
          onCheckedChange={(next) => ctx.chooseCounts(next)}
        />
      </PlateRow>
    </Group>
  );
}

export function Privacy({ ctx }: { ctx: SectionContext }) {
  const w = useSettingsWords();
  const { tools } = ctx.settings;
  const browserOn = tools?.browser === true;
  const browser = useBrowserState(ctx.transport);
  const said = browserOn ? browserNote(browser, ctx.display.platform) : null;
  const webOff = tools !== undefined && !tools.web_search && !browserOn;
  return (
    <>
      {/* what macOS or Windows needs answered (issue 5, #1303): first, since it asks for an act; only with a row */}
      <PermissionsGroup ctx={ctx} />
      {/* what goes to a plan, said once for every plan, as the group's note */}
      <Group
        title={w.s("What leaves this computer")}
        note={w.s("Questions, the papers' parts they need, web searches.")}
        foot={w.s(
          "When it starts, Clauseo asks Claude or ChatGPT how much of your plan is left. No papers or questions go with it.",
        )}
      >
        {plansOf(ctx).map((kind) => (
          <Dest key={kind} kind={kind} />
        ))}
        {!webOff && <WebsitesDest />}
      </Group>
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
                ? w.s("Claude and ChatGPT use it. Runs on this computer.")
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
      {ctx.settings.privacy !== undefined && <CountsRow ctx={ctx} />}
      <AllowedSites transport={ctx.transport} />
    </>
  );
}
