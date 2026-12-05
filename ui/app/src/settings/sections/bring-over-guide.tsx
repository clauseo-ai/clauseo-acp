// Bring over from other apps: the steps to a data export, ChatGPT's and Claude's, each as its help page gave them on
// 2026-12-05 (decision record 0066). The steps are a real sequence, so they stand numbered on a thin line that joins
// them; the step that opens the app's settings carries its button, which opens the page by name (open_known_page:
// this window has no open_external). Then the step back here, the tip for a zip the computer opened into a folder,
// and a line for the lawyer who is still waiting for the email.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bo, type BringOverKey } from "@clauseo/components/lib/words-bring-over.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { KnownPage } from "../../transport/protocol.ts";
import { openKnownPage } from "../../room/known-page.ts";

/** An app whose chats come in its data export. */
export type ExportApp = "chatgpt" | "claude";

type Guide = {
  page: KnownPage;
  open: BringOverKey;
  openLine: BringOverKey;
  steps: readonly BringOverKey[];
  plan: BringOverKey;
};

const GUIDES: Record<ExportApp, Guide> = {
  chatgpt: {
    page: "chatgpt_data_controls",
    openLine: "Open ChatGPT's settings in your browser.",
    open: "Open ChatGPT's settings",
    steps: [
      "Go to Data controls. Under Export data, press Export, then Confirm export.",
      "ChatGPT emails you when the file is ready. That can take from a few minutes to a few days.",
      "In the email, press Download data export. The link works for 24 hours.",
    ],
    plan: "On a Business or Enterprise workspace, your admin exports the data instead.",
  },
  claude: {
    page: "claude_privacy",
    openLine: "Open Claude's settings in your browser.",
    open: "Open Claude's settings",
    steps: [
      "Go to Privacy and press Export data.",
      "Claude emails you a download link. It works for 24 hours, and may work only once.",
      "Download the zip. If Claude sent more than one, bring each over in turn.",
    ],
    plan: "On a Team or Enterprise plan, an owner may need to allow members to export first.",
  },
};

export function ExportGuide({
  app,
  transport,
  onChoose,
}: {
  app: ExportApp;
  transport: HostTransport;
  onChoose: (() => void) | null;
}) {
  const { lang } = useDisplay();
  const guide = GUIDES[app];
  return (
    <div className="bo-guide" data-testid={`bo-guide-${app}`}>
      <ol className="bo-steps">
        <li className="bo-step">
          <span>{say(bo(lang, guide.openLine))}</span>
          <Button
            kind="tone"
            size="small"
            data-testid={`bo-open-${app}`}
            onClick={() => openKnownPage(transport, guide.page)}
          >
            {bo(lang, guide.open)}
          </Button>
        </li>
        {guide.steps.map((step) => (
          <li key={step} className="bo-step">
            <span>{say(bo(lang, step))}</span>
          </li>
        ))}
        <li className="bo-step">
          <span>{say(bo(lang, "Come back here and press Choose the zip."))}</span>
          {onChoose !== null && (
            <Button kind="tone" size="small" onClick={onChoose}>
              {bo(lang, "Choose the zip")}
            </Button>
          )}
        </li>
      </ol>
      <p className="bo-aside">
        {say(
          bo(
            lang,
            "If the zip opened into a folder, choose the file named conversations inside it.",
          ),
        )}
      </p>
      <p className="bo-aside">{say(bo(lang, guide.plan))}</p>
      <p className="bo-aside">
        {say(
          bo(
            lang,
            "Waiting for the email? Close Settings for now, and come back here when it arrives.",
          ),
        )}
      </p>
    </div>
  );
}
