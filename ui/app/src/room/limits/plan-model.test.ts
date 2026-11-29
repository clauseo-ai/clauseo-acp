// The plan's words by the share used (HANDOFF item 13's thresholds), the share left rounded down, each freshness's
// look, when the composer warns (the 5-hour window from 75% used, the weekly from 90%, or the agent's own warning
// under 75%), and the meter's amber from 75% and red from 95%.
import { lim } from "@clauseo/components/lib/words-limits.ts";
import { clock } from "@clauseo/components/lib/words.ts";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type {
  AgentLimitsView,
  Freshness,
  LimitMeter,
  LimitWindowView,
  MeterTone,
  SignIn,
} from "../../transport/protocol.ts";
import {
  bandOf,
  forgetShownResets,
  levelOf,
  lookOf,
  meterLine,
  nameOnlyLine,
  planLine,
  planNamedBy,
  shareLeft,
  warningKey,
} from "./plan-model.ts";
import { limThread } from "@clauseo/components/lib/words-limits-thread.ts";
import { warningWords } from "../thread/warning-words.ts";

const NOW = Date.UTC(2026, 10, 3, 17, 0); // a fixed instant; fixture times derive from NOW
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  forgetShownResets();
});
afterEach(() => {
  vi.useRealTimers();
});

const MIDNIGHT = NOW - 17 * 3_600_000; // the start of NOW's day
const today = (h: number, m: number) => MIDNIGHT + h * 3_600_000 + m * 60_000;
const RESET = today(18, 10);

/** The host's tone for a share, as `limits` gives it without an agent's warning. */
const toneOf = (used: number): MeterTone =>
  used >= 100 ? "at_limit" : used >= 75 ? "near" : "neutral";

const meter = (used: number, over: Partial<LimitMeter> = {}): LimitMeter => ({
  tone: toneOf(used),
  used_percent: used,
  window_label: "5-hour limit",
  resets_at: RESET,
  ...over,
});

const row = (used: number | undefined, over: Partial<LimitWindowView> = {}): LimitWindowView => ({
  id: "five_hour",
  kind: "session",
  label: "5-hour limit",
  ...(used === undefined ? {} : { used_percent: used }),
  tone: toneOf(used ?? 0),
  resets_at: RESET,
  freshness: "fresh",
  ...over,
});

const entry = (used: number, over: Partial<AgentLimitsView> = {}): AgentLimitsView => ({
  plan: "Claude Max",
  billing: "plan",
  meter: meter(used),
  windows: [row(used)],
  at_limit_text: "",
  freshness: "fresh",
  checked_at: NOW,
  ...over,
});

describe("the toolbar's line by the share used", () => {
  test.each([
    [0, "plenty", "Plenty left."],
    [49.9, "plenty", "Plenty left."],
    [50, "half", "Under half left."],
    [74.9, "half", "Under half left."],
    [75, "close", "Close to the limit."],
    [99.9, "close", "Close to the limit."],
  ] as const)("%s%% used: %s", (used, band, key) => {
    expect(bandOf(meter(used))).toBe(band);
    expect(meterLine("en", meter(used), NOW)).toEqual({
      status: lim("en", key),
      reset: "Resets at 6:10 pm.",
    });
  });

  test("the reset on another day names its day before its time, never 'the Friday 3:31 am reset'", () => {
    const tomorrow = RESET + 86_400_000;
    const day = new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(tomorrow);
    expect(meterLine("en", meter(30, { resets_at: tomorrow }), NOW)).toEqual({
      status: "Plenty left.",
      reset: `Resets ${day} at 6:10 pm.`,
    });
    expect(meterLine("en", meter(30, { resets_at: tomorrow }), NOW).reset).not.toMatch(
      /the .* reset/,
    );
    // no reset given: the band's words alone
    const { resets_at: _, ...bare } = meter(30);
    expect(meterLine("en", bare, NOW)).toEqual({ status: "Plenty left.", reset: "" });
  });

  test("100% used: the at-limit words, today's time, another day's, and no reset", () => {
    const line = (m: Parameters<typeof meterLine>[1], lang: "en" | "hi" = "en") =>
      meterLine(lang, m, NOW).status;
    expect(meterLine("en", meter(100), NOW)).toEqual({
      status: "Limit reached until 6:10 pm",
      reset: "",
    });
    const tomorrow = RESET + 86_400_000;
    const day = new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(tomorrow);
    expect(line(meter(100, { resets_at: tomorrow }))).toBe(`Limit reached until ${day} 6:10 pm`);
    const { resets_at: _, ...bare } = meter(100);
    expect(line(bare)).toBe("Limit reached");
    expect(line(bare, "hi")).toBe(lim("hi", "Limit reached"));
  });

  test("tone near under 75% (the agent warned) is close; tone at_limit is reached whatever the share", () => {
    expect(bandOf(meter(40, { tone: "near" }))).toBe("close");
    expect(bandOf(meter(60, { tone: "at_limit" }))).toBe("reached");
  });

  test("the share left is 100 minus used, rounded down", () => {
    expect(shareLeft(49.9)).toBe(50);
    expect(shareLeft(74.9)).toBe(25);
    expect(shareLeft(0.1)).toBe(99);
    expect(shareLeft(100)).toBe(0);
    expect(shareLeft(120)).toBe(0);
    const line = planLine("en", "claude", entry(74.9), NOW);
    expect(line?.valueText).toBe("25 percent of the plan left");
    expect(line?.left).toBe(0.25);
  });
});

describe("each freshness", () => {
  const looks: [Freshness, ReturnType<typeof lookOf>][] = [
    ["fresh", "figures"],
    ["stale", "stale"],
    ["loading", "loading"],
    ["unavailable", "none"],
    ["not_applicable", "payg"],
    ["missing_scope", "hidden"],
    ["live_only", "hidden"],
    ["from_a_newer_clauseo" as Freshness, "hidden"],
  ];
  test.each(looks)("%s: %s", (freshness, look) => {
    expect(lookOf(entry(30, { freshness }))).toBe(look);
  });

  test("fresh and stale keep their state's line; stale goes muted", () => {
    expect(planLine("en", "claude", entry(30), NOW)).toMatchObject({
      name: "Claude",
      status: "Plenty left.",
      reset: "Resets at 6:10 pm.",
      tone: "neutral",
      freshness: "fresh",
    });
    expect(planLine("en", "claude", entry(80, { freshness: "stale" }), NOW)).toMatchObject({
      status: "Close to the limit.",
      reset: "Resets at 6:10 pm.",
      look: "stale",
      state: "close",
      tone: "near",
    });
  });

  test("loading: the name, no meter and no line", () => {
    const { meter: _, ...loading } = entry(0, { freshness: "loading", windows: [] });
    expect(planLine("en", "codex", loading, NOW)).toEqual({
      name: "ChatGPT",
      left: 0,
      valueText: "",
      status: "",
      state: "plenty",
      look: "loading",
      freshness: "loading",
    });
  });

  test("unavailable: the name and Usage not shown right now, no figure", () => {
    const { meter: _, ...none } = entry(0, { freshness: "unavailable", windows: [] });
    expect(planLine("en", "claude", none, NOW)).toMatchObject({
      status: "Usage not shown right now",
      look: "none",
      valueText: "",
    });
  });

  test("pay as you go: its title, who bills for Anthropic, nothing for another provider, no figure", () => {
    const payg = (provider: AgentLimitsView["provider"]) => {
      const { meter: _, ...e } = entry(0, {
        billing: "pay_as_you_go",
        freshness: "not_applicable",
        windows: [],
        ...(provider === undefined ? {} : { provider }),
      });
      return e;
    };
    expect(planLine("en", "claude", payg("anthropic"), NOW)).toMatchObject({
      name: "Claude, pay as you go",
      status: "Billed to your Anthropic account",
      look: "bare",
      valueText: "",
    });
    expect(planLine("en", "codex", payg("open_ai"), NOW)).toMatchObject({
      name: "ChatGPT, pay as you go",
      status: "",
      look: "bare",
    });
    expect(planLine("hi", "claude", payg("anthropic"), NOW)?.name).toBe(
      lim("hi", "{name}, pay as you go", { name: "Claude" }),
    );
  });

  test("missing_scope and live_only have no line until QU.8's words", () => {
    expect(planLine("en", "claude", entry(30, { freshness: "missing_scope" }), NOW)).toBeNull();
    expect(planLine("en", "claude", entry(30, { freshness: "live_only" }), NOW)).toBeNull();
  });
});

describe("the warning before sending", () => {
  const weeklyRow = (used: number, over: Partial<LimitWindowView> = {}) =>
    row(used, { id: "seven_day", kind: "weekly", label: "Weekly limit", ...over });
  const words = (e: AgentLimitsView, name = "Claude") =>
    warningWords("en", warningKey(e), name, NOW);
  const PAUSE = "It resets at 6:10 pm. If it runs out mid-answer, the answer pauses until then.";

  test("the 5-hour window: none at 74%, from 75%, naming the share used and the reset", () => {
    expect(warningKey(entry(74))).toBe("");
    expect(warningKey(entry(74.9))).toBe("");
    expect(words(entry(75))).toEqual({
      lead: "You've used 75% of your 5-hour Claude limit.",
      until: { text: PAUSE, at: RESET },
    });
    expect(words(entry(78), "ChatGPT")?.lead).toBe("You've used 78% of your 5-hour ChatGPT limit.");
  });

  test("the weekly window: none at 89%, from 90%, its reset on another day", () => {
    const later = RESET + 2 * 24 * 3_600_000;
    const at = (used: number) =>
      entry(20, { windows: [row(20), weeklyRow(used, { resets_at: later })] });
    expect(warningKey(at(89))).toBe("");
    expect(warningKey(at(89.9))).toBe("");
    const said = words(at(92));
    expect(said?.lead).toBe("You've used 92% of your weekly Claude limit.");
    expect(said?.until?.text).toMatch(
      /^It resets on \S+ at 6:10 pm\. If it runs out mid-answer, the answer pauses until then\.$/,
    );
    expect(said?.until?.at).toBe(later);
  });

  test("both high: the one with less left; a tie names the 5-hour", () => {
    const both = (five: number, week: number) =>
      entry(five, { windows: [weeklyRow(week), row(five)] });
    expect(words(both(80, 93))?.lead).toBe("You've used 93% of your weekly Claude limit.");
    expect(words(both(97, 91))?.lead).toBe("You've used 97% of your 5-hour Claude limit.");
    expect(words(both(92, 92))?.lead).toBe("You've used 92% of your 5-hour Claude limit.");
  });

  test("the share used is the card's: 100 less the share left", () => {
    expect(words(entry(78.4))?.lead).toBe("You've used 79% of your 5-hour Claude limit.");
  });

  test("the agent's warning: tone near under 75%, the toolbar's words with the reset", () => {
    const warned = entry(40, { meter: meter(40, { tone: "near" }) });
    expect(words(warned)).toEqual({
      lead: "Close to the limit.",
      until: { text: PAUSE, at: RESET },
    });
  });

  test("never 100% below the limit: 99.5% used says 99%", () => {
    expect(words(entry(99.5))?.lead).toBe("You've used 99% of your 5-hour Claude limit.");
    expect(words(entry(99.99))?.lead).toBe("You've used 99% of your 5-hour Claude limit.");
  });

  test("without a reset the pause with no time; Hindi shows its English until it comes", () => {
    const { resets_at: _, ...bare } = row(97);
    expect(words(entry(97, { windows: [bare] }))).toEqual({
      lead: "You've used 97% of your 5-hour Claude limit.",
      until: { text: "If it runs out mid-answer, the answer pauses until it resets.", at: null },
    });
    expect(warningWords("hi", warningKey(entry(97)), "Claude", NOW)?.until?.text).toBe(
      limThread(
        "hi",
        "It resets at {time}. If it runs out mid-answer, the answer pauses until then.",
        {
          time: clock("hi", "6:10 pm"),
        },
      ),
    );
  });

  test("never close to a limit already reached: the meter at 100%, or the window at it", () => {
    expect(planLine("en", "claude", entry(100), NOW)?.status).toBe(
      lim("en", "Limit reached until {time}", { time: "6:10 pm" }),
    );
    expect(warningKey(entry(100))).toBe("");
    expect(warningKey(entry(120))).toBe("");
    // the meter on the weekly window at its limit, the session close: the toolbar says Limit reached, no warning
    const weekly = entry(100, {
      meter: meter(100, { window_label: "Weekly limit" }),
      windows: [row(97), weeklyRow(100)],
    });
    expect(warningKey(weekly)).toBe("");
    // the session window at 100% under a meter that isn't: still no "close to"
    expect(warningKey(entry(60, { windows: [row(100)] }))).toBe("");
  });

  test("never for an account billed by use", () => {
    expect(warningKey(entry(99, { billing: "pay_as_you_go" }))).toBe("");
  });
});

describe("the meter's colour as the plan runs short", () => {
  test.each([
    [74, undefined],
    [75, "amber"],
    [94, "amber"],
    // 93.9% used shows "6% left" (rounded down): amber; past 94% it shows "5% left": red, as the figure says
    [93.9, "amber"],
    [94.4, "red"],
    [94.5, "red"],
    [94.9, "red"],
    [95, "red"],
    [100, "red"],
  ] as const)("%s%% used: %s", (used, level) => {
    expect(levelOf(meter(used))).toBe(level);
    if (level === "red") expect(shareLeft(used)).toBeLessThanOrEqual(5);
    expect(planLine("en", "claude", entry(used), NOW)?.level).toBe(level);
  });

  test("the agent's own warning under 75% is amber, as the close band", () => {
    expect(levelOf(meter(40, { tone: "near" }))).toBe("amber");
  });
});

describe("the reset the line shows", () => {
  const status = (resets_at: number) =>
    planLine("en", "claude", entry(30, { meter: meter(30, { resets_at }) }), NOW)?.reset;

  test("two reads 100 ms apart across a minute's edge show the same minute", () => {
    const edge = today(18, 10) - 50; // 6:09:59.950 pm, then 6:10:00.050 pm
    expect(status(edge)).toBe("Resets at 6:09 pm.");
    expect(status(edge + 100)).toBe("Resets at 6:09 pm.");
  });

  test("a reset that moves five minutes shows the new time", () => {
    expect(status(RESET)).toBe("Resets at 6:10 pm.");
    expect(status(RESET + 5 * 60_000)).toBe("Resets at 6:15 pm.");
  });
});

describe("the header names the plan only while signed in", () => {
  const at = NOW;
  test("signed in by a plan login with its plan: named", () => {
    const signIn: SignIn = { signed_in: { method: "plan", plan: "Claude Max", source: "own", at } };
    expect(planNamedBy(signIn)).toBe(true);
  });
  test("signed in by a key or the firm's endpoint: named, with no plan of its own", () => {
    expect(planNamedBy({ signed_in: { method: "api_key", source: "own", at } })).toBe(true);
    expect(planNamedBy({ signed_in: { method: "firm", source: "reused", at } })).toBe(true);
  });
  test("signed in by a plan login whose plan is not named: still named, the limits' line stands", () => {
    expect(planNamedBy({ signed_in: { method: "plan", source: "own", at } })).toBe(true);
  });
  test("signed out, signing in, switching, failed, or nothing heard: not named", () => {
    const others: (SignIn | undefined)[] = [
      undefined,
      { signed_out: {} },
      { signed_out: { found: "none_found" } },
      "queued",
      { waiting: { since: at, nudge: false } },
      { device_code: { url: "https://x.test", code: "AB-1", expires_at: at } },
      { login_found: { from: "claude_code" } },
      { switching: { since: at, stuck: false } },
      { failed: { code: "signin.cancelled", at } },
    ];
    for (const signIn of others) expect(planNamedBy(signIn), JSON.stringify(signIn)).toBe(false);
  });
  test("the name alone: the agent's name, no meter, no status, no card", () => {
    expect(nameOnlyLine("claude", "not_applicable")).toEqual({
      name: "Claude",
      left: 0,
      valueText: "",
      status: "",
      state: "plenty",
      look: "bare",
      freshness: "not_applicable",
    });
    expect(nameOnlyLine("codex", "none").name).toBe("ChatGPT");
  });
});
