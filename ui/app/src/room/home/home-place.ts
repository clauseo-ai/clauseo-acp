// The room's two places as one (home-row.tsx says what Home is): Skills and connectors and Home share the title bar and
// the hidden wall. Skills and connectors stands in the centre in the work's place; Home is the work itself, the open
// matter's new conversation, with its head above the composer and its recent conversations under it (home.tsx), so
// the composer the lawyer types in is the room's own and stays mounted as Home closes on the first Ask.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { createElement, useState, type ReactNode } from "react";
import { useLibraryPlace, type LibraryPlace } from "../../library/room-place.tsx";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { AllThreads } from "../all-threads.ts";
import type { Conversations, ConversationsView } from "../conversations.ts";
import type { Matters, MattersView } from "../matters.ts";
import { useHomeDraft } from "./home-draft.ts";
import { HomeHeadLazy, HomeRecentLazy, HomeRow } from "./home-row.tsx";

/** What Home reads from the room. `onStart` ends Versions before Home starts its draft; false keeps the draft. */
export type HomeProps = {
  transport: HostTransport;
  matters: Matters;
  conversations: Conversations;
  threads: AllThreads;
  view: MattersView;
  talks: ConversationsView;
  onStart: () => boolean;
};

/** Home while it stands: its head (above the composer) and its foot (under it), for the work's column. */
export type HomeParts = { head: ReactNode; recent: ReactNode };

/** Skills and connectors and Home, the room's two places, as one: whether either stands, its title, Skills and
 * connectors' row for the rail's foot and Home's button for beside New matter, and a close that closes either. Only Skills and connectors has a centre of its own; Home's
 * parts go round the work (`home`), null while Home is closed. `show` opens Skills and connectors, as before. While
 * first start holds the room (`first.held`, first-start-hold.ts), Home goes back to its step instead (`first.onHome`). */
export function useRoomPlaces(
  library: Parameters<typeof useLibraryPlace>[0],
  home: HomeProps,
  first: { held: boolean; onHome: () => void },
): LibraryPlace & { home: HomeParts | null; homeRow: ReactNode; showHome: () => void } {
  const { lang } = useDisplay();
  const [homeShown, setHomeShown] = useState(false);
  const shelf = useLibraryPlace({
    ...library,
    onShow: () => {
      setHomeShown(false);
      library.onShow();
    },
  });
  const close = () => {
    shelf.close();
    setHomeShown(false);
  };
  const picked = useHomeDraft({ ...home, shown: homeShown, onLeave: () => setHomeShown(false) });
  const showHome = () => {
    shelf.close();
    if (first.held) first.onHome();
    else setHomeShown(true);
    library.onShow();
  };
  const homeRow = createElement(HomeRow, { current: homeShown, onOpen: showHome });
  const props = { ...home, onPick: picked, onLeave: close };
  return {
    shown: homeShown || shelf.shown,
    title: homeShown ? rt(lang, "Home") : shelf.title,
    show: shelf.show,
    close,
    row: shelf.row,
    homeRow,
    showHome,
    centre: homeShown ? null : shelf.centre,
    home: homeShown
      ? {
          head: createElement(HomeHeadLazy, props),
          recent: createElement(HomeRecentLazy, props),
        }
      : null,
  };
}
