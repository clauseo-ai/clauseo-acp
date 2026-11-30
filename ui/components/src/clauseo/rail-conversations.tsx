// The conversations inside the current matter, on the rail under the matter's own row. One line
// each, so the rail sits back: the title, the plan only where it differs from the one a new conversation runs, and,
// while the lawyer looks at another, what it's doing as the same 14 px icon the matters carry (rail-mark.tsx): answering, a
// question for the lawyer on a court-yellow disc, an answer ready, stopped, or waiting for another conversation. Only a
// question for the lawyer says its words on the row; the rest say theirs under the pointer and to assistive
// technology. The current one stands raised on the surface tone; its actions sit behind a quiet chevron at its end.
// U16b: under the pointer or with focus a row shows Snooze and Mark as done at its end, also in its context menu; a
// snoozed one ends in the alarm clock; a line or the snooze picker can stand in a row's place; the done ones wait in
// the Done fold under the list. Rename, in the open one's actions, puts a field with its title in the row's place: Enter
// or leaving it keeps a changed name, Esc keeps the old one.
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { RailMark } from "./rail-mark.tsx";
import { CONVERSATION_MARK, DONE, SNOOZED } from "./rail-marks.ts";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu.tsx";
import { Button } from "../ui/button.tsx";
import { IconMore, IconNewMatter } from "../icons/icons.tsx";
import { tw } from "../lib/words-triage.ts";
import { Fold } from "./rail-fold.tsx";
import type { Triage } from "./rail-triage.tsx";
import { useDisplay } from "../lib/display.ts";
import { langOfText } from "../lib/script.ts";
import { useMatterWords } from "../lib/words-matters.ts";
import { conversationStatus, type ConversationState } from "./rail-words.ts";
import { Say } from "./say.tsx";

export type { ConversationState };

export type ConversationRowProps = {
  id: string;
  /** Its title, in the language. */
  title: string;
  /** Optional: a conversation not started yet, whose title is a placeholder: muted, even while it is open. */
  draft?: boolean | undefined;
  /** The plan it asks with, fixed after its first message: "Claude" or "ChatGPT". */
  agent: string;
  state?: ConversationState;
  /** The clock time a state names, in English. */
  at?: string;
  /** waiting: the title of the conversation it waits behind. */
  behind?: string;
  /** failed: the failure's day, in the language, when it isn't today. */
  day?: string;
  current?: boolean;
  onOpen?: () => void;
  /** The current conversation's actions: continue it with the other plan. */
  other?: { agent: string; onContinue: () => void };
  /** Optional: a test id on the row's button, which carries data-state and data-conversation. */
  testId?: string | undefined;
  /** Optional: snoozed, its words ("Snoozed until tomorrow 9:00 am"): the row ends in the alarm clock. */
  snoozed?: string | undefined;
  /** Optional: Snooze and Mark as done, at its end and in its context menu. */
  triage?: Triage | undefined;
  /** Optional: what stands in the row's place: the line after a snooze or Done, or the snooze picker. */
  replace?: ReactNode;
  /** Optional: done. Only the open conversation stays in the list once done: it ends in the tick, named Done. */
  done?: boolean | undefined;
  /** Optional: Rename, in its actions (the open one's): the name the lawyer typed, trimmed and changed; the room holds
   * it to the host's title rules (conversation-title.ts). */
  onRename?: ((title: string) => void) | undefined;
  /** Optional: why the host refused the last rename, in the language: said under the row until the next one. */
  renameRefused?: string | undefined;
};

/** The field that stands in a row's place while it is renamed: its title, all selected. */
function RenameField({
  title,
  onDone,
}: {
  title: string;
  /** The name to keep, or null to keep the old one. */
  onDone: (title: string | null) => void;
}) {
  const w = useMatterWords();
  const [ended, setEnded] = useState(false);
  const end = (value: string | null) => {
    if (ended) return;
    setEnded(true);
    const name = value?.trim() ?? "";
    onDone(name === "" || name === title ? null : name);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) end(e.currentTarget.value);
    else if (e.key === "Escape") {
      e.stopPropagation();
      end(null);
    } else return;
    e.preventDefault();
  };
  return (
    <input
      className="room-conv room-conv-rename"
      aria-label={w.m("Conversation name")}
      defaultValue={title}
      lang={langOfText(title)}
      data-testid="conversation-rename-field"
      ref={(node) => {
        if (node === null || node.dataset["at"] !== undefined) return;
        node.dataset["at"] = "";
        node.focus();
        node.select();
      }}
      onKeyDown={onKey}
      onBlur={(e) => end(e.currentTarget.value)}
    />
  );
}

function ConversationRow({
  id,
  title,
  agent,
  state = "idle",
  at = "",
  behind = "",
  day = "",
  current = false,
  onOpen,
  other,
  testId,
  snoozed,
  triage,
  replace,
  done = false,
  draft = false,
  onRename,
  renameRefused,
  plan = true,
}: ConversationRowProps & { plan?: boolean }) {
  const w = useMatterWords();
  // the two buttons (and their menu) mount once the pointer or the focus first comes to the row, so a row that appears
  // mid-turn costs no menu's own commits, and a long list carries no menus nobody opened
  const [armed, setArmed] = useState(false);
  const arm = triage === undefined || armed ? undefined : () => setArmed(true);
  // the open one's actions behind its chevron: its other plan, and Snooze and Done. The chevron is drawn whenever the
  // row has them, so the title keeps its room; its menu mounts once the row is armed (or the chevron pressed first)
  const more = current && (other !== undefined || triage !== undefined || onRename !== undefined);
  const menuNow = other !== undefined || armed;
  const [openNow, setOpenNow] = useState(false);
  const [renaming, setRenaming] = useState(false);
  // a menu shut by Rename hands the focus back to no one, so the field keeps it: WebKit never focuses a pressed button,
  // so the menu would hand it back to what had it before it opened (the composer), and the field, blurred at once,
  // would end the rename unchanged (run 3)
  const toField = useRef(false);
  if (replace !== undefined) return <li className="room-conv-item">{replace}</li>;
  if (renaming && onRename !== undefined)
    return (
      <li className="room-conv-item">
        <RenameField
          title={title}
          onDone={(name) => {
            toField.current = false;
            setRenaming(false);
            if (name !== null) onRename(name);
          }}
        />
      </li>
    );
  // the open one says nothing of itself (the room does), but for a wait: its message waits for the matter, and the
  // row says so, so the mark sits on the waiting row and never reads as the answering one's (24 Nov)
  const status =
    current && state !== "waiting"
      ? null
      : (snoozed ?? conversationStatus(w.lang, state, at, behind, day));
  // what needs the lawyer, and what's answering, answered or waiting, says its words on the row under the title,
  // plainly: a question or a permission in the hand's weight, an answer ready, a failure, Answering. or a wait muted;
  // a stop and a snooze are their icon, with their words under the pointer and to assistive technology
  const asks =
    status !== null && snoozed === undefined && (state === "question" || state === "permission");
  const tells =
    status !== null &&
    snoozed === undefined &&
    (state === "ready" || state === "working" || state === "failed" || state === "waiting");
  const finished = current && done ? tw(w.lang, "Done") : null;
  const hint = [title, plan ? agent : null, status ?? finished]
    .filter((x) => x !== null && x !== "")
    .join(". ");
  return (
    <li
      className="room-conv-item"
      data-current={current ? "" : undefined}
      // a row with the buttons (triage.css draws them over its end on the hovered row's tone), from the first render
      data-triage={triage !== undefined && !current ? "" : undefined}
      onPointerEnter={arm}
      onFocus={arm}
    >
      <button
        type="button"
        className="room-conv"
        aria-current={current ? "true" : undefined}
        data-state={state}
        data-conversation={id}
        data-draft={draft ? "" : undefined}
        data-testid={testId}
        title={hint}
        onClick={onOpen}
      >
        <span className="room-conv-line">
          <span className="room-conv-title" lang={langOfText(title)}>
            <Say>{title}</Say>
          </span>
          {plan && (
            <span lang="en" className="room-conv-plan as-en">
              {agent}
            </span>
          )}
          {status !== null && (
            <RailMark
              mark={
                snoozed === undefined
                  ? CONVERSATION_MARK[state as Exclude<ConversationState, "idle">]
                  : SNOOZED
              }
              className="room-conv-mark"
            />
          )}
          {finished !== null && <RailMark mark={DONE} className="room-conv-mark" />}
        </span>
        {(asks || tells) && (
          <span className={asks ? "room-conv-ask" : "room-conv-said"}>
            <Say>{status}</Say>
          </span>
        )}
        {(finished !== null || (status !== null && !asks && !tells)) && (
          <span className="sr-only">
            <Say>{finished ?? status ?? ""}</Say>
          </span>
        )}
      </button>
      {renameRefused !== undefined && (
        <p className="room-conv-said" role="status" data-testid="conversation-rename-refused">
          <Say>{renameRefused}</Say>
        </p>
      )}
      {more && !menuNow && (
        <Button
          kind="quiet"
          size="small"
          shape="icon"
          className="room-conv-more"
          aria-label={w.m("Actions for {title}", { title })}
          aria-haspopup="menu"
          onClick={() => {
            setOpenNow(true);
            setArmed(true);
          }}
        >
          <IconMore size={16} />
        </Button>
      )}
      {more && menuNow && (
        <Menu defaultOpen={openNow}>
          <MenuTrigger
            render={
              <Button
                kind="quiet"
                size="small"
                shape="icon"
                className="room-conv-more data-popup-open:bg-press"
              />
            }
            aria-label={w.m("Actions for {title}", { title })}
          >
            <IconMore size={16} />
          </MenuTrigger>
          <MenuPopup align="start" finalFocus={() => !toField.current}>
            {onRename !== undefined && (
              <MenuItem
                label={w.m("Rename")}
                onClick={() => {
                  // the menu comes back shut once the field goes
                  setOpenNow(false);
                  toField.current = true;
                  setRenaming(true);
                }}
              />
            )}
            {triage?.items(false)}
            {other !== undefined && (
              <MenuItem
                label={w.m("Continue with {agent}", { agent: other.agent })}
                note={w.m("A new conversation, with a summary of this one and a link back.")}
                onClick={other.onContinue}
              />
            )}
          </MenuPopup>
        </Menu>
      )}
      {armed && !current && triage?.buttons(title)}
    </li>
  );
}

/** The current matter's conversations, newest activity first as the host gives them, then New conversation. */
export function ConversationList({
  matter,
  conversations,
  onNew,
  plan,
  newTestId,
  done,
}: {
  /** The matter's name as filed, to name the list. */
  matter: string;
  /** The matter's plan: the one a new conversation in it runs by default, as the room works it out
   * (its latest conversation's, then the plan last asked with; round 24); else the most common here. */
  plan?: string | undefined;
  conversations: readonly ConversationRowProps[];
  onNew?: () => void;
  /** Optional: a test id on New conversation. */
  newTestId?: string | undefined;
  /** Optional: the done conversations, folded under the list: how many, and the open fold's rows. */
  done?: { count: number; rows: () => ReactNode } | undefined;
}) {
  const w = useMatterWords();
  const { platform } = useDisplay();
  // the row's context menu, opened where it was asked for (rail-point-menu.tsx, loaded later): a row that appears
  // mid-turn mounts no menu of its own
  const [at, setAt] = useState<{ id: string; x: number; y: number } | null>(null);
  const triage = conversations.find((c) => c.id === at?.id)?.triage;
  // the row it was opened on lost its Snooze (gone, or done) while open: the menu is gone for good, not back with it
  if (at !== null && triage === undefined) setAt(null);
  // the plan is named only on a conversation whose plan differs from the matter's own: the one a new
  // conversation runs; given no plan, the most common here, the first listed on a tie
  const count = (a: string) => conversations.filter((c) => c.agent === a).length;
  const first =
    plan ??
    conversations.reduce<string | undefined>(
      (best, c) => (best === undefined || count(c.agent) > count(best) ? c.agent : best),
      undefined,
    );
  return (
    <div className="room-convs">
      <ul
        aria-label={w.m("Conversations in {name}", { name: matter })}
        className="room-conv-list"
        onContextMenu={(e) => {
          const button =
            e.target instanceof Element ? e.target.closest(".room-conv[data-conversation]") : null;
          const id = button?.getAttribute("data-conversation") ?? null;
          // only a row with Snooze has the menu: elsewhere the system's own stays shut too
          if (button === null || conversations.find((c) => c.id === id)?.triage === undefined)
            return;
          e.preventDefault();
          // the context key gives no point: the menu opens under the row
          const box = button.getBoundingClientRect();
          setAt({ id: id ?? "", x: e.clientX || box.left, y: e.clientY || box.bottom });
        }}
      >
        {conversations.map((c) => (
          <ConversationRow key={c.id} {...c} plan={c.agent !== first} />
        ))}
      </ul>
      {at !== null && triage?.context(at, () => setAt(null))}
      {done !== undefined && done.count > 0 && (
        <Fold name={tw(w.lang, "Done")} count={done.count} className="room-done" testId="done-fold">
          {done.rows}
        </Fold>
      )}
      <button
        type="button"
        className="room-conv room-conv-new"
        onClick={onNew}
        data-testid={newTestId}
        // the shortcut, named under the pointer and to assistive technology, as Settings names its own
        title={platform === "mac" ? "⌘N" : "Ctrl+N"}
        aria-keyshortcuts={platform === "mac" ? "Meta+N" : "Control+N"}
      >
        <IconNewMatter size={14} className="room-conv-new-icon" />
        <span className="deva-nudge">{w.m("New conversation")}</span>
      </button>
    </div>
  );
}
