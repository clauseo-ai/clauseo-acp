// The browser's request in the conversation (decision record 0065): while the open conversation's browser waits on
// the lawyer (Clauseo asked, they took it over, or the page asks), a card above the composer says what Clauseo asked,
// with a live picture of the page, the site, that Clauseo can't see what is typed there, and Open the browser, which
// opens it over the window. It stands until the browser is handed back, so the lawyer who chose Not now finds the way
// back where they left it. Over the window the card isn't needed, and isn't shown.
import { use } from "react";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bw } from "@clauseo/components/lib/words-browser.ts";
import { IconPadlock } from "@clauseo/components/icons/icons.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { PagePicture } from "./page-picture.tsx";
import { splitAddress } from "./split-address.ts";
import { RoomBrowserContext, waitsOnLawyer } from "./use-browser.ts";

export function BrowserAskCard() {
  const { lang } = useDisplay();
  const browser = use(RoomBrowserContext);
  const panel = browser?.panel ?? null;
  if (browser === null || panel === null || browser.full || !waitsOnLawyer(panel)) return null;
  const tab = panel.tabs.find((t) => t.id === panel.watched) ?? panel.tabs[0];
  const { secure, site } = splitAddress(tab?.url ?? "");
  const asked = panel.asked;
  return (
    <div className="room-column bp-card-row">
      <section
        className="bp-card"
        aria-label={bw(lang, "Clauseo needs you in the browser")}
        data-testid="browser-card"
      >
        <PagePicture feed={browser.feed} thread={panel.thread} fit="width" className="bp-thumb" />
        <div className="bp-card-words">
          <p className="bp-ask-lead">
            {bw(lang, asked === null ? "You have the browser" : "Clauseo needs you in the browser")}
          </p>
          <h3 className="bp-card-title">
            <bdi>{asked ?? bw(lang, "Clauseo waits until you're done.")}</bdi>
          </h3>
          <p className="bp-ask-note">
            {secure && <IconPadlock size={14} />}
            {site !== "" && (
              <>
                <bdi className="bp-site">{site}</bdi>
                <span aria-hidden="true">·</span>
              </>
            )}
            {bw(lang, "Clauseo can't see what you type there.")}
          </p>
        </div>
        <Button
          kind="primary"
          size="small"
          className="bp-card-open"
          data-testid="browser-open"
          onClick={browser.open}
        >
          {bw(lang, "Open the browser")}
        </Button>
      </section>
    </div>
  );
}
