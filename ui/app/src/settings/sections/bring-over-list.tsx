// Bring over from other apps: the chats a source holds, as `preview_chats` listed them, newest first. Over the list, how
// many were found, the search and Select all (every chat the search shows that isn't there yet); each row a tick, the
// title, and its date and messages, or "Already brought over" (no tick: a second import skips it). The list scrolls
// inside its own plate, drawing at most ROWS_SHOWN rows, with a line saying how to reach the rest; Bring over stays at
// its foot. Then what was left out, and the lines once it is done or why nothing was listed.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bo } from "@clauseo/components/lib/words-bring-over.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Checkbox } from "@clauseo/components/ui/checkbox.tsx";
import { textControl } from "@clauseo/components/ui/recipes-controls.ts";
import { useId } from "react";
import type { ChatRow } from "../../transport/bindings.ts";
import { appOf, ROWS_SHOWN, type ChatsFlow } from "./bring-over-model.ts";
import { count } from "./bring-over-lines.ts";

const WHEN = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function Row({ row, flow, busy }: { row: ChatRow; flow: ChatsFlow; busy: boolean }) {
  const { lang } = useDisplay();
  const when = row.started === undefined ? bo(lang, "No date") : WHEN.format(new Date(row.started));
  return (
    <li className="bo-chat" data-testid="bo-chat" data-imported={row.imported ? "" : undefined}>
      {row.imported ? (
        <span className="bo-chat-tick-space" aria-hidden />
      ) : (
        <Checkbox
          checked={flow.pick.has(row.key)}
          disabled={busy}
          label={row.title}
          onCheckedChange={(on) => flow.tick(row.key, on)}
        />
      )}
      <span className="bo-chat-text">
        <bdi className="bo-chat-title">{row.title}</bdi>
        <span className="bo-chat-meta">
          {row.imported ? (
            <span className="bo-chat-there">{bo(lang, "Already brought over")}</span>
          ) : (
            <>
              {when} · {count(lang, row.messages, "1 message", "{n} messages")}
            </>
          )}
        </span>
      </span>
    </li>
  );
}

export function ChatList({
  flow,
  matterName,
  onBring,
}: {
  flow: ChatsFlow;
  /** The matter they go into, by name, for "All of these are in … already". */
  matterName: string;
  onBring: () => void;
}) {
  const { lang } = useDisplay();
  const id = useId();
  const { phase } = flow;
  if (phase.k !== "list" && phase.k !== "importing") return null;
  const busy = phase.k === "importing";
  const fresh = phase.chats.filter((c) => !c.imported);
  const shownFresh = flow.shown.filter((c) => !c.imported);
  const allTicked = shownFresh.length > 0 && shownFresh.every((c) => flow.pick.has(c.key));
  const drawn = flow.shown.slice(0, ROWS_SHOWN);
  const picked = flow.pick.size;
  return (
    <div className="bo-list" data-testid="bo-list" aria-busy={busy}>
      <div className="bo-list-head">
        <p className="bo-list-count" data-testid="bo-count">
          {count(lang, phase.chats.length, "1 chat found", "{n} chats found")}
        </p>
        <label className="sr-only" htmlFor={`${id}-q`}>
          {bo(lang, "Search the chats")}
        </label>
        <input
          id={`${id}-q`}
          type="search"
          className={`${textControl} bo-search`}
          placeholder={bo(lang, "Search the chats")}
          value={flow.words}
          disabled={busy}
          onChange={(e) => flow.setWords(e.target.value)}
          data-testid="bo-search"
        />
        {shownFresh.length > 0 && (
          <span className="bo-all">
            <Checkbox
              checked={allTicked}
              disabled={busy}
              label={bo(lang, "Select all")}
              onCheckedChange={(on) => flow.tickAll(on)}
            />
            <span aria-hidden onClick={() => !busy && flow.tickAll(!allTicked)}>
              {bo(lang, "Select all")}
            </span>
          </span>
        )}
      </div>
      {fresh.length === 0 && (
        <p className="bo-line" data-testid="bo-all-there">
          {say(bo(lang, "All of these are in {matter} already.", { matter: matterName }))}
        </p>
      )}
      <ul
        className="bo-chats"
        aria-label={count(lang, phase.chats.length, "1 chat found", "{n} chats found")}
      >
        {drawn.map((row) => (
          <Row key={row.key} row={row} flow={flow} busy={busy} />
        ))}
        {flow.shown.length === 0 && <li className="bo-line">{bo(lang, "No chats match.")}</li>}
      </ul>
      {flow.shown.length > drawn.length && (
        <p className="bo-aside" data-testid="bo-showing">
          {bo(lang, "Showing {shown} of {n}. Search to find the others.", {
            shown: drawn.length.toLocaleString(),
            n: flow.shown.length.toLocaleString(),
          })}
        </p>
      )}
      {phase.leftOut > 0 && (
        <p className="bo-aside" data-testid="bo-left-out">
          {bo(lang, "{n} left out: too large to read, or with nothing said in them.", {
            n: phase.leftOut,
          })}
        </p>
      )}
      {phase.more > 0 && (
        <p className="bo-aside" data-testid="bo-more">
          {bo(
            lang,
            appOf(phase.from) === null
              ? "{n} more than one list holds. Bring these over, then choose the zip again for the rest."
              : "There are more on this computer than one list holds. Bring these over, then look at them again for the rest.",
            { n: phase.more.toLocaleString() },
          )}
        </p>
      )}
      <div className="bo-acts">
        {fresh.length > 0 && (
          <Button
            kind="primary"
            data-testid="bo-bring"
            disabled={busy || picked === 0}
            onClick={onBring}
          >
            {busy
              ? bo(lang, "Bringing over…")
              : count(lang, picked, "Bring over 1 chat", "Bring over {n} chats")}
          </Button>
        )}
        <Button kind="quiet" disabled={busy} onClick={flow.reset}>
          {bo(lang, "Cancel")}
        </Button>
      </div>
    </div>
  );
}
