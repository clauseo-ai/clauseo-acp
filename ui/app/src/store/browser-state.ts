// The browser's state in a window, from the app feed (run 2): the download of Clauseo's own browser on a Mac
// (`browser_install`, decision 0029's Mac amendment), the firm's policy re-read (`browser_policy`), and why the browser
// isn't ready for the next conversation as the host last found it (`browser_availability`). The host sends each as it
// changes and again in every catch-up, so a window that opens late hears where things stand at once. One store per
// transport, made before the feed's first frames arrive (settings-app.tsx); Settings › Web and views' Browser row reads it,
// the one place the app says any of this. `recheck` is the row's Try again: `recheck_browser_policy`, which the host
// answers at once and reports through `browser_policy`; a refused send puts the row back.
import { useSyncExternalStore } from "react";
import { nextHostOf, type AppEvent } from "../room/host-next.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import type {
  BrowserInstallState,
  BrowserPolicyState,
  ToolsUnavailableReason,
} from "../transport/protocol.ts";

/** What the window heard: each part null until the host said it. `pressed`: this window asked for a re-read. */
export type BrowserState = {
  install: BrowserInstallState | null;
  policy: BrowserPolicyState | null;
  reason: ToolsUnavailableReason | null;
  pressed: boolean;
};

export type BrowserStateStore = {
  subscribe: (listener: () => void) => () => void;
  state: () => BrowserState;
  /** Try again: one re-read of the firm's policy; nothing while one runs. */
  recheck: () => void;
};

const NOTHING: BrowserState = { install: null, policy: null, reason: null, pressed: false };

function createBrowserStateStore(transport: HostTransport): BrowserStateStore {
  let state = NOTHING;
  const listeners = new Set<() => void>();
  const set = (next: BrowserState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const hear = (event: AppEvent) => {
    if ("browser_install" in event) set({ ...state, install: event.browser_install.state });
    else if ("browser_policy" in event) set({ ...state, policy: event.browser_policy.state });
    else if ("browser_availability" in event)
      set({ ...state, reason: event.browser_availability.reason ?? null });
  };
  nextHostOf(transport).app?.subscribeApp(hear);
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    state: () => state,
    recheck: () => {
      if (state.policy === "checking") return;
      const before = state;
      const pressed: BrowserState = { ...state, policy: "checking", pressed: true };
      set(pressed);
      transport
        .dispatch({ command_id: crypto.randomUUID(), command: { recheck_browser_policy: {} } })
        .catch(() => {
          if (state === pressed) set(before);
        });
    },
  };
}

const stores = new WeakMap<HostTransport, BrowserStateStore>();

/** The transport's one store, made (and listening) on first ask. */
export function browserStateOf(transport: HostTransport): BrowserStateStore {
  let store = stores.get(transport);
  if (store === undefined) {
    store = createBrowserStateStore(transport);
    stores.set(transport, store);
  }
  return store;
}

/** The browser's state in this window. */
export function useBrowserState(transport: HostTransport): BrowserState {
  const store = browserStateOf(transport);
  return useSyncExternalStore(store.subscribe, store.state, store.state);
}
