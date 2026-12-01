// Home (run 3): a new conversation's page, as T3 Chat's home is. Its button stands beside New matter on the rail's
// head; pressed, the work becomes a new conversation (home-draft.ts) with Home's head over
// its composer and the recent conversations under it (home.tsx), the wall hidden and the title bar saying Home. Its
// parts load in their own chunk the first time (pointed at or focused, the row starts it), so a room that never opens
// it carries none of them. Opening Skills and connectors closes Home, and everything that closes Skills and connectors
// (a matter or a conversation opened, a new matter made) closes Home too; so does its draft's first Ask. The room sees
// both as one place (useRoomPlaces, home-place.ts). This file: the row and the lazy parts.
import { Icon, type IconProps } from "@clauseo/components/icons/icon.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { late } from "@clauseo/components/lib/late.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { lazy, Suspense, type ComponentProps } from "react";

/** Home's chunk, started once. */
const load = () => late(import("./home.tsx"));
const Head = lazy(() => load().then((m) => ({ default: m.HomeHead })));
const Recent = lazy(() => load().then((m) => ({ default: m.HomeRecent })));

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

/** Home on the rail: a house beside New matter, named to assistive technology and under the pointer; set in while
 * Home stands. */
export function HomeRow({ current, onOpen }: { current: boolean; onOpen: () => void }) {
  const { lang } = useDisplay();
  const name = rt(lang, "Home");
  return (
    <Button
      kind="tone"
      shape="icon"
      // muted as New matter beside it; set into the ground while Home stands, as the place the lawyer is in (on the
      // button's own utilities, which a components-layer rule would lose to)
      className="room-home text-muted is-hover:text-primary aria-[current=page]:bg-inset aria-[current=page]:text-primary aria-[current=page]:shadow-set-in"
      aria-label={name}
      title={name}
      aria-current={current ? "page" : undefined}
      data-testid="home-entry"
      onPointerEnter={() => void load()}
      onFocus={() => void load()}
      onClick={onOpen}
    >
      <IconHome size={16} />
    </Button>
  );
}

/** Home's head, over the composer, loaded the first time Home opens. */
export function HomeHeadLazy(props: ComponentProps<typeof Head>) {
  return (
    <Suspense fallback={null}>
      <Head {...props} />
    </Suspense>
  );
}

/** Home's recent conversations, under the composer, from the same chunk. */
export function HomeRecentLazy(props: ComponentProps<typeof Recent>) {
  return (
    <Suspense fallback={null}>
      <Recent {...props} />
    </Suspense>
  );
}
