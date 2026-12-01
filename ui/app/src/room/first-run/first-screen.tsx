// The first screen (UD1; run 3's steps, first-steps.tsx), apart from first-run.tsx to keep it under the size limit:
// Welcome, then Plan, then Skills and tools (first-extras.tsx, its own chunk), then Matter, one at a time (first-start-step.ts keeps how far the lawyer got). Plan holds both
// plans' cards, Claude's then ChatGPT's, each with its own working line and "Sign in with {name}": a press makes that
// plan the chosen one and starts its install and sign-in at once, beside the other plan's download; only its sign-in
// waits, for the other plan's sign-in under way (the setup store's queue: one sign-in at a time, and nothing dropped).
// Continue stands once a plan can answer; once one is connected, keeping client work out of training stands under the
// cards (training.tsx, a row per connected plan, the tick kept by training-off.ts), never in Continue's way. Matter holds what macOS or Windows needs answered (permissions.tsx), then
// three ways to a first matter: the lawyer's own folder, the sample matter (MatterSource::Sample, a new folder of
// their own with the sample's papers), or the scratch matter for a quick question. Open a matter folder asks first
// about a folder whose path has a backslash, on macOS and Linux (FR30, folder-backslash.ts), as New matter and Locate
// do: Choose another folder, or Open anyway. And about a folder New matter would warn about, on a network drive or a
// drive without file permissions (first-folder-check.ts, first-folder-step.tsx): the same two buttons. A folder a
// matter on the list already uses opens that matter. A matter made or the scratch matter opened ends first start:
// the room opens Home on the first task (room.tsx).
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { late } from "@clauseo/components/lib/late.ts";
import { loadExtrasSheet } from "./first-extras-sheet.ts";
import { Counts } from "@clauseo/components/clauseo/first-launch/welcome.tsx";
import {
  FirstMatterStep,
  FirstPlans,
  FirstWelcome,
  type PlanCard,
} from "@clauseo/components/clauseo/first-launch/first-steps.tsx";
import { DocumentsLine } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { ToolsLine } from "@clauseo/components/clauseo/first-launch/tools.tsx";
import { useDisplay, type Lang, type Platform } from "@clauseo/components/lib/display.ts";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";
import { fl } from "@clauseo/components/lib/words-first-launch.ts";
import { isKeyNotRead } from "@clauseo/components/lib/key-not-read.ts";
import { WorkingSaid, type WorkingState } from "@clauseo/components/clauseo/working-line.tsx";
import { checkingLine, checkingStatus } from "@clauseo/components/clauseo/first-launch/install.tsx";
import { papersPlan } from "@clauseo/components/clauseo/first-launch/plan-cards.ts";
import { toHostError, type HostTransport } from "../../transport/host-transport.ts";
import type { FolderRefId } from "../../transport/protocol.ts";
import { useOnline } from "../../transport/online.ts";
import {
  PLANS,
  isReady,
  isSignedIn,
  planLocked,
  type AgentSetup,
  type SetupState,
  type SetupStore,
} from "../../store/setup.ts";
import { signInChecking } from "../../store/sign-in-check.ts";
import type { Matters } from "../matters.ts";
import { hasBackslash } from "../folder-backslash.ts";
import { usedBy, warningOf, type HeldFolder } from "../first-folder-check.ts";
import type { HeldPick } from "../locate-held.ts";
import type { Refused } from "../new-matter.tsx";
import { usePickWait } from "../picker-wait.ts";
import { markButton, markWelcome } from "../../start-marks.ts";
import { IDS, NAME, planOf } from "./acts.ts";
import { readyPlan, toolsView } from "./views.ts";
import { browserNote, footActs, planFoot } from "./welcome-foot.tsx";
import { TrainingRow, TrainingPanel } from "@clauseo/components/clauseo/first-launch/training.tsx";
import { keepTrainingOff, openTraining, useTrainingOff } from "./training-off.ts";
import { Permissions } from "./permissions.tsx";
import { permissionsHostOf } from "./permissions-host.ts";
import { useKeychain } from "./keychain-state.ts";
import { keepMarks, readMarks, stepOf, subscribeMarks } from "./first-start-step.ts";
import { makeSample } from "./sample.ts";

/** U2's new matter form in place, and a refused folder's words: New matter's chunk (new-matter.tsx), loaded as the
 * first screen needs them. */
/** Skills and tools' chunk, with its cards' sheet (first-extras-sheet.ts): asked for as Plan shows, so the step never
 * comes in blank or unstyled. */
const loadExtras = () =>
  Promise.all([late(import("./first-extras.tsx")), loadExtrasSheet()]).then(([m]) => m);
const FirstExtras = lazy(loadExtras);
const loadNewMatter = () => late(import("../new-matter.tsx"));
const FirstMatter = lazy(() => loadNewMatter().then((m) => ({ default: m.FirstMatter })));
const RefusedLine = lazy(() => loadNewMatter().then((m) => ({ default: m.RefusedLine })));
const RefusedOpen = lazy(() => loadNewMatter().then((m) => ({ default: m.RefusedOpen })));
/** The step for a folder Claude can't start in (FR30): Locate's (locate-warning.tsx), loaded when a pick needs it. */
const BackslashStep = lazy(() =>
  late(import("../locate-warning.tsx")).then((m) => ({ default: m.LocateWarning })),
);
/** The step for a folder New matter would warn about (first-folder-step.tsx), loaded when a pick needs it. */
const FolderStep = lazy(() =>
  late(import("../first-folder-step.tsx")).then((m) => ({ default: m.FirstFolderStep })),
);

/** Which plans of each work, under its name on its card: Claude from Pro, ChatGPT's Free plan too (Rohan tried a free
 * account through every step, 2026-12-01). */
const WHAT = {
  claude: "Claude Pro or Max. Max suits daily work.",
  chatgpt: "Any ChatGPT plan, Free included.",
} as const;

/** The folder's own name, the last part of how it reads: on macOS and Linux a backslash is part of a name, never a
 * separator. */
const folderName = (display: string, platform: Platform) =>
  display
    .split(platform === "windows" ? /[\\/]/ : "/")
    .filter((p) => p !== "")
    .pop() ?? display;

/** Whether the plan's sign-in state is a saved key the keychain didn't give, of either kind. */
const keyUnreadable = (setup: AgentSetup | undefined): boolean => {
  const signIn = setup?.signIn;
  return typeof signIn === "object" && isKeyNotRead(signIn.failed?.code);
};

/** Whether the plan can answer: installed here or by the firm, and signed in. */
const answers = (setup: AgentSetup | undefined): boolean =>
  (isReady(setup?.install) || setup?.install === "managed") && isSignedIn(setup?.signIn);

/** Why the sample wasn't made, in words the lawyer can act on: access to the Documents folder, naming the step's own
 * row above only while it is drawn with its Allow (`documentsRow`; no row on Linux, nor once nothing needs the lawyer); no place
 * for new matters, where their own folder still works; else the host's own words for its code. */
function sampleRefusal(lang: Lang, code: string, documentsRow: boolean): string {
  if (code === "matter.folder_unreadable" || code === "matter.folder_permission")
    return documentsRow
      ? fl(
          lang,
          "Clauseo couldn't make the sample matter: it isn't allowed into the folder where new matters go. Allow access to the Documents folder above, then try again.",
        )
      : fl(
          lang,
          "Clauseo couldn't make the sample matter: it isn't allowed into the folder where new matters go.",
        );
  if (code === "command.invalid" || code === "matter.folder_is_matter")
    return fl(
      lang,
      "Clauseo couldn't make the sample matter: there's no free folder for it where new matters go. Open a matter folder instead.",
    );
  return `${fl(lang, "Clauseo couldn't make the sample matter.")} ${errorWords(lang, code)}`;
}

/** A row without its note: the card says the note under the row instead. */
function unnoted(row: WorkingState | null): WorkingState | null {
  if (row?.kind !== "wait" || row.note === undefined) return row;
  const { note: _note, ...rest } = row;
  return rest;
}

/** The first screen: the step the lawyer is at, its acts, and the counts' switch on Welcome. A folder chosen opens
 * it at once (the room opens the moment it is made); a new matter takes U2's form, in place. */
export function FirstScreen({
  store,
  matters,
  transport,
  state,
  back = false,
}: {
  store: SetupStore;
  matters: Matters;
  transport: HostTransport;
  state: SetupState;
  /** Home brought the lawyer back to the step (first-start-hold.ts): its heading takes the focus, as a new step's does. */
  back?: boolean;
}) {
  const { lang, platform } = useDisplay();
  const online = useOnline();
  const keychain = useKeychain(transport);
  const marks = useSyncExternalStore(subscribeMarks, readMarks, readMarks);
  const trainingOff = useTrainingOff();
  const step = stepOf(marks);
  // a step that came in place of another takes the focus on its heading (first-steps.tsx); the first one shown waits
  // for the lawyer, as a page does, unless Home brought the lawyer back to it
  const [shownStep, setShownStep] = useState(step);
  const [moved, setMoved] = useState(back);
  if (shownStep !== step) {
    setShownStep(step);
    setMoved(true);
  }
  // desktop says nothing of either plan until the saved keys' first load is over, up to 10 s while a keychain prompt
  // waits (setup/start.rs: the pump that publishes the installs and sign-ins starts after wait_for_keys, for both plans
  // at once), and the screen stood empty: until then, once setup_info has come, each plan shows the sign-in check's
  // existing line with its Sign in busy. No platform sends no setup_info, so it never shows there
  const unheard =
    state.keys !== null &&
    PLANS.every(
      (id) => state.agents[id]?.install === undefined && state.agents[id]?.signIn === undefined,
    );
  const plans: PlanCard[] = PLANS.map((agent) => {
    const plan = planOf(agent);
    const name = NAME[plan];
    const setup = state.agents[agent];
    const pending = unheard && !planLocked(state.locked, agent);
    // a row's note (an unreadable key's) goes under the row, in the card's own slot, not in it
    const foot = pending
      ? {
          line: checkingLine(lang, name, IDS.install),
          offer: null,
          status: checkingStatus(lang, name, IDS.install),
        }
      : planFoot(
          lang,
          agent,
          name,
          setup,
          state,
          online,
          { ...footActs(store, agent, state), keychain: keychain ?? undefined },
          IDS.install,
          platform,
        );
    const row = foot.line;
    const install = unnoted(row);
    const own = row?.kind === "wait" ? (row.note ?? null) : null;
    const unreadable = keyUnreadable(setup);
    return {
      key: agent,
      plan,
      name,
      what: fl(lang, WHAT[plan]),
      tag: plan === "chatgpt" ? fl(lang, "Free to try") : null,
      offer: foot.offer,
      install,
      status: foot.status,
      note: browserNote(lang, agent, install, setup) ?? own,
      // an unreadable key's row is a group named by its visible words, the key's line (and a refusal's after it)
      label: unreadable && row?.kind === "wait" ? (row.said ?? row.words) : null,
      // ready here, or installed and signed in wherever that happened (D-012); never while its saved key is
      // unreadable, nor while its sign-in check runs (sign-in-check.ts)
      ready: !unreadable && (setup?.readyHere === true || answers(setup)),
      connected: !unreadable && !signInChecking(setup) && answers(setup),
    };
  });
  // the document tools, under the cards: their size before, their download after a plan is ready
  const tools = toolsView(state, online);
  const retryThrough = readyPlan(state);
  const [form, setForm] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);
  // the folder picked is being made a matter: "Opening the folder…", and the ways wait (a second press does nothing)
  // until the host answers
  const [making, setMaking] = useState(false);
  // the sample is being made: "Making the sample matter…", the ways waiting the same
  const [sampling, setSampling] = useState(false);
  // the host refused the sample: its own line, with no folder to choose again
  const [sampleFailed, setSampleFailed] = useState<string | null>(null);
  // the permissions step draws its Documents row with an Allow to press: the sample's refusal may point at it
  const [documentsRow, setDocumentsRow] = useState(false);
  // a folder picked whose path has a backslash, held for its step (FR30): Choose another folder, or Open anyway
  const [held, setHeld] = useState<HeldPick | null>(null);
  // a folder picked on a network drive or a drive without file permissions, held for its step
  const [warned, setWarned] = useState<HeldFolder | null>(null);
  const makingNow = useRef(false);
  const wait = usePickWait();
  // what macOS or Windows needs answered before the first matter (issue 5), read once as the screen opens
  const [permissions] = useState(() => permissionsHostOf(transport));
  useEffect(() => store.count({ onboarding_step: { step: "welcome_shown" } }), [store]);
  useEffect(() => {
    if (step === "plan" || step === "extras") void loadExtras().catch(() => {});
  }, [step]);
  // the start-up's marks (start-marks.ts): the screen's first commit, then its primary button, which sends them all
  useLayoutEffect(markWelcome, []);
  const startMark = (button: HTMLButtonElement | null) =>
    markButton(button, transport.pageMarks?.bind(transport));
  const openFolder = async () => {
    if (makingNow.current) return;
    setRefused(null);
    setSampleFailed(null);
    const picked = await wait.track(() => matters.pickFolder());
    if (picked === null || makingNow.current) return;
    if (hasBackslash(picked.display, platform)) {
      // Locate's step first; its Open anyway asks the drive check too, a drive's step then, else the folder is made
      setHeld({ display: picked.display, again: openFolder, anyway: () => checkThenMake(picked) });
      return;
    }
    await checkThenMake(picked);
  };
  /** The drive check, then the folder: a network drive or a drive without permissions holds the pick for its step,
   * else the folder made. The ways wait meanwhile, "Opening the folder…" under them, and a second press does
   * nothing. */
  const checkThenMake = async (picked: { folder: FolderRefId; display: string }) => {
    if (makingNow.current) return;
    makingNow.current = true;
    setMaking(true);
    const kind = await warningOf(matters, picked.folder);
    makingNow.current = false;
    setMaking(false);
    if (kind !== null) {
      setWarned({ display: picked.display, kind, again: openFolder, anyway: () => make(picked) });
      return;
    }
    await make(picked);
  };
  /** The folder picked made a matter. */
  const make = async (picked: { folder: FolderRefId; display: string }) => {
    if (makingNow.current) return;
    store.firstAct("folder_chosen");
    makingNow.current = true;
    setMaking(true);
    try {
      // made, or a matter on the list that already uses the folder (MatterCreated naming it): the room opens it, its
      // name as it was
      await matters.create(folderName(picked.display, platform), {
        existing_folder: { folder: picked.folder },
      });
    } catch (thrown) {
      const { code, matter } = toHostError(thrown);
      // a matter on the list already uses the folder (matter.folder_is_matter, naming it): the lawyer asked to open
      // that folder's matter, so it opens, nothing made or renamed
      const used = await usedBy(matters, { code, matter });
      if (used !== null) matters.open(used);
      else setRefused({ code, path: picked.display, ...(matter === undefined ? {} : { matter }) });
    } finally {
      makingNow.current = false;
      setMaking(false);
    }
  };
  /** The sample matter, made a new matter of the lawyer's own in the default location (sample.ts). */
  const trySample = async () => {
    if (makingNow.current) return;
    setRefused(null);
    setSampleFailed(null);
    store.firstAct("sample_opened");
    makingNow.current = true;
    setSampling(true);
    try {
      await makeSample(matters);
    } catch (thrown) {
      setSampleFailed(toHostError(thrown).code);
    } finally {
      makingNow.current = false;
      setSampling(false);
    }
  };
  const scratch = matters.view().matters.find((m) => m.kind === "scratch");
  // each plan's live region, mounted on every step as the downloads run on through them, so each state change is said
  // once, in place; the bytes on the line are seen, not read at every tick (the composer's region does the same)
  const said = plans.map((plan) => (
    <span
      key={plan.key}
      className="sr-only"
      role="status"
      data-testid="install-said"
      data-agent={plan.key}
    >
      {plan.install !== null && <WorkingSaid state={plan.install} />}
    </span>
  ));
  if (step === "welcome")
    return (
      <div className="fl-screen fs-shell" data-testid="first-screen">
        {said}
        <FirstWelcome
          onStart={() => keepMarks({ ...marks, welcomed: true })}
          startRef={startMark}
          focus={moved}
          counts={
            <Counts
              {...state.counts}
              onChange={store.setCounts}
              onWhatsSent={
                transport.openSettings === undefined
                  ? undefined
                  : // what the anonymous counts include: Settings opens at Privacy (D-003)
                    () => void transport.openSettings?.call(transport, "privacy").catch(() => {})
              }
              testId={IDS.counts}
            />
          }
        />
      </div>
    );
  // keeping client work out of training: a row for each connected plan, once one is
  const connected = plans.filter((plan) => plan.connected);
  if (step === "plan")
    return (
      <div className="fl-screen fs-shell" data-testid="first-screen">
        {said}
        <FirstPlans
          plans={plans}
          tools={
            tools === null ? null : (
              <ToolsLine
                view={tools}
                onRetry={
                  retryThrough === null
                    ? undefined
                    : () => store.command({ retry_agent_install: { agent: retryThrough } })
                }
              />
            )
          }
          training={
            connected.length === 0 ? null : (
              <TrainingPanel
                rows={connected.map(({ plan }) => (
                  <TrainingRow
                    key={plan}
                    plan={plan}
                    off={trainingOff[plan]}
                    onOff={(off) => keepTrainingOff(plan, off)}
                    onOpen={() => openTraining(transport, plan)}
                  />
                ))}
              />
            )
          }
          papers={
            <p className="room-line">
              {/* every plan with a card: the one plan alone, else both, though one is picked or connected */}
              <DocumentsLine name={papersPlan(plans)} />
            </p>
          }
          onContinue={() => {
            if (plans.some((plan) => plan.connected)) keepMarks({ ...marks, connected: true });
          }}
          continueRef={startMark}
          focus={moved}
          wait={
            // nothing to connect: the host says the firm's policy locks every plan, or offline with nothing connected
            PLANS.every((agent) => planLocked(state.locked, agent))
              ? fl(
                  lang,
                  "Your firm's settings leave no plan for Clauseo to connect. Ask your IT team to turn on Claude or ChatGPT for Clauseo.",
                )
              : !online
                ? fl(
                    lang,
                    "This computer is offline, so no plan can be connected yet. Once it's back online, sign in to a plan and press Continue.",
                  )
                : fl(lang, "Connect one plan to go on.")
          }
        />
      </div>
    );
  if (step === "extras")
    return (
      <div className="fl-screen fs-shell" data-testid="first-screen">
        {said}
        <Suspense fallback={null}>
          <FirstExtras
            transport={transport}
            onContinue={() => keepMarks({ ...marks, extras: true })}
            onBack={() => keepMarks({ ...marks, connected: false })}
            continueRef={startMark}
            focus={moved}
          />
        </Suspense>
      </div>
    );
  return (
    <div className="fl-screen fs-shell" data-testid="first-screen">
      {said}
      {held !== null && (
        <Suspense fallback={null}>
          <BackslashStep
            held={held}
            onClose={() => setHeld(null)}
            anyway="Open anyway"
            testId="first-backslash"
          />
        </Suspense>
      )}
      {warned !== null && (
        <Suspense fallback={null}>
          <FolderStep held={warned} onClose={() => setWarned(null)} />
        </Suspense>
      )}
      <FirstMatterStep
        ahead={
          <Permissions
            host={permissions}
            platform={platform}
            onOtherFolder={() => void openFolder()}
            onSettings={() => void transport.openPrivacySettings().catch(() => {})}
            onDocumentsRow={setDocumentsRow}
          />
        }
        {...(form
          ? {
              form: (
                <Suspense fallback={null}>
                  <FirstMatter
                    matters={matters}
                    onAct={() => store.firstAct("new_matter")}
                    onBack={() => setForm(false)}
                  />
                </Suspense>
              ),
            }
          : {})}
        onFolder={() => void openFolder()}
        onSample={() => void trySample()}
        onQuick={
          scratch === undefined
            ? null
            : () => {
                // ends first start: the scratch matter from the rail alone doesn't (first-start-hold.ts)
                keepMarks({ ...marks, done: true });
                matters.open(scratch.matter);
              }
        }
        onNewMatter={() => {
          setRefused(null);
          setForm(true);
        }}
        opening={wait.opening}
        making={making}
        sampling={sampling}
        error={
          sampleFailed !== null ? (
            <span data-testid="sample-failed">
              {sampleRefusal(lang, sampleFailed, documentsRow)}
            </span>
          ) : refused === null ? null : (
            <Suspense fallback={null}>
              <RefusedLine matters={matters} refused={refused} />
            </Suspense>
          )
        }
        errorAction={
          refused === null ? null : (
            <Suspense fallback={null}>
              <RefusedOpen matters={matters} refused={refused} />
            </Suspense>
          )
        }
        folderRef={startMark}
        focus={moved}
        onBack={() => keepMarks({ ...marks, extras: false })}
      />
    </div>
  );
}
