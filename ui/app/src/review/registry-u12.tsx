// U12's copy review entries (the usage limit), apart from registry.tsx to keep that file under the size limit: each
// string in the real room over FakeTransport, the plan's limits played on its channel as `limits_view_changed`: the
// toolbar's plan at each band, with and without a reset; its card opened (fresh, stale, none, pay as you go, and every
// window label the card knows, one of them past its reset); the composer's warning; the stop at the plan's limit (the
// 5-hour window, the weekly one, and a reset not given, with and without the stop's time); the composer while paused;
// and Settings' Plan and usage with its note in the side list. The paused rail's words are U2's entries (U2-07 to
// U2-09).
import type {
  AgentLimitsView,
  LimitMeter,
  LimitsView,
  LimitWindowView,
  MeterTone,
  ThreadStatus,
  ViewEntry,
} from "../transport/protocol.ts";
import { agentText, step, TURN, userMessage } from "../testing/stream-script.ts";
import type { Entry } from "./entry.ts";
import { threadHost, type ThreadState } from "./hosts.ts";
import { RoomClicking, RoomOver } from "./states.tsx";
import { SettingsOver } from "./states-settings.tsx";
import {
  limitThreadWords,
  limitWords,
  planCardWords,
  settingsWords,
  type WordsRef,
} from "./words.ts";

/** A local time, `days` from today. */
const atLocal = (days: number, h: number, m: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, m).getTime();
};
/** Today's reset, late enough to stay ahead of the reviewer's clock; another day's; the read at 4:29 pm. */
const RESET = atLocal(0, 23, 50);
export const LATER_RESET = atLocal(2, 9, 0);
const READ = atLocal(0, 16, 29);
const ASKED = atLocal(0, 16, 31);
const STOPPED = atLocal(0, 16, 52);

const QUESTION: ViewEntry = (() => {
  const asked = userMessage(5, 1, "Draft the reply to the bank's notice under clause nine.");
  return { user_message: { ...asked.user_message!, ts: ASKED } };
})();
const ANSWER = agentText(
  6,
  1,
  "The reply says the notice was served late, and asks the bank to withdraw it.",
);
const PARTIAL = agentText(6, 1, "The reply says the notice was served late, and");
const ENDED = step(9, { ts: atLocal(0, 16, 33) });

const toneOf = (used: number): MeterTone =>
  used >= 100 ? "at_limit" : used >= 75 ? "near" : "neutral";

export const row = (
  used: number | undefined,
  over: Partial<LimitWindowView> = {},
): LimitWindowView => ({
  id: "five_hour",
  kind: "session",
  label: "5-hour limit",
  ...(used === undefined ? {} : { used_percent: used }),
  tone: toneOf(used ?? 0),
  resets_at: RESET,
  freshness: "fresh",
  ...over,
});
export const weekly = (used: number) =>
  row(used, { id: "seven_day", kind: "weekly", label: "Weekly limit", resets_at: LATER_RESET });

/** The plan's meter at `used`, its reset given unless `resets` is null. */
const meter = (used: number, resets: number | null = RESET): LimitMeter => ({
  tone: toneOf(used),
  used_percent: used,
  window_label: "5-hour limit",
  ...(resets === null ? {} : { resets_at: resets }),
});

/** Claude Max's figures at `used` of the 5-hour window, the weekly one at 20%. */
export const figures = (used: number, over: Partial<AgentLimitsView> = {}): AgentLimitsView => ({
  plan: "Claude Max",
  billing: "plan",
  meter: meter(used),
  windows: [row(used), weekly(20)],
  at_limit_text: "",
  freshness: "fresh",
  checked_at: READ,
  ...over,
});
/** A ChatGPT Plus plan with a model's own limit beside Codex's: Spark's 5-hour and weekly windows. */
const MODEL_BUCKET = figures(62, {
  plan: "ChatGPT Plus",
  windows: [
    row(62),
    weekly(20),
    row(90, {
      id: "codex_spark:primary",
      kind: "model",
      label: "Spark 5-hour limit",
      model: "Spark",
      duration_mins: 300,
    }),
    row(95, {
      id: "codex_spark:secondary",
      kind: "model",
      label: "Spark weekly limit",
      model: "Spark",
      duration_mins: 10080,
      resets_at: LATER_RESET,
    }),
  ],
});
/** An entry with no figures. */
const bare = (over: Partial<AgentLimitsView>): AgentLimitsView => {
  const { meter: _, ...e } = figures(0, { windows: [], ...over });
  return e;
};
const NONE = bare({ freshness: "unavailable" });
export const PAYG = bare({
  freshness: "not_applicable",
  billing: "pay_as_you_go",
  provider: "anthropic",
});

/** Every label the card says in its own words, one past its reset (no share, no bar, its reset muted). The per-model
 * windows carry the model as the host names it: a Max plan's scoped Fable window, and the fixed Sonnet one (#236). */
const EVERY_WINDOW = figures(62, {
  windows: [
    row(62),
    weekly(20),
    row(41, {
      id: "seven_day_overage_included",
      kind: "model",
      label: "Fable weekly limit",
      model: "Fable",
      resets_at: LATER_RESET,
    }),
    row(12, {
      id: "seven_day_sonnet",
      kind: "model",
      label: "Sonnet weekly limit",
      model: "Sonnet",
      resets_at: LATER_RESET,
    }),
    row(5, {
      id: "seven_day_oauth_apps",
      kind: "weekly",
      label: "Weekly limit for connected apps",
      resets_at: LATER_RESET,
    }),
    row(30, { id: "monthly", kind: "other", label: "Monthly limit", resets_at: LATER_RESET }),
    row(undefined, {
      id: "usage",
      kind: "other",
      label: "Usage limit",
      freshness: "reset_passed",
      resets_at: atLocal(0, 0, 1),
    }),
  ],
});

/** The open conversation, its answer ended, with the plan's limits on the channel. */
const withPlan = (limits: LimitsView, over: Partial<ThreadState> = {}): ThreadState => ({
  entries: [QUESTION, ANSWER, ENDED],
  limits,
  ...over,
});

const toolbar = (id: string, words: WordsRef, claude: AgentLimitsView, wide = false): Entry => ({
  id,
  words,
  screen: "room/toolbar",
  // the reset's sentence shows where the toolbar has the room for it (shell.css): a wide Mac window
  ...(wide ? { width: 1512, height: 945 } : {}),
  render: () => <RoomOver host={() => threadHost(withPlan({ claude }))} />,
});

/** The plan's card, opened from the toolbar. */
const card = (
  id: string,
  words: WordsRef,
  screen: string,
  claude: AgentLimitsView,
  height = 700,
): Entry => ({
  id,
  words,
  screen,
  height,
  render: () => (
    <RoomClicking host={() => threadHost(withPlan({ claude }))} clicks={['[data-testid="plan"]']} />
  ),
});

/** The plan's card in a Codex conversation, opened from the toolbar: a ChatGPT plan's figures. */
const codexCard = (id: string, words: WordsRef, codex: AgentLimitsView, height = 700): Entry => ({
  id,
  words,
  screen: "limits/plan-card",
  height,
  render: () => (
    <RoomClicking
      host={() => threadHost(withPlan({ codex }, { agent: "codex-acp" }))}
      clicks={['[data-testid="plan"]']}
    />
  ),
});

export const warning = (id: string, words: WordsRef, claude: AgentLimitsView): Entry => ({
  id,
  words,
  screen: "limits/warning",
  render: () => <RoomOver host={() => threadHost(withPlan({ claude }))} />,
});

/** The stop at the plan's limit for `window`, at `ts` (none: the stop's time not known), the conversation paused
 * until `resets` (none: not given). */
const stopped = (
  window: string | undefined,
  resets: number | undefined,
  ts: number | undefined,
): ThreadState => {
  const entry: ViewEntry = {
    limit_stop: {
      order: 9,
      turn: TURN,
      reason: "plan_window",
      ...(window === undefined ? {} : { window }),
      ...(resets === undefined ? {} : { resets_at: resets }),
      ...(ts === undefined ? {} : { ts }),
    } as never,
  };
  const status: ThreadStatus = {
    paused_at_limit: resets === undefined ? {} : { resets_at: resets },
  };
  return { entries: [QUESTION, PARTIAL, entry], status, limits: { claude: figures(100) } };
};

const stop = (id: string, words: WordsRef, screen: string, state: ThreadState): Entry => ({
  id,
  words,
  screen,
  render: () => <RoomOver host={() => threadHost(state)} />,
});

/** The settings window at Plan and usage, 960 by 700 (DESIGN.md). */
export const usage = (id: string, words: WordsRef, limits: LimitsView): Entry => ({
  id,
  words,
  screen: "settings/usage",
  width: 960,
  height: 700,
  render: (lang) => <SettingsOver section="usage" lang={lang} limits={limits} />,
});

/** Claude with figures, ChatGPT with its own. */
export const BOTH: LimitsView = {
  claude: figures(62),
  codex: figures(30, { plan: "ChatGPT Plus", windows: [row(30), weekly(10)] }),
};

/** U12's entries, each id written as it is: an id never moves when an entry is added or taken out. */
export const U12: Entry[] = [
  // the toolbar's line at each band, with the reset and without one
  // U12-01 to U12-04, the band's words and the reset in one sentence, are retired for the band's words (U12-05,
  // U12-06, UC-1561) and the reset's own sentence (UC-1562, UC-1563), which a tight toolbar leaves out (29 Nov)
  toolbar("UC-1561", limitWords("Plenty left."), figures(30)),
  toolbar("UC-1562", limitWords("Resets at {time}."), figures(60), true),
  toolbar(
    "UC-1563",
    limitWords("Resets {day} at {time}."),
    figures(80, { meter: meter(80, LATER_RESET) }),
    true,
  ),
  toolbar("U12-05", limitWords("Under half left."), figures(60, { meter: meter(60, null) })),
  toolbar("U12-06", limitWords("Close to the limit."), figures(80, { meter: meter(80, null) })),
  toolbar("U12-07", limitWords("Usage not shown right now"), NONE),
  toolbar("U12-08", limitWords("{name}, pay as you go"), PAYG),
  toolbar("U12-09", limitWords("Billed to your Anthropic account"), PAYG),
  // the meter's value for a screen reader, and the plan's name as a button
  toolbar("U12-10", limitWords("{n} percent of the plan left"), figures(30)),
  toolbar("U12-11", limitWords("Show the plan's limits"), figures(30)),
  // the card, every label it knows, one window past its reset; U12-14 and U12-15, the fixed Opus and Sonnet labels,
  // are retired for U12-44's template (#236)
  card("U12-12", planCardWords("5-hour limit"), "limits/plan-card", EVERY_WINDOW, 900),
  card("U12-13", planCardWords("Weekly limit"), "limits/plan-card", EVERY_WINDOW, 900),
  card(
    "U12-16",
    planCardWords("Weekly limit for connected apps"),
    "limits/plan-card",
    EVERY_WINDOW,
    900,
  ),
  card("U12-17", planCardWords("Monthly limit"), "limits/plan-card", EVERY_WINDOW, 900),
  card("U12-18", planCardWords("Usage limit"), "limits/plan-card", EVERY_WINDOW, 900),
  card("U12-19", planCardWords("{n}% left"), "limits/plan-card", figures(62)),
  // stale: the figures muted
  card(
    "U12-20",
    planCardWords("As of {time}"),
    "limits/plan-stale",
    figures(62, { freshness: "stale" }),
  ),
  // none, with Try again
  card("U12-21", planCardWords("Usage isn't available right now."), "limits/plan-none", NONE),
  card(
    "U12-22",
    planCardWords(
      "Your {name} plan didn't send its limits this time. Asking still works as usual.",
    ),
    "limits/plan-none",
    NONE,
  ),
  card(
    "U12-23",
    planCardWords("Pay as you go, billed to your Anthropic account"),
    "limits/plan-payg",
    PAYG,
  ),
  // the composer's warning as it was until 24 Nov (no screen shows these now; the new words are UC-1170 onward,
  // registry-uc-plan-low.tsx): the 5-hour window at 96%, its reset today or another day
  warning("U12-24", limitThreadWords("Close to your 5-hour limit."), figures(96)),
  warning("U12-25", limitThreadWords("Long tasks may pause until {time}."), figures(96)),
  warning(
    "U12-26",
    limitThreadWords("Long tasks may pause until {day} {time}."),
    figures(96, { windows: [row(96, { resets_at: LATER_RESET }), weekly(20)] }),
  ),
  // the stop: the 5-hour window (hit), the weekly one, a reset not given (unknown); with the stop's time and without
  stop(
    "U12-27",
    limitThreadWords("{name} plan limit reached at {time}"),
    "limits/hit",
    stopped("five_hour", RESET, STOPPED),
  ),
  stop(
    "U12-28",
    limitThreadWords("{name} plan limit reached"),
    "limits/unknown",
    stopped(undefined, undefined, undefined),
  ),
  stop(
    "U12-29",
    limitThreadWords("The 5-hour limit. It resets at {time}."),
    "limits/hit",
    stopped("five_hour", RESET, STOPPED),
  ),
  stop(
    "U12-30",
    limitThreadWords("The 5-hour limit. It resets on {day} at {time}."),
    "limits/hit",
    stopped("five_hour", LATER_RESET, undefined),
  ),
  stop(
    "U12-31",
    limitThreadWords("The weekly limit. It resets at {time}."),
    "limits/weekly",
    stopped("seven_day", RESET, STOPPED),
  ),
  stop(
    "U12-32",
    limitThreadWords("The weekly limit. It resets on {day} at {time}."),
    "limits/weekly",
    stopped("seven_day", LATER_RESET, STOPPED),
  ),
  stop(
    "U12-33",
    limitThreadWords("Stopped here at {time}"),
    "limits/hit",
    stopped("five_hour", RESET, STOPPED),
  ),
  // stopped two days ago, its reset two days on
  stop(
    "U12-34",
    limitThreadWords("Stopped here on {day} at {time}"),
    "limits/hit",
    stopped("five_hour", LATER_RESET, atLocal(-2, 16, 52)),
  ),
  // the composer while paused, the stop's time known; without it, the toolbar's at-limit words (U2-07 to U2-09)
  stop(
    "U12-35",
    limitWords("Stopped at {time}, at the plan's limit"),
    "room/composer",
    stopped("five_hour", RESET, STOPPED),
  ),
  stop(
    "U12-36",
    limitWords("Stopped on {day} at {time}, at the plan's limit"),
    "room/composer",
    stopped("five_hour", LATER_RESET, atLocal(-2, 16, 52)),
  ),
  // Settings' Plan and usage, its note in the side list
  usage("U12-37", settingsWords("Plan and usage"), BOTH),
  // the side note as it was until 24 Nov (now UC-1175, UC-1176)
  usage("U12-38", settingsWords("{n}% of the 5-hour limit left"), BOTH),
  usage("U12-39", settingsWords("Pay as you go"), { claude: PAYG }),
  usage("U12-40", settingsWords("What each plan has left, and when it resets."), BOTH),
  usage("U12-41", settingsWords("Updated at {time}"), BOTH),
  usage(
    "U12-42",
    settingsWords("No limits to show. Each question is billed to the key's account."),
    {
      claude: PAYG,
    },
  ),
  // the stop's title on another day, stopped two days ago
  stop(
    "U12-43",
    limitThreadWords("{name} plan limit reached on {day} at {time}"),
    "limits/hit",
    stopped("five_hour", LATER_RESET, atLocal(-2, 16, 52)),
  ),
  // a per-model window's label, the model as the host names it: a Max plan's Fable row (#236)
  card("U12-44", planCardWords("{model} weekly limit"), "limits/plan-card", EVERY_WINDOW, 900),
  // Settings' Plan and usage never blank: a plan's first read running, and no plan set up
  usage("U12-45", settingsWords("Checking what's left…"), {
    claude: bare({ freshness: "loading" }),
  }),
  usage("U12-46", settingsWords("Set up Claude or ChatGPT to see what each plan has left."), {}),
  // a per-model 5-hour window: a ChatGPT plan's Spark bucket
  codexCard("U12-47", planCardWords("{model} 5-hour limit"), MODEL_BUCKET, 700),
];
