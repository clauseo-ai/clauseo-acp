// The room's two places as one (home-row.tsx says what Home is): Skills and connectors and Home share the centre.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { createElement, Fragment, useState, type ComponentProps } from "react";
import { useLibraryPlace, type LibraryPlace } from "../../library/room-place.tsx";
import { HomeLazy, HomeRow } from "./home-row.tsx";

/** Home's screen, as the room hands it what it needs; `onLeave` closes Home once one of its rows opened something. */
export type HomeProps = Omit<ComponentProps<typeof HomeLazy>, "onLeave">;

/** Skills and connectors and Home, the room's two places, as one: whichever stands in the centre, its title, both rows
 * for the rail's foot (Home first), and a close that closes either. `show` opens Skills and connectors, as before. */
export function useRoomPlaces(
  library: Parameters<typeof useLibraryPlace>[0],
  home: HomeProps,
): LibraryPlace {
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
  const row = createElement(HomeRow, {
    current: homeShown,
    onOpen: () => {
      shelf.close();
      setHomeShown(true);
      library.onShow();
    },
  });
  return {
    shown: homeShown || shelf.shown,
    title: homeShown ? mt(lang, "Home") : shelf.title,
    show: shelf.show,
    close,
    row: createElement(Fragment, null, row, shelf.row),
    centre: homeShown ? createElement(HomeLazy, { ...home, onLeave: close }) : shelf.centre,
  };
}
