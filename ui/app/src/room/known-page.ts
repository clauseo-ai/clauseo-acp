// The app's fixed pages, each plan's training switch and prices, opened by name with `open_known_page` from either
// window: the settings window has no open_external (decision record 0028), and the page's URL has its one home in
// desktop (crates/desktop/src/open/known_page.rs), never here. A suggested tool's key page goes by the tool's id
// ({tool_key_page: {tool}}), its URL read from the host's built-in list.
import type { Plan } from "@clauseo/components/clauseo/first-launch/gate.tsx";
import type { HostTransport } from "../transport/host-transport.ts";
import type { KnownPage } from "../transport/protocol.ts";

/** Where each plan's provider keeps its model training switch. */
export const TRAINING_PAGE: Record<Plan, KnownPage> = {
  chatgpt: "chatgpt_data_controls",
  claude: "claude_privacy",
};

/** Each plan's prices, for an account with no plan. */
export const PRICES_PAGE: Record<Plan, KnownPage> = {
  chatgpt: "chatgpt_pricing",
  claude: "claude_pricing",
};

/** Asks the app to open `page` in the browser; its failure only logged. */
export function openKnownPage(transport: Pick<HostTransport, "dispatch">, page: KnownPage): void {
  void transport
    .dispatch({ command_id: crypto.randomUUID(), command: { open_known_page: { page } } })
    .catch((error: unknown) => console.warn(`open_known_page failed: ${JSON.stringify(error)}`));
}
