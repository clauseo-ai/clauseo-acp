// The agent's browser in the room (decision record 0065): the Browser tab of the right-hand pane (room-pane.tsx), or the
// whole window. The whole window opens from the request's card in the conversation (browser-ask.tsx), from Take over,
// or on its own only when the page asks a question no one but a person can answer. Who holds the browser is said on the
// page's edge (yellow while it's the lawyer's), and the address bar puts the site first, so a sign-in page can be
// checked before typing into it.
//
// Over the whole window: a row beside the window's own controls (back to the conversation, the address, Back, Forward
// and Reload), then the request (what Clauseo asked, that it can't see what is typed, Not now and Done, carry on), then
// the page, as large as the window allows. While the lawyer holds it there, the browser lays the page out at that size
// (the `size` ask), so it fills the window rather than shrinking a 1280 px page; the hand back gives the agent its own
// size again. In the tab: the address, the page at the pane's width, and one line under it with the one thing to do.
//
// Not now leaves the browser the lawyer's, and Clauseo waits: the card in the conversation stays until Done, carry on.
// The page's tabs are listed when there is more than one; choosing one shows it here and opens nothing in the browser.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bw } from "@clauseo/components/lib/words-browser.ts";
import { IconExpand, IconPadlock } from "@clauseo/components/icons/icons.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tooltip } from "@clauseo/components/ui/tooltip.tsx";
import type { BrowserFeed, BrowserPanel } from "../../transport/browser-feed.ts";
import { AddressBar, PageNav } from "./address.tsx";
import { PageInput } from "./page-input.tsx";
import type { RoomBrowser } from "./use-browser.ts";
import "./browser.css";

/** How long the window's size settles before the browser is asked to lay the page out at it. */
const SIZE_SETTLE_MS = 150;

/** The room's Browser tab: the open conversation's panel, while it runs. Over the whole window it stands in the
 * page's body, out of the pane, so a hidden pane (the papers' toggle, or the panel over the work from 640 to 999 px
 * starting closed) never hides it, and no key inside it reaches the pane's own. Leaving it gives the focus to the
 * card's Open the browser, or with no card to the composer, never to the page's body. */
export function RoomBrowserTab({ browser }: { browser: RoomBrowser }) {
  if (browser.panel === null) return null;
  // after Not now the card stands, and its Open the browser takes the focus; after the hand back the card goes, so the
  // composer takes it
  const collapse = (handedBack = false) => {
    browser.setFull(false);
    requestAnimationFrame(() =>
      (
        (handedBack ? null : document.querySelector<HTMLElement>('[data-testid="browser-open"]')) ??
        document.querySelector<HTMLElement>(".room-composer textarea")
      )?.focus({ preventScroll: true }),
    );
  };
  const pane = (
    <BrowserPane
      feed={browser.feed}
      panel={browser.panel}
      expanded={browser.full}
      onExpand={browser.open}
      onCollapse={collapse}
    />
  );
  return browser.full ? createPortal(pane, document.body) : pane;
}

export function BrowserPane({
  feed,
  panel,
  expanded,
  onExpand,
  onCollapse,
}: {
  feed: BrowserFeed;
  panel: BrowserPanel;
  /** Whether it fills the window. */
  expanded: boolean;
  onExpand: () => void;
  /** Leaves the window: `handedBack` after Done, carry on. */
  onCollapse: (handedBack?: boolean) => void;
}) {
  const { lang } = useDisplay();
  const thread = panel.thread;
  const lawyer = panel.holder === "lawyer";
  const tab = panel.tabs.find((t) => t.id === panel.watched) ?? panel.tabs[0];
  const done = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // opened over the window, the focus goes to the request's heading, so a screen reader reads it first and the
  // next Tab reaches Not now and Done, carry on; nothing is pressed by a stray Enter
  useEffect(() => {
    if (expanded) heading.current?.focus({ preventScroll: true });
  }, [expanded, lawyer]);

  // the page laid out at the window's size while the lawyer holds the browser over it, once the size settles: at each
  // new size, and when the hold starts with the window already open (Take over, or Clauseo asking), at the size known
  const timer = useRef(0);
  const asked = useRef("");
  const stage = useRef<{ w: number; h: number } | null>(null);
  const holds = lawyer && expanded;
  const settle = () => {
    window.clearTimeout(timer.current);
    const size = stage.current;
    if (!holds || size === null) return;
    timer.current = window.setTimeout(() => {
      const key = `${size.w}x${size.h}`;
      if (key === asked.current) return;
      asked.current = key;
      void feed.send(thread, { size });
    }, SIZE_SETTLE_MS);
  };
  const settling = useRef(settle);
  useEffect(() => {
    settling.current = settle;
  });
  useEffect(() => {
    // a hold that ends forgets what it asked: the hand back cleared the size in the browser
    if (!lawyer) asked.current = "";
    settling.current();
  }, [lawyer, holds]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onStage = (size: { w: number; h: number }) => {
    stage.current = size;
    settle();
  };

  const take = () => {
    void feed.send(thread, { take: {} });
    onExpand();
  };
  // handing back gives the room back too
  const give = () => {
    window.clearTimeout(timer.current);
    asked.current = "";
    void feed.send(thread, { give: {} });
    onCollapse(true);
  };
  const finish = (
    <Button ref={done} kind="primary" size="small" data-testid="browser-give" onClick={give}>
      {bw(lang, "Done, carry on")}
    </Button>
  );
  const tabs = panel.tabs.length > 1 && (
    <nav aria-label={bw(lang, "Pages in this browser")} className="bp-tabs">
      {panel.tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className="bp-tab"
          aria-current={t.id === panel.watched ? "page" : undefined}
          onClick={() => void feed.send(thread, { tab: t.id })}
        >
          <bdi>{t.title || bw(lang, "Untitled page")}</bdi>
        </button>
      ))}
    </nav>
  );

  if (expanded)
    return (
      <section
        className="bp"
        data-expanded=""
        data-holder={panel.holder}
        data-testid="browser-pane"
        aria-label={bw(lang, "Browser")}
      >
        <header className="bp-top">
          <Button
            kind="quiet"
            size="small"
            className="bp-back"
            data-testid="browser-collapse"
            onClick={() => onCollapse()}
          >
            <span aria-hidden="true">‹</span> {bw(lang, "Conversation")}
          </Button>
          <AddressBar url={tab?.url ?? ""} />
          {lawyer && <PageNav feed={feed} thread={thread} />}
        </header>
        {tabs}
        {lawyer ? (
          <div className="bp-ask" data-testid="browser-line">
            <div className="bp-ask-words">
              <p className="bp-ask-lead">
                {bw(lang, panel.asked === null ? "You have the browser" : "Clauseo needs you")}
              </p>
              <h2 ref={heading} tabIndex={-1} className="bp-ask-title">
                <bdi>{panel.asked ?? bw(lang, "Clauseo waits until you're done.")}</bdi>
              </h2>
              <p className="bp-ask-note">
                <IconPadlock size={14} />
                {bw(lang, "Type straight into the page. Clauseo can't see what you type here.")}
              </p>
            </div>
            <div className="bp-ask-acts">
              <Tooltip content={bw(lang, "Clauseo will wait.")} side="bottom">
                <Button
                  kind="quiet"
                  size="small"
                  data-testid="browser-not-now"
                  onClick={() => onCollapse()}
                >
                  {bw(lang, "Not now")}
                </Button>
              </Tooltip>
              {finish}
            </div>
          </div>
        ) : (
          <div className="bp-line" data-testid="browser-line">
            <h2 ref={heading} tabIndex={-1} className="bp-say">
              {bw(lang, "Clauseo is browsing")}
            </h2>
            <Button kind="quiet" size="small" data-testid="browser-take" onClick={take}>
              {bw(lang, "Take over")}
            </Button>
          </div>
        )}
        <PageInput feed={feed} panel={panel} fit="contain" leaveTo={done} onStage={onStage} />
      </section>
    );

  return (
    <section
      className="bp"
      data-holder={panel.holder}
      data-testid="browser-pane"
      aria-label={bw(lang, "Browser")}
    >
      <div className="bp-bar">
        <AddressBar url={tab?.url ?? ""} />
        <Tooltip content={bw(lang, "Expand")} side="bottom">
          <Button
            kind="quiet"
            size="small"
            shape="icon"
            aria-label={bw(lang, "Expand")}
            data-testid="browser-expand"
            onClick={onExpand}
          >
            <IconExpand size={16} />
          </Button>
        </Tooltip>
      </div>
      {tabs}
      <PageInput feed={feed} panel={panel} fit="width" leaveTo={done} />
      <div className="bp-line" data-testid="browser-line">
        <p className="bp-say">
          {lawyer ? (
            <bdi>{panel.asked ?? bw(lang, "You have the browser")}</bdi>
          ) : (
            bw(lang, "Clauseo is browsing")
          )}
        </p>
        {lawyer ? (
          finish
        ) : (
          <Button kind="quiet" size="small" data-testid="browser-take" onClick={take}>
            {bw(lang, "Take over")}
          </Button>
        )}
      </div>
    </section>
  );
}
