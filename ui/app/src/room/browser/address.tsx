// The browser panel's address bar (decision record 0065): the watched page's address as the lawyer checks it before
// signing in. A padlock for a secure page, the site in full weight and the rest of the address dimmed, so the site
// is the first thing read. Back, Forward and Reload as icons beside it while the lawyer holds the browser.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bw } from "@clauseo/components/lib/words-browser.ts";
import {
  IconPadlock,
  IconPageBack,
  IconPageForward,
  IconReload,
} from "@clauseo/components/icons/icons.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tooltip } from "@clauseo/components/ui/tooltip.tsx";
import type { BrowserFeed } from "../../transport/browser-feed.ts";
import { splitAddress } from "./split-address.ts";

export function AddressBar({ url }: { url: string }) {
  const { lang } = useDisplay();
  const { secure, site, rest } = splitAddress(url);
  return (
    <output className="bp-url" aria-label={bw(lang, "Page address")} data-testid="browser-address">
      {secure && (
        <span className="bp-lock" title={bw(lang, "Secure connection")}>
          <IconPadlock size={14} label={bw(lang, "Secure connection")} />
        </span>
      )}
      <bdi className="bp-url-text">
        <span className="bp-site">{site}</span>
        <span className="bp-path">{rest}</span>
      </bdi>
    </output>
  );
}

/** Back, Forward and Reload on the watched page, each an icon named to assistive technology and under the pointer. */
export function PageNav({ feed, thread }: { feed: BrowserFeed; thread: string }) {
  const { lang } = useDisplay();
  const items = [
    { nav: "back", word: bw(lang, "Back"), Icon: IconPageBack },
    { nav: "forward", word: bw(lang, "Forward"), Icon: IconPageForward },
    { nav: "reload", word: bw(lang, "Reload"), Icon: IconReload },
  ] as const;
  return (
    <span className="bp-nav">
      {items.map(({ nav, word, Icon }) => (
        <Tooltip key={nav} content={word} side="bottom">
          <Button
            kind="quiet"
            size="small"
            shape="icon"
            aria-label={word}
            data-testid={`browser-${nav}`}
            onClick={() => void feed.send(thread, { nav })}
          >
            <Icon size={16} />
          </Button>
        </Tooltip>
      ))}
    </span>
  );
}
