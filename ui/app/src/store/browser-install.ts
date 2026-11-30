// The download of Clauseo's own browser (Chrome for Testing, decision 0029's Mac amendment) in a window: the latest
// `browser_install` of the app feed, which the host sends at each step and again in every catch-up, so a window that
// opens mid-download hears where it stands at once. One store per transport; Settings › Privacy's Browser row reads
// it, the one place that says the download (run 2). Null until the feed says any: no download since the host started.
import { useSyncExternalStore } from "react";
import { nextHostOf, type AppEvent } from "../room/host-next.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import type { BrowserInstallState } from "../transport/protocol.ts";

export type BrowserInstallStore = {
  subscribe: (listener: () => void) => () => void;
  state: () => BrowserInstallState | null;
};

function createBrowserInstallStore(transport: HostTransport): BrowserInstallStore {
  let state: BrowserInstallState | null = null;
  const listeners = new Set<() => void>();
  const hear = (event: AppEvent) => {
    if (!("browser_install" in event)) return;
    state = event.browser_install.state;
    for (const listener of listeners) listener();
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
  };
}

const stores = new WeakMap<HostTransport, BrowserInstallStore>();

/** The transport's one store, made (and listening) on first ask. */
export function browserInstallStoreOf(transport: HostTransport): BrowserInstallStore {
  let store = stores.get(transport);
  if (store === undefined) {
    store = createBrowserInstallStore(transport);
    stores.set(transport, store);
  }
  return store;
}

/** The download's latest step in this window, or null before any. */
export function useBrowserInstall(transport: HostTransport): BrowserInstallState | null {
  const store = browserInstallStoreOf(transport);
  return useSyncExternalStore(store.subscribe, store.state, store.state);
}
