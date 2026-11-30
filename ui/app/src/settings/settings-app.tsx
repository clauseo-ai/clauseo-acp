// The settings window's page: the frame (ui/components' SettingsWindow) over the sections built so far (sections.tsx),
// each control one patch to the display store, which both windows share. The open section follows the address's hash
// (use-hash-section.ts). Each time the window opens it sends the connectors' `check` once, since the host reads the
// connector's liveness only then and Tools' Clauseo card shows only once a state lists it (U15). The store says when the settings or the
// locks change, from this window, the other, or the host, and the controls follow; the window's own caption buttons
// are wired off the Mac, as the room's are.
import { SettingsWindow } from "@clauseo/components/clauseo/settings-window.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { useSettingsWords } from "@clauseo/components/lib/words-settings.ts";
import { PartsRoot } from "@clauseo/components/ui/root.tsx";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { DisplayStore } from "../room/display-store.ts";
import { useQuitKey } from "../room/quit-key.ts";
import { useToolsHeard } from "./sections/tools-model.ts";
import { browserStateOf } from "../store/browser-state.ts";
import { connectorsStoreOf, useConnectors, useConnectorsHeard } from "../store/connectors.ts";
import { LimitsContext, limitsStoreOf } from "../store/limits.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import { tauriWindowControls, type WindowControls } from "../transport/window-controls.ts";
import { setWindowTitle } from "../transport/window-title.ts";
import { useWindowFrame } from "../window/use-window-frame.ts";
import { sendConnector } from "./connector-commands.ts";
import { useNotSetUp } from "./plan-setup.ts";
import { contextOf, shownSections, type SectionEntry, type SettingsPlace } from "./sections.tsx";
import { useHashSection } from "./use-hash-section.ts";
import { useSettings } from "./use-settings.ts";

export function SettingsApp({
  store,
  transport,
  windowControls,
  section,
}: {
  store: DisplayStore;
  transport: HostTransport;
  /** Optional, for tests: the window's controls in place of Tauri's, which the page makes itself inside the desktop
   * app. */
  windowControls?: WindowControls | null | undefined;
  /** Optional, for the review page: the section (or a section's panel, "connectors") to open at, in place of the
   * address's hash. */
  section?: SettingsPlace | undefined;
}) {
  const w = useSettingsWords();
  const display = useDisplay();
  const settings = useSettings(store);
  // the window's own limits store, over its channel's limits_view_changed: Plan and usage reads it
  const [limits] = useState(() => limitsStoreOf(transport));
  const limitsView = useSyncExternalStore(limits.subscribe, limits.view, limits.view);
  // the release date the host reports, which the store hears as it arrives
  const subscribeRelease = useCallback(
    (listener: () => void) => store.subscribe(listener),
    [store],
  );
  const readRelease = useCallback(() => store.releaseDate(), [store]);
  const releaseDate = useSyncExternalStore(subscribeRelease, readRelease, readRelease);
  // the host's settings known, so the sections that show only with them (Web and views) are in the list
  const readHostHeard = useCallback(() => store.hostHeard(), [store]);
  const hostHeard = useSyncExternalStore(subscribeRelease, readHostHeard, readHostHeard);
  // the connectors' state, over the window's app feed; check once per open (the window is made on open and destroyed
  // on close), before any state, whichever section opens; the ref holds through StrictMode's second run
  const [connectors] = useState(() => connectorsStoreOf(transport));
  const connectorsState = useConnectors(connectors);
  const connectorsHeard = useConnectorsHeard(connectors);
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    sendConnector(transport, { check: {} }).catch(() => {});
  }, [transport]);
  // Privacy's Browser row: the browser's state, heard from the feed's first frames on
  useState(() => browserStateOf(transport));
  // Settings › Tools: the window follows the MCP view (tools-model.ts), which starts from the empty list
  useToolsHeard(transport);
  // each plan's sign-in off the setup wire: a plan that isn't set up shows no billing in Plan and usage (D-060)
  const notSetUp = useNotSetUp(transport);
  const ctx = contextOf(
    store,
    transport,
    settings,
    display,
    limitsView,
    releaseDate,
    connectorsState,
    notSetUp,
  );
  const shown = shownSections(ctx);
  // a section that stops showing gives way to the first; a hash's section that isn't shown yet waits for the first
  // connectors state and the host's settings, whichever comes last (#web shows only with the settings' tools)
  const follow = useHashSection(
    shown.map((s) => s.id),
    connectorsHeard && hostHeard,
    section,
  );
  const open = shown.find((s) => s.id === follow.open);
  // the open section's context, with the panel the address asked it for
  const opened = { ...ctx, panel: follow.panel };
  // the window's own controls, inside the desktop app only
  const [controls] = useState(() =>
    windowControls !== undefined
      ? windowControls
      : transport.kind === "tauri"
        ? tauriWindowControls()
        : null,
  );
  // the caption buttons' commands, off the Mac: its own lights need none
  const wired = useMemo(
    () => (display.platform === "mac" ? null : controls),
    [display.platform, controls],
  );
  const caption = useWindowFrame(wired);
  // Ctrl+Q quits on Windows, as in the room (quit-key.ts)
  useQuitKey(transport, display.platform);
  // the window names itself in its language: the page's title for assistive technology, and the native title Windows
  // shows in the taskbar and Alt-Tab
  const title = w.ui("Settings");
  useEffect(() => {
    document.title = title;
    setWindowTitle(title);
  }, [title]);
  const words = (key: NonNullable<SectionEntry["lead"]>) =>
    typeof key === "function" ? key(w.lang) : w.s(key);
  return (
    <PartsRoot>
      <LimitsContext value={limits}>
        <SettingsWindow
          platform={display.platform}
          title={title}
          sections={shown.map((s) => {
            const note = s.note?.(ctx, w.lang);
            const Glyph = s.icon;
            return {
              id: s.id,
              name: words(s.name),
              icon: <Glyph size={16} />,
              ...(note === undefined ? {} : { note }),
            };
          })}
          current={open?.id ?? ""}
          onSection={follow.choose}
          focusHead={follow.focusHead}
          lead={open?.lead === undefined ? undefined : words(open.lead)}
          caption={caption}
          nativeLights={controls !== null}
        >
          {open !== undefined && <open.Body ctx={opened} />}
        </SettingsWindow>
      </LimitsContext>
    </PartsRoot>
  );
}
