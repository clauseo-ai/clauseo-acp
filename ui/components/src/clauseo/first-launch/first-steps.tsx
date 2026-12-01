// First start's screens (run 3, the prototype Rohan approved): Welcome shows what Clauseo is by showing it at work, Plan
// connects the Claude or ChatGPT plan it runs on, Skills and tools offers the suggested ones (first-extras.tsx, Rohan's
// ask of 1 Dec), and Matter picks the first matter. One step per screen, five marks at the top (the fifth is the first
// task, on Home). Each says what it is for before it asks. The app's
// first-screen.tsx decides the step and does the acts; these are the screens. Clauseo does the work in every
// sentence; Claude and ChatGPT are named only as the plan it runs on. No ACP, agent, MCP or connector.
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { IconNewMatter, IconTick, IconUndo } from "../../icons/icons.tsx";
import { useDisplay } from "../../lib/display.ts";
import { useFirstLaunchWords } from "../../lib/words-first-launch.ts";
import { mt } from "../../lib/words-matters.ts";
import { Button } from "../../ui/button.tsx";
import { Lockup } from "../lockup.tsx";
import { Say } from "../say.tsx";
import type { WorkingState } from "../working-line.tsx";
import { Done } from "./parts.tsx";
import type { Plan } from "./gate.tsx";
import { PlanMark } from "./plan-marks.tsx";
import { hasCard } from "./plan-cards.ts";
import { PlanStatusView, type PlanStatus } from "./plan-status.tsx";
import { PickerLine } from "../picker-line.tsx";

/** A step's heading, which takes the focus when the step came in place of another (Get started, Continue, Back), so
 * the keyboard and a screen reader start on the new step, never on a button that is gone. */
export function StepHeading({
  id,
  focus,
  children,
}: {
  id: string;
  focus: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <h1 id={id} ref={ref} tabIndex={-1} className="fs-big fs-head">
      {children}
    </h1>
  );
}

/** The five marks over every step, small round dots: how far first start has come (Welcome, Plan, Skills and
 * tools, Matter, and the first task on Home). */
export function StepMarks({ at }: { at: 1 | 2 | 3 | 4 }) {
  const w = useFirstLaunchWords();
  return (
    <div className="fs-marks" role="img" aria-label={w("{n} of 5", { n: at })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} data-on={n <= at ? "" : undefined} />
      ))}
    </div>
  );
}

/** A matter's paper as the demo draws it: a page with ruled lines. */
function Page() {
  return <i className="fs-page" />;
}

/** Welcome's right half: Clauseo preparing a consumer complaint, shown once, step by step, then resting on the
 * finished draft. CSS alone moves it (each part's delay is its data-t), so nothing runs once it rests, and reduced
 * motion shows it finished. Play again draws it afresh. The paper's own words are a paper's, English as filed. */
export function WelcomeDemo() {
  const w = useFirstLaunchWords();
  const [run, setRun] = useState(0);
  return (
    <div className="fs-demo" data-testid="welcome-demo">
      <div key={run} className="fs-demo-run" aria-hidden="true">
        <p className="fs-task" data-t="0">
          <Say>
            {w(
              "Prepare the consumer complaint against the insurer, with a chronology and case law",
            )}
          </Say>
        </p>
        <p className="fs-st" data-t="1">
          <span className="fs-ic">
            <IconTick size={12} />
          </span>
          <Say>{w("Read 14 documents, the scan too")}</Say>
        </p>
        <div className="fs-pages" data-t="1">
          {Array.from({ length: 14 }, (_, i) => (
            <Page key={i} />
          ))}
        </div>
        <p className="fs-st" data-t="2">
          <span className="fs-ic">
            <IconTick size={12} />
          </span>
          <Say>{w("Built a chronology")}</Say>
          <span className="fs-tag" data-warn="">
            <Say>{w("2 documents disagree")}</Say>
          </span>
        </p>
        <div className="fs-chrono" data-t="2" lang="en">
          <span>Jan 2024</span>
          <span data-x="">Mar 2024 ?</span>
          <span>3 Sep</span>
          <span>5 Sep</span>
          <span>15 Oct</span>
        </div>
        <p className="fs-st" data-t="3">
          <span className="fs-ic">
            <IconTick size={12} />
          </span>
          <Say>{w("Found 6 judgments on pre-existing disease")}</Say>
        </p>
        <p className="fs-st" data-t="4">
          <span className="fs-ic">
            <IconTick size={12} />
          </span>
          <Say>{w("Two helpers at once: the annexures and the claim amount")}</Say>
        </p>
        <div className="fs-doc" data-t="5" lang="en">
          <p className="fs-doc-head">Consumer Complaint.docx</p>
          <p className="fs-doc-text">
            The Opposite Party <del>rejected</del> <ins>repudiated</ins> the claim on 15 October
            2026 <del>citing</del> <ins>on the sole ground of</ins> a pre-existing disease, though
            none was disclosed or diagnosed before inception.
          </p>
          <p className="fs-doc-note">Clause 4.2 needs 48 months of cover; the policy had run 32.</p>
        </div>
        <p className="fs-ver" data-t="6">
          <span className="fs-pill">
            <Say>{w("Version saved")}</Say>
          </span>
          <span className="fs-undo">
            <IconUndo size={14} />
            <Say>{w("Undo any change")}</Say>
          </span>
        </p>
      </div>
      <button type="button" className="fs-replay" onClick={() => setRun((n) => n + 1)}>
        {w("Play again")}
      </button>
    </div>
  );
}

/** Step 1: what Clauseo is, shown working, and one button. The counts' line under it (they're on by default, so
 * they're said before anything is sent). */
export function FirstWelcome({
  onStart,
  startRef,
  counts,
  focus = false,
}: {
  onStart: () => void;
  /** The step came in place of another: its heading takes the focus. */
  focus?: boolean;
  /** Get started, as it mounts: the start-up's mark. */
  startRef?: Ref<HTMLButtonElement> | undefined;
  /** The anonymous counts' line (welcome.tsx's Counts). */
  counts: ReactNode;
}) {
  const w = useFirstLaunchWords();
  const head = useId();
  return (
    <section className="fs-screen fs-welcome" aria-labelledby={head} data-testid="first-welcome">
      <div className="fs-welcome-left">
        <StepMarks at={1} />
        <Lockup className="fs-lockup" />
        <StepHeading id={head} focus={focus}>
          <Say>{w("Hand it a matter. It does the work.")}</Say>
        </StepHeading>
        <p className="fs-sub">
          <Say>
            {w(
              "Whole tasks, start to finish, in your matter's own folder. Every change is saved and can be undone.",
            )}
          </Say>
        </p>
        <div>
          <Button
            kind="tone"
            size="large"
            onClick={onStart}
            ref={startRef}
            data-testid="get-started"
          >
            {w("Get started")}
          </Button>
        </div>
        <div className="fs-fine">
          <p>
            <Say>
              {w("Runs on your Claude or ChatGPT plan. Your documents stay on this computer.")}
            </Say>
          </p>
          {counts}
        </div>
      </div>
      <WelcomeDemo />
    </section>
  );
}

/** A card's own way on, where its plan only waits for the lawyer: Sign in with {name} while it isn't here or is signed
 * out, or Use it for an account found on this computer. Every other state (the download under way, a sign-in in the
 * browser, a failure and its ways) is the card's status (plan-status.tsx). */
export type PlanOffer = {
  /** The button's words and press. */
  words: string;
  press: () => void;
  testId: string;
  /** The state it stands for (missing, signed-out, failed, login-found), set as the offer's data-state. */
  state: string;
  /** The offer's test id: the working line's own for that state. */
  lineId?: string | undefined;
  /** A line over the button: the account found. Null with none. */
  lead: string | null;
  /** Quiet fine print under the button: the download's size, or that the plan is ready. Null with none. */
  fine: string | null;
  /** The fine print leads with the tick: the plan is downloaded and ready. */
  done?: boolean;
};

/** One plan's card on the Plan step. */
export type PlanCard = {
  key: string;
  /** Which plan, for its mark. */
  plan: Plan;
  /** "Claude" or "ChatGPT". */
  name: string;
  /** Which plans of it work, under its name. */
  what: string;
  /** A small tag beside its name ("Free to try"); null with none. */
  tag: string | null;
  /** Its own button while the plan waits for the lawyer; null in every other state. */
  offer: PlanOffer | null;
  /** Its working line (its download, its sign-in and their ways), or null with none to show: the live region says
   * it, and the card draws it as `status`. */
  install: WorkingState | null;
  /** The working line as the card draws it: the same words and presses. */
  status: PlanStatus | null;
  /** It can answer: installed and signed in. */
  connected: boolean;
  /** Its download finished here, though not signed in yet. */
  ready: boolean;
  /** A muted line under its line; null with none. */
  note: string | null;
  label: string | null;
};

/** A card's button, the account found over it, and its fine print under it. */
function Offer({ offer }: { offer: PlanOffer }) {
  return (
    <div className="fs-offer" data-testid={offer.lineId} data-state={offer.state}>
      {offer.lead !== null && (
        <p className="fs-offer-lead">
          <Say>{offer.lead}</Say>
        </p>
      )}
      <Button
        kind="primary"
        className="fs-offer-act w-full whitespace-normal h-auto min-h-control py-s2 text-center"
        onClick={offer.press}
        data-testid={offer.testId}
      >
        {offer.words}
      </Button>
      {offer.fine !== null && (
        <p className="fs-offer-fine">
          {offer.done === true && <IconTick size={14} className="fs-offer-tick" />}
          <Say>{offer.fine}</Say>
        </p>
      )}
    </div>
  );
}

/** One plan's card: its mark, name and tag, which plans of it work, then its button, its status or Connected, in one
 * foot of one height, so the card keeps its height from Sign in through the download to Connected. */
function Card({ plan }: { plan: PlanCard }) {
  const w = useFirstLaunchWords();
  return (
    <div
      className="fs-card room-entry"
      data-connected={plan.connected ? "" : undefined}
      role={plan.label == null ? undefined : "group"}
      aria-label={plan.label ?? undefined}
      data-testid="plan-row"
      data-agent={plan.key}
    >
      <div className="fs-card-head">
        <span className="fs-card-mark">
          <PlanMark plan={plan.plan} size={20} />
        </span>
        <div className="fs-card-words">
          <p className="fs-card-name">
            {plan.name}
            {plan.tag !== null && (
              <span className="fs-card-tag" data-testid="plan-tag">
                <Say>{plan.tag}</Say>
              </span>
            )}
          </p>
          <p className="fs-card-what">
            <Say>{plan.what}</Say>
          </p>
        </div>
      </div>
      <div className="fs-card-foot">
        {plan.connected ? (
          <Done className="fs-connected" testId="plan-connected">
            <Say>{w("Connected")}</Say>
          </Done>
        ) : plan.offer !== null ? (
          <Offer offer={plan.offer} />
        ) : plan.status !== null ? (
          <PlanStatusView status={plan.status} />
        ) : (
          plan.ready && (
            <Done className="fs-connected">
              <Say>{w("{name} is ready", { name: plan.name })}</Say>
            </Done>
          )
        )}
      </div>
      {plan.note !== null && (
        <p className="fl-plan-note" data-testid="plan-note">
          <Say>{plan.note}</Say>
        </p>
      )}
    </div>
  );
}

/** Step 2: the plan Clauseo runs on. What it asks first, then both plans' cards, each with its own sign-in; once one
 * is connected, keeping client work out of training under them (it never holds Continue back); Continue once one is
 * connected. */
export function FirstPlans({
  plans,
  tools,
  training,
  papers,
  onContinue,
  continueRef,
  wait,
  focus = false,
}: {
  plans: readonly PlanCard[];
  /** While no plan is connected: why, and what to do (no plan can be, offline or under the firm's policy). */
  wait: string;
  /** The step came in place of another: its heading takes the focus. */
  focus?: boolean;
  /** The document tools' line, under the cards; null with none. */
  tools: ReactNode;
  /** Keeping client work out of training (training.tsx), under the cards once a plan is connected; null before. */
  training: ReactNode;
  /** The papers line (where papers go), at the step's foot. */
  papers: ReactNode;
  onContinue: () => void;
  continueRef?: Ref<HTMLButtonElement> | undefined;
}) {
  const w = useFirstLaunchWords();
  const head = useId();
  const any = plans.some((plan) => plan.connected);
  // a plan with nothing to show (the firm's policy keeps it off) has no card
  const shown = plans.filter(hasCard);
  return (
    <section className="fs-screen fs-plans" aria-labelledby={head} data-testid="first-plans">
      <StepMarks at={2} />
      <StepHeading id={head} focus={focus}>
        <Say>{w("Connect the plan Clauseo runs on")}</Say>
      </StepHeading>
      <p className="fs-sub">
        <Say>{w("Clauseo works on your own Claude or ChatGPT account. Connect one or both.")}</Say>
      </p>
      <div className="fs-cards" data-count={shown.length}>
        {shown.map((plan) => (
          <Card key={plan.key} plan={plan} />
        ))}
      </div>
      {tools}
      {training}
      <div className="fs-go">
        <Button
          kind="tone"
          size="large"
          onClick={onContinue}
          disabled={!any}
          ref={continueRef}
          data-testid="plans-continue"
        >
          {w("Continue")}
        </Button>
        {!any && (
          <p className="fs-fine-line" data-testid="plans-wait">
            <Say>{wait}</Say>
          </p>
        )}
      </div>
      <div className="fs-fine">{papers}</div>
    </section>
  );
}

/** Pictures for the three ways to a first matter: a folder, the sample's stamped papers, a quick question. */
function Art({ kind }: { kind: "folder" | "sample" | "quick" }) {
  if (kind === "folder")
    return (
      <svg width="150" height="104" viewBox="0 0 190 130" aria-hidden="true">
        <rect
          x="40"
          y="18"
          width="92"
          height="74"
          rx="6"
          className="fs-art-paper"
          transform="rotate(-8 86 55)"
        />
        <rect
          x="58"
          y="12"
          width="92"
          height="74"
          rx="6"
          className="fs-art-paper"
          transform="rotate(6 104 49)"
        />
        <path d="M20 44h52l10 10h88v62a6 6 0 0 1-6 6H26a6 6 0 0 1-6-6z" className="fs-art-ink" />
        <rect x="20" y="58" width="150" height="64" rx="6" className="fs-art-muted" />
      </svg>
    );
  if (kind === "sample")
    return (
      <svg width="150" height="104" viewBox="0 0 190 130" aria-hidden="true">
        <g transform="rotate(-6 95 65)">
          <rect x="30" y="20" width="70" height="90" rx="5" className="fs-art-paper" />
          <path d="M40 38h44M40 48h50M40 58h38M40 68h46" className="fs-art-rule" />
        </g>
        <g transform="rotate(5 120 60)">
          <rect x="88" y="16" width="70" height="90" rx="5" className="fs-art-paper" />
          <path d="M98 34h40M98 44h50M98 54h30" className="fs-art-rule" />
          <rect x="98" y="72" width="50" height="14" rx="3" className="fs-art-stamp" />
        </g>
        <rect x="118" y="92" width="52" height="24" rx="12" className="fs-art-ink" />
      </svg>
    );
  return (
    <svg width="150" height="104" viewBox="0 0 190 130" aria-hidden="true">
      <path
        d="M40 28h110a12 12 0 0 1 12 12v40a12 12 0 0 1-12 12H90l-24 18v-18H40a12 12 0 0 1-12-12V40a12 12 0 0 1 12-12z"
        className="fs-art-paper"
      />
      <path d="M52 52h86M52 66h60" className="fs-art-rule" />
      <circle cx="150" cy="30" r="12" className="fs-art-brand" />
    </svg>
  );
}

/** One way to a first matter: its picture, its name, a line, and its act. */
function Way({
  kind,
  title,
  line,
  onPick,
  busy,
  disabled,
  testId,
  pickRef,
}: {
  kind: "folder" | "sample" | "quick";
  title: string;
  line: string;
  onPick: () => void;
  busy: boolean;
  disabled: boolean;
  testId: string;
  pickRef?: Ref<HTMLButtonElement> | undefined;
}) {
  return (
    <button
      type="button"
      className="fs-way"
      onClick={onPick}
      disabled={disabled}
      aria-busy={busy ? true : undefined}
      data-testid={testId}
      ref={pickRef}
    >
      <span className="fs-art">
        <Art kind={kind} />
      </span>
      <span className="fs-way-title">
        <Say>{title}</Say>
      </span>
      <span className="fs-way-line">
        <Say>{line}</Say>
      </span>
    </button>
  );
}

/** Step 3: the first matter. What a matter is, what the computer needs answered first (Documents on a Mac), then
 * three ways: the lawyer's own folder, the sample matter, or a quick question with no papers. */
export function FirstMatterStep({
  ahead,
  form,
  onFolder,
  onSample,
  onQuick,
  onNewMatter,
  opening,
  making,
  sampling,
  error,
  errorAction,
  folderRef,
  onBack,
  focus = false,
}: {
  /** What macOS or Windows needs answered before a folder opens (permissions.tsx); null with none. */
  ahead: ReactNode;
  /** The new, empty matter's form, in the choices' place once asked for. */
  form?: ReactNode;
  onFolder: () => void;
  onSample: () => void;
  /** Null with no scratch matter to open. */
  onQuick: (() => void) | null;
  onNewMatter: () => void;
  /** The folder picker is on its way. */
  opening: boolean;
  /** The folder picked is being made a matter. */
  making: boolean;
  /** The sample is being made. */
  sampling: boolean;
  error: ReactNode;
  errorAction: ReactNode;
  folderRef?: Ref<HTMLButtonElement> | undefined;
  /** Back to the step before: Skills and tools. */
  onBack: () => void;
  /** The step came in place of another: its heading takes the focus. */
  focus?: boolean;
}) {
  const w = useFirstLaunchWords();
  const { lang } = useDisplay();
  const head = useId();
  const busy = making || sampling;
  return (
    <section className="fs-screen fs-matter" aria-labelledby={head} data-testid="first-matter">
      <div className="fs-top">
        <StepMarks at={4} />
        <Button kind="quiet" size="small" onClick={onBack} disabled={busy} data-testid="first-back">
          {w("Back to skills and tools")}
        </Button>
      </div>
      <StepHeading id={head} focus={focus}>
        <Say>{w("Pick your first matter")}</Say>
      </StepHeading>
      <p className="fs-sub">
        <Say>
          {w("A matter is the folder for one piece of work, such as a client's dispute or a deal.")}
        </Say>
      </p>
      {form !== undefined ? (
        <div className="fl-arrive fs-form">{form}</div>
      ) : (
        <>
          {ahead}
          <div className="fs-ways">
            <Way
              kind="folder"
              title={w("Open a matter folder")}
              line={w("A folder of your own documents.")}
              onPick={onFolder}
              busy={making}
              disabled={busy}
              testId="open-folder"
              pickRef={folderRef}
            />
            <Way
              kind="sample"
              title={w("Try the sample matter")}
              line={w("A made-up insurance claim dispute, 14 documents.")}
              onPick={onSample}
              busy={sampling}
              disabled={busy}
              testId="try-sample"
            />
            {onQuick !== null && (
              <Way
                kind="quick"
                title={w("Just a quick question")}
                line={w("No documents needed.")}
                onPick={onQuick}
                busy={false}
                disabled={busy}
                testId="quick-question"
              />
            )}
          </div>
          <div className="fs-after">
            {error !== null && error !== undefined && (
              <p className="fl-refusal-head" role="status">
                {error}
              </p>
            )}
            {errorAction}
            {opening && <PickerLine />}
            {(making || sampling) && (
              <p role="status" className="fs-fine-line" data-testid="folder-opening">
                <Say>
                  {sampling ? w("Making the sample matter…") : mt(lang, "Opening the folder…")}
                </Say>
              </p>
            )}
            <Button
              kind="quiet"
              className="fs-new"
              onClick={onNewMatter}
              disabled={busy}
              data-testid="start-new-matter"
            >
              <IconNewMatter size={16} />
              {w("Or start a new, empty matter")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
