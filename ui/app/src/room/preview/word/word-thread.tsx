// A comment thread's controls in the margin lane, drawn only where the host can write them (word-view.tsx's
// `comments` prop): under an open thread a reply field with Resolve beside it (Reply once there are words to send, as
// the approved design has it), under a resolved one Reopen. Each call names the thread by its first comment's w:id.
// Every button here, as everywhere in the view, says tabIndex 0: WebKit on the Mac tabs only to fields and to
// elements that name a tab index unless Full Keyboard Access is on, so without it Tab from a reply skipped the card's
// buttons and went on to the bar's (Base UI's name one); with it the order is the same in every engine: the field,
// the card's buttons, then out. While one is on its way, or while Word holds the file, the controls wait; a call that doesn't write says why in the
// sentence true for its outcome: Try again only where a second try may pass.
import { single } from "./keys.ts";
import { useState, type KeyboardEvent } from "react";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import type { WordOutcome } from "./word-props.ts";

/** What the host can do to a thread: each by the thread's first comment's w:id, with `drawn` (word-props.ts: the
 * identity of the document on screen). A reply's words leave the field only when the call says "done"
 * (word-props.ts's WordOutcome). What the card says of the others: "changed", that the file changed and the page now
 * shows it as it is; "refused", that Clauseo couldn't, with no Try again; "cancelled" and "not-sent", nothing. A
 * returned promise that rejects is a failure a second try may get past: "… Try again." */
/** The writes as a thread card calls them: the view (use-decide.ts's doneWrites) adds what the page shows of the
 * thread before the binder's call (word-props.ts's WordCommentProps). */
export type CardActs = {
  reply: (id: string, text: string, drawn: string) => Promise<void | WordOutcome> | void;
  resolve: (id: string, drawn: string) => Promise<void | WordOutcome> | void;
  reopen: (id: string, drawn: string) => Promise<void | WordOutcome> | void;
  /** The latest write Undo can take back, by its thread, and how to take it back; absent where the tab can't. */
  undoable?: { id: string; act: "reply" | "resolve" | "reopen" } | null;
  undo?: () => Promise<void | WordOutcome> | void;
  /** A call is on its way. */
  busy: boolean;
  /** Word holds the file: nothing can be written until it lets go. */
  held: boolean;
  /** Set by the view: the page is not whole yet (a file, or a newer one, being drawn), so no thread's field takes
   * words: a card may be another thread's once it is. */
  filling?: boolean;
  /** Set by the view, never by the binder: the host's refusal of the latest write is said in the review bar, in the
   * host's own words, so a call that doesn't write adds nothing here. */
  told?: boolean;
};

type Act = "reply" | "resolve" | "reopen" | "undo";

/** A call that failed in a way a second try may get past. */
const FAILED = {
  reply: "Clauseo couldn't add your reply. Try again.",
  resolve: "Clauseo couldn't resolve this comment. Try again.",
  reopen: "Clauseo couldn't reopen this comment. Try again.",
  undo: "Clauseo couldn't undo that. Try again.",
} as const;
/** A call the host refused: trying again would be refused the same way. */
const REFUSED = {
  reply: "Clauseo couldn't add your reply.",
  resolve: "Clauseo couldn't resolve this comment.",
  reopen: "Clauseo couldn't reopen this comment.",
  undo: "Clauseo couldn't undo that.",
} as const;

/** Why a call wrote nothing, and the drawing it was refused on (a refusal because the file changed says the page
 * shows the file as it is only once a newer drawing is up). */
type Why = { act: Act; why: "failed" | "refused" | "changed" | "unlike"; on?: string | undefined };

export function ThreadActs({
  id,
  author,
  done,
  acts,
  drawn,
  text: held,
  onText,
}: {
  id: string;
  author: string;
  done: boolean;
  acts: CardActs;
  /** The identity of the document on screen, sent with every write. */
  drawn?: string;
  /** The reply being typed, where the view holds it (use-drafts.ts), so it stays with its thread, not with this card;
   * without them the card holds its own. */
  text?: string;
  onText?: (t: string | ((was: string) => string)) => void;
}) {
  const { lang } = useDisplay();
  const [own, setOwn] = useState("");
  const text = held ?? own;
  const setText = onText ?? setOwn;
  const [failed, setFailed] = useState<Why | null>(null);
  const [going, setGoing] = useState(false);
  const waiting = acts.busy || acts.held || acts.filling === true || going;
  const run = (
    act: Act,
    call: () => Promise<void | WordOutcome> | void,
    /** A reply's words as sent: once written they leave the field, but only if the field still holds them. */
    sent?: string,
  ) => {
    setFailed(null);
    setGoing(true);
    void Promise.resolve()
      .then(call)
      .then(
        // the words go only once the reply is written: refused, cancelled or never sent, they stay to send again
        (outcome) => {
          // words typed while it was on its way are new words, not the reply: they stay
          if (act === "reply" && outcome === "done") setText((t) => (t.trim() === sent ? "" : t));
          if (outcome === "refused" || outcome === "changed" || outcome === "unlike")
            setFailed({ act, why: outcome, on: drawn });
        },
        () => setFailed({ act, why: "failed" }),
      )
      .finally(() => setGoing(false));
  };
  const send = () => {
    const words = text.trim();
    if (words !== "" && !waiting) run("reply", () => acts.reply(id, words, drawn ?? ""), words);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter sends, but never one that ends an input method's word, and never a held one
    if (e.nativeEvent.isComposing || e.keyCode === 229 || e.repeat) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };
  return (
    <div className="wv-acts-thread" data-testid="wv-thread-acts">
      {done ? (
        <div className="wv-well">
          <span className="wv-well-gap" />
          <button
            tabIndex={0}
            type="button"
            className="wv-well-act"
            disabled={waiting}
            onClick={single(() => run("reopen", () => acts.reopen(id, drawn ?? "")))}
            data-testid="wv-reopen"
          >
            {dw(lang, "Reopen")}
          </button>
        </div>
      ) : (
        <div className="wv-well">
          <input
            className="wv-well-field"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder={dw(lang, "Reply")}
            aria-label={dw(lang, "Reply to {name}", { name: author })}
            disabled={acts.held || acts.filling === true}
            data-testid="wv-reply-field"
          />
          {text.trim() === "" ? (
            <button
              tabIndex={0}
              type="button"
              className="wv-well-act"
              disabled={waiting}
              onClick={single(() => run("resolve", () => acts.resolve(id, drawn ?? "")))}
              data-testid="wv-resolve"
            >
              {dw(lang, "Resolve")}
            </button>
          ) : (
            <button
              tabIndex={0}
              type="button"
              className="wv-well-act"
              data-send=""
              disabled={waiting}
              onClick={single(send)}
              data-testid="wv-reply-send"
            >
              {dw(lang, "Reply")}
            </button>
          )}
        </div>
      )}
      {acts.undoable?.id === id && acts.undo !== undefined && (
        <div className="wv-well-undo">
          <button
            tabIndex={0}
            type="button"
            className="wv-well-act"
            disabled={waiting}
            onClick={single(() => run("undo", () => acts.undo?.()))}
            data-testid="wv-thread-undo"
          >
            {dw(lang, "Undo")}
          </button>
        </div>
      )}
      {acts.held && <p className="wv-well-note">{dw(lang, "Word has this file open")}</p>}
      {failed !== null && acts.told !== true && (
        <p className="wv-well-note" role="alert" data-testid="wv-thread-failed">
          {failed.why === "changed" && failed.on === drawn
            ? dw(lang, "This file changed after it was shown, so nothing was written.")
            : failed.why === "changed"
              ? dw(
                  lang,
                  "This file changed after it was shown, so nothing was written. The page now shows it as it is.",
                )
              : failed.why === "unlike" && failed.on === drawn
                ? dw(
                    lang,
                    "What this page showed isn't what the file holds now, so nothing was written.",
                  )
                : failed.why === "unlike"
                  ? dw(
                      lang,
                      "What this page showed isn't what the file holds now, so nothing was written. The page now shows the file as it is.",
                    )
                  : dw(lang, (failed.why === "failed" ? FAILED : REFUSED)[failed.act])}
        </p>
      )}
    </div>
  );
}

/** Replies typed on a thread that, after the file changed, is no longer here as it was (gone, changed, resolved, or
 * alike to another): kept, never sent, each with its words to copy or to let go. */
export function LooseDrafts({
  drafts,
  onDrop,
}: {
  drafts: readonly { k: string; text: string }[];
  onDrop: (k: string) => void;
}) {
  const { lang } = useDisplay();
  if (drafts.length === 0) return null;
  return (
    <div className="wv-loose-at">
      <div className="wv-loose" role="status" data-testid="wv-loose">
        {drafts.map((d) => (
          <div key={d.k} className="wv-loose-one" data-testid="wv-loose-draft">
            <p className="wv-well-note">
              {dw(lang, "Not sent. The comment this reply was for changed in the file.")}
            </p>
            <p className="wv-loose-words">{d.text}</p>
            <div className="wv-well">
              <span className="wv-well-gap" />
              <button
                tabIndex={0}
                type="button"
                className="wv-well-act"
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(d.text)
                    .catch(() => document.execCommand("copy"))
                }
                data-testid="wv-loose-copy"
              >
                {dw(lang, "Copy")}
              </button>
              <button
                tabIndex={0}
                type="button"
                className="wv-well-act"
                onClick={() => onDrop(d.k)}
                data-testid="wv-loose-drop"
              >
                {dw(lang, "Discard")}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
