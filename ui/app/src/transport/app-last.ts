// The app events a listener that joins late still hears (tauri-transport.ts's onAppEvent). The host sends each of these
// whole, replacing what a window holds, in the catch-up that follows the window's one `subscribe_app` and again only
// when it changes, and no query reads it. A listener that joins after the catch-up (first start's suggested tools,
// loaded in their own chunk; a settings window's stores, made as React first renders) would otherwise keep its empty
// start until the next change. As the limits and full screen feeds do, the last one is handed to it at once.
import type { HostEvent } from "./bindings.ts";

/** The whole app events kept for a late listener: Settings › Tools' view and the connector state. */
export const LAST_KEPT = ["mcp_tools_changed", "connectors_changed"] as const;

/** The last of each kept event the channel brought. */
export class AppLast {
  readonly #last = new Map<(typeof LAST_KEPT)[number], HostEvent>();

  /** Keeps an app event when it is one of LAST_KEPT. */
  take(event: HostEvent): void {
    for (const key of LAST_KEPT)
      if (Object.hasOwn(event, key) && (event as Record<string, unknown>)[key] !== undefined)
        this.#last.set(key, event);
  }

  /** Hands a listener that has just joined the last of each kept event. */
  replay(listener: (event: HostEvent) => void, warn: (message: string) => void): void {
    for (const event of this.#last.values()) {
      try {
        listener(event);
      } catch (error) {
        warn(`an app event listener threw: ${String(error)}`);
      }
    }
  }
}
