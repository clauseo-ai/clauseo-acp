import { use } from "react";
import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, ReactNode, Ref } from "react";
import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible";
import { CollapsiblePanel } from "../ui/collapsible.tsx";
import { IconFold, IconGoodLaw } from "../icons/icons.tsx";
import { useWords } from "../lib/words.ts";
import type { Target } from "./hand.ts";
import {
  isLatinOnly,
  keepIds,
  segmentsOf,
  type AnswerId,
  type Block,
  type Segment,
} from "./matter.ts";
import { AnswerContext, useMatter } from "./matter-context.ts";
import { useRoom } from "./room-scope.ts";
import { Say } from "./say.tsx";
import { Heading } from "./heading.tsx";
import { FoldedQuestion } from "./question-fold.tsx";

/** "You, 4:31 pm" or "Clauseo, 4:31 pm": who wrote this, and when; "You" alone without a time. */
export function Who({
  name,
  time,
  held,
  ref,
}: {
  name: string;
  time?: string | undefined;
  /** Times the time's place is kept at least as wide as, unseen and unheard (drawn by CSS, so in no text): a live
   * answer's start, so its end time, shorter, can't pull what follows left. */
  held?: readonly string[] | undefined;
  ref?: Ref<HTMLParagraphElement>;
}) {
  const w = useWords();
  return (
    <p className="who" ref={ref}>
      <b lang={w.lang === "hi" && isLatinOnly(name) ? "en" : undefined}>{name}</b>
      {held !== undefined ? (
        <span className="who-time who-held">
          {time !== undefined && <span>{`, ${time}`}</span>}
          {held.map((h) => (
            <span key={h} className="who-held-as" aria-hidden="true" data-held={`, ${h}`} />
          ))}
        </span>
      ) : (
        time !== undefined && <span className="who-time">{`, ${time}`}</span>
      )}
    </p>
  );
}

/** The lawyer's question in the thread, at the lawyer's weight. */
export function QuestionLine({
  who,
  time,
  text,
  render,
  onFolded,
}: {
  who: string;
  /** When the question was sent; without it, the name alone. */
  time?: string | undefined;
  text: string;
  /** How the question's words draw (FoldedQuestion's). */
  render?: ((shown: string) => ReactNode) | undefined;
  /** Told whether the fold hides some of the question (FoldedQuestion's). */
  onFolded?: ((folded: boolean) => void) | undefined;
}) {
  const { nodes } = useRoom();
  return (
    <>
      <Who name={who} time={time} ref={nodes.slot("askedWho")} />
      <FoldedQuestion text={text} ref={nodes.slot("asked")} render={render} onFolded={onFolded} />
    </>
  );
}

/** One thing Clauseo did for an answer, in lawyers' words, with its clock time. */
export type WorkItem = { at: string; what: string };

/** The meta line under the question: "Clauseo, 4:31 pm", then what was checked, as one quiet chip with its chevron
 * that opens a plain list of what Clauseo read, searched and checked, each with its time. */
export function MetaLine({
  who,
  time,
  done,
  read,
}: {
  who: string;
  time: string;
  /** "Checked 4 judgments. 14 papers read." */
  done: string;
  /** What was read, searched and checked, in order. */
  read: readonly WorkItem[];
}) {
  const { nodes } = useRoom();
  return (
    <BaseCollapsible.Root>
      <div className="meta" ref={nodes.slot("meta")}>
        <Who name={who} time={time} />
        <BaseCollapsible.Trigger className="work-done" ref={nodes.slot("workDone")}>
          <IconGoodLaw size={14} className="work-icon" />
          <span>
            <Say>{done}</Say>
          </span>
          <IconFold size={12} className="work-chev" />
        </BaseCollapsible.Trigger>
      </div>
      <CollapsiblePanel>
        <ol className="work-list">
          {read.map((item) => (
            <li key={item.what} className="work-item">
              <span className="work-at">{item.at}</span>
              <span>
                <Say>{item.what}</Say>
              </span>
            </li>
          ))}
        </ol>
      </CollapsiblePanel>
    </BaseCollapsible.Root>
  );
}

/** A reference in the answer's words: underlined in its role's colour, a paper's in green, red or the relied-on
 * grey, a judgment's in the quiet line. Hover, focus or a tap brings what it cites into hand. It never navigates.
 * A paper's reference names one of its own answer's citations; one that names none is words with no card. */
export function Reference({ seg }: { seg: Extract<Segment, { type: "ref" }> }) {
  const w = useWords();
  const room = useRoom();
  const matter = useMatter();
  const answer = use(AnswerContext);
  const { hand, nodes } = room;
  const cited = seg.kind === "paper" && answer !== null ? matter.cited(answer, seg.id) : undefined;
  const target: Target =
    cited === undefined || answer === null
      ? { kind: seg.kind, id: seg.id }
      : { kind: "paper", id: cited.paper.id, citation: { answer, id: seg.id } };
  const role = cited?.citation.role ?? null;
  const card = seg.kind === "cite" || cited !== undefined;
  const label = keepIds(seg.label);
  const latin = w.lang === "hi" && isLatinOnly(label);

  const onPointerEnter = (e: PointerEvent<HTMLAnchorElement>) => {
    if (card && e.pointerType !== "touch") hand.point(e.currentTarget, target, "ref");
  };
  const onPointerLeave = (e: PointerEvent<HTMLAnchorElement>) => {
    if (card && e.pointerType !== "touch") hand.leave();
  };
  const onFocus = (e: FocusEvent<HTMLAnchorElement>) => {
    if (card && e.currentTarget.matches(":focus-visible"))
      hand.focusOn(e.currentTarget, target, "ref");
  };
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (card) hand.press(e.currentTarget, target, "ref", e.detail === 0);
  };
  // Enter puts the card in hand as the key comes up: on its way down, the focus would move into the card in time for
  // the same key to press Open there
  const onKeyDown = (e: KeyboardEvent<HTMLAnchorElement>) => {
    if (card && e.key === "Enter") e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent<HTMLAnchorElement>) => {
    if (card && e.key === "Enter") hand.press(e.currentTarget, target, "ref", true);
  };
  return (
    <a
      ref={card ? nodes.ref(`${target.kind}:${target.id}`) : undefined}
      className={card ? "ref card-trigger" : "ref"}
      href={card ? `#${room.id(`${target.kind}-${target.id}`)}` : undefined}
      lang={latin ? "en" : undefined}
      data-card={card ? `${target.kind}:${target.id}` : undefined}
      data-citation={target.citation?.id}
      data-answer={target.citation?.answer}
      data-role={role ?? undefined}
      data-cite={seg.kind === "cite" ? "" : undefined}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
      onBlur={card ? hand.leave : undefined}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
    >
      {latin ? label : <Say>{label}</Say>}
    </a>
  );
}

/** A block's words and references, as Clauseo wrote them. */
function Words({ text }: { text: string }) {
  const matter = useMatter();
  return (
    <>
      {segmentsOf(text, matter).map((s, i) =>
        s.type === "ref" ? <Reference key={i} seg={s} /> : <Say key={i}>{keepIds(s.text)}</Say>,
      )}
    </>
  );
}

/** The answer's first line: the largest words on the screen, still at Clauseo's weight. */
export function AnswerLead({ text }: { text: string }) {
  const { nodes } = useRoom();
  return (
    <p className="lead says" ref={nodes.says()}>
      <Words text={text} />
    </p>
  );
}

/** A paragraph of the answer, with its references. */
export function AnswerParagraph({ text }: { text: string }) {
  const { nodes } = useRoom();
  return (
    <p className="para says" ref={nodes.says()}>
      <Words text={text} />
    </p>
  );
}

/** The other side's best case, set apart on its own warmed plane: the red dot and its head, how many judgments they
 * will cite, and the paragraph. */
export function OtherSide({ label, count, text }: { label: string; count: string; text: string }) {
  const { nodes } = useRoom();
  return (
    <section className="otherside" aria-label={label} ref={nodes.slot("otherside")}>
      <header className="os-head">
        <Heading level={3} className="os-label">
          <span className="os-mark" />
          <span>{label}</span>
        </Heading>
        <span className="os-count">{count}</span>
      </header>
      <div className="os-plane">
        <p className="os-text says" ref={nodes.says()}>
          <Words text={text} />
        </p>
      </div>
    </section>
  );
}

/** The answer's blocks in order: the lead, the paragraphs, the other side's case. Their references look among this
 * answer's citations only. */
export function AnswerBlocks({
  answer,
  blocks,
  count,
}: {
  /** The answer's id, as the matter keys its citations. */
  answer: AnswerId;
  blocks: readonly Block[];
  count: string;
}): ReactNode {
  return (
    <AnswerContext value={answer}>
      {blocks.map((b, i) =>
        b.kind === "lead" ? (
          <AnswerLead key={i} text={b.text} />
        ) : b.kind === "otherside" ? (
          <OtherSide key={i} label={b.label ?? ""} count={count} text={b.text} />
        ) : (
          <AnswerParagraph key={i} text={b.text} />
        ),
      )}
    </AnswerContext>
  );
}
