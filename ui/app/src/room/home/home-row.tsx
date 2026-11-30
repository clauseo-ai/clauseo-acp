// Home (run 2): one start screen to come back to once a matter is open. Its row stands on the rail's foot above Skills
// and connectors, drawn as that row is; pressed, the screen stands in the room's centre as that place does (the wall
// hidden, the title bar saying Home), loaded in its own chunk the first time (home.tsx), so a room that never opens it
// carries none of it. The two places share the centre: opening one closes the other, and everything that closes Skills
// and connectors (a matter or a conversation opened, a new matter made) closes Home too. The room sees them as one
// place (useRoomPlaces, home-place.ts), so its own wiring stays as it was. This file: the row and the lazy screen.
import { Icon, type IconProps } from "@clauseo/components/icons/icon.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { late } from "@clauseo/components/lib/late.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { lazy, Suspense, type ComponentProps } from "react";

const Lazy = lazy(() => late(import("./home.tsx")).then((m) => ({ default: m.Home })));

/** Home, on the rail: a house. */
function IconHome(props: IconProps) {
  return (
    <Icon {...props}>
      <path
        d="M3.5 9.25 10 3.75l6.5 5.5v7.25h-4.25v-4.5h-4.5v4.5H3.5z"
        vectorEffect="non-scaling-stroke"
      />
    </Icon>
  );
}

/** Home's row on the rail's foot, as Skills and connectors' is drawn. */
export function HomeRow({ current, onOpen }: { current: boolean; onOpen: () => void }) {
  const { lang } = useDisplay();
  return (
    <div className="room-scratch">
      <button
        type="button"
        className="room-matter-row"
        aria-current={current ? "page" : undefined}
        data-testid="home-entry"
        onClick={onOpen}
      >
        <IconHome size={16} className="room-scratch-icon" />
        <span className="room-scratch-text">
          <span className="room-matter-name">{mt(lang, "Home")}</span>
        </span>
      </button>
    </div>
  );
}

/** Home's screen, loaded the first time it opens. */
export function HomeLazy(props: ComponentProps<typeof Lazy>) {
  return (
    <Suspense fallback={null}>
      <Lazy {...props} />
    </Suspense>
  );
}
