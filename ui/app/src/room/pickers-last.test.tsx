// @vitest-environment happy-dom
// Each plan's model and effort last picked (plan-default.ts's lastPicks), in the real room over FakeTransport: a new
// conversation starts on the last pick for its plan, from a draft or an open conversation, in any matter, and sends it
// with create_thread; Claude and ChatGPT keep their own; the matter's own remembered picks still come first; and a last
// pick the plan no longer offers gives way to what a new session starts on. The model menus themselves:
// pickers-room.test.tsx.
import { afterEach, expect, test } from "vitest";
import { header, reset } from "../testing/stream-script.ts";
import type { AgentModels, ConfigOption, MatterSummary, ThreadId } from "../transport/protocol.ts";
import { fakeNext } from "./fake-next.ts";
import type { AgentSummary } from "./host-next.ts";
import { LAST_PICKS_KEY } from "./plan-default.ts";
import { defaultOutcome, mountRoom, THE_MATTER, type Harness } from "./thread/harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  localStorage.removeItem(LAST_PICKS_KEY);
});

const MADE: ThreadId = "00000000-0000-7000-8000-0000000000ab";
const level = (id: string) => ({ id, name: id[0]!.toUpperCase() + id.slice(1) });
const LMH = ["low", "medium", "high"].map(level);

/** Claude's models: Opus (where a new session starts, at High) and Sonnet take efforts, Haiku none. */
const MODELS: AgentModels = {
  model_option: "model",
  effort_option: "effort",
  current_model: "opus",
  current_effort: "high",
  models: [
    { id: "opus", name: "Opus", efforts: LMH, default_effort: "medium" },
    {
      id: "sonnet",
      name: "Sonnet",
      efforts: [level("low"), level("medium")],
      default_effort: "medium",
    },
    { id: "haiku", name: "Haiku", efforts: [] },
  ],
};

/** ChatGPT's, its effort under its own key. */
const CODEX_MODELS: AgentModels = {
  model_option: "model",
  effort_option: "reasoning_effort",
  current_model: "gpt-6.2-sol",
  current_effort: "medium",
  models: [
    { id: "gpt-6.2-sol", name: "gpt-6.2-sol", efforts: LMH, default_effort: "medium" },
    { id: "gpt-6-luna", name: "gpt-6-luna", efforts: LMH, default_effort: "low" },
  ],
};

/** A Claude session's model option, at Opus, as its header holds it. */
const MODEL = {
  id: "model",
  name: "Model",
  category: "model",
  kind: {
    select: {
      current_value: "opus",
      options: MODELS.models.map((m) => ({ value: m.id, name: m.name })),
    },
  },
} as ConfigOption;

const claude: AgentSummary = { id: "claude-acp", kind: "claude", models: MODELS };
const codex: AgentSummary = { id: "codex-acp", kind: "codex", models: CODEX_MODELS };
const withAgents = (agents: AgentSummary[]) =>
  fakeNext({ matters: () => [], agents, parts: ["agents"] });

const making = (command: Parameters<typeof defaultOutcome>[0]) =>
  command.create_thread !== undefined
    ? { thread_created: { thread: MADE } }
    : defaultOutcome(command);

const trigger = (id: string) => h!.one(`pick-${id}`) as HTMLButtonElement | null;
const said = (id: string) => trigger(id)?.textContent?.trim() ?? null;
const item = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find((i) =>
    i.textContent?.startsWith(name),
  ) ?? null;

/** Picks `name` from the menu `id`, as the lawyer does. */
async function pick(id: string, name: string) {
  await h!.click(trigger(id));
  await h!.settle();
  await h!.click(item(name));
  await h!.settle();
}

/** Asks a question from the composer, as Enter does. */
async function ask(text: string) {
  await h!.type(text);
  await h!.key({ key: "Enter", keyCode: 13 });
  await h!.settle();
}

/** A new conversation in a room with `agents`, in `matter`. */
const draft = async (agents: AgentSummary[], matter: MatterSummary = THE_MATTER) =>
  mountRoom({ matters: [matter], threads: [], next: withAgents(agents), dispatch: making });

/** Shows ChatGPT in a draft offering both plans. */
async function toChatGpt() {
  await h!.click(h!.host.querySelector(".room-status-seg button:nth-of-type(2)"));
  await h!.settle();
}

test("a new conversation starts on the model and effort last picked for its plan, and sends them", async () => {
  h = await draft([claude]);
  expect(said("model")).toBe("Opus");
  await pick("model", "Sonnet");
  await h.unmount();
  // another matter, another day: the last pick, not where a new session starts
  h = await draft([claude], { ...THE_MATTER, matter: "m-other", name: "Other" });
  expect(said("model")).toBe("Sonnet");
  expect(said("effort")).toBe("Medium");
  await ask("What does clause nine say about notice?");
  expect(h.sent("create_thread")).toEqual([
    { matter: "m-other", agent: "claude-acp", config: { model: "sonnet", effort: "medium" } },
  ]);
});

test("a pick in an open conversation counts too, and Claude and ChatGPT each keep their own", async () => {
  // a Claude conversation: Haiku for its next message
  h = await mountRoom({ next: withAgents([claude, codex]) });
  h.deliver([reset([], { header: { ...header("idle").header!, config_options: [MODEL] } })]);
  await h.settle();
  await pick("model", "Haiku");
  await h.unmount();
  h = await draft([claude, codex]);
  expect(said("model")).toBe("Haiku");
  expect(trigger("effort")).toBeNull();
  // ChatGPT has none kept: where its new session starts
  await toChatGpt();
  expect(said("model")).toBe("gpt-6.2-sol");
  await pick("model", "gpt-6-luna");
  await h.unmount();
  h = await draft([claude, codex]);
  expect(said("model")).toBe("Haiku");
  await toChatGpt();
  expect(said("model")).toBe("gpt-6-luna");
  expect(said("reasoning_effort")).toBe("Medium");
});

test("the matter's own remembered picks come first, and the host applies them itself", async () => {
  h = await draft([claude]);
  await pick("model", "Haiku");
  await h.unmount();
  const remembered: MatterSummary = {
    ...THE_MATTER,
    agent_prefs: { claude: { model: "sonnet", effort: "low" } },
  };
  h = await draft([claude], remembered);
  expect(said("model")).toBe("Sonnet");
  expect(said("effort")).toBe("Low");
  await ask("Summarise the indemnity clause");
  expect(h.sent("create_thread")).toEqual([{ matter: THE_MATTER.matter, agent: "claude-acp" }]);
});

test("a last pick the plan no longer offers gives way to where a new session starts, with nothing said", async () => {
  localStorage.setItem(LAST_PICKS_KEY, JSON.stringify({ claude: { model: "gone", effort: "x" } }));
  h = await draft([claude]);
  expect(said("model")).toBe("Opus");
  expect(said("effort")).toBe("High");
  expect(h.host.querySelector(".room-status")?.textContent ?? "").not.toContain("gone");
});

test("an effort changed alone in a new conversation keeps the plan's last model, and both go", async () => {
  localStorage.setItem(
    LAST_PICKS_KEY,
    JSON.stringify({ claude: { model: "sonnet", effort: "medium" } }),
  );
  h = await draft([claude]);
  expect(said("model")).toBe("Sonnet");
  await pick("effort", "Low");
  expect(said("model")).toBe("Sonnet");
  expect(said("effort")).toBe("Low");
  await ask("What does clause nine say about notice?");
  expect(h.sent("create_thread")).toEqual([
    { matter: THE_MATTER.matter, agent: "claude-acp", config: { model: "sonnet", effort: "low" } },
  ]);
});

test("a model changed alone in a new conversation takes its effort over the last one, and both go", async () => {
  localStorage.setItem(
    LAST_PICKS_KEY,
    JSON.stringify({ claude: { model: "sonnet", effort: "low" } }),
  );
  h = await draft([claude]);
  await pick("model", "Opus");
  // Opus takes the Low shown: kept
  expect(said("model")).toBe("Opus");
  expect(said("effort")).toBe("Low");
  await ask("Then the indemnity");
  expect(h.sent("create_thread")).toEqual([
    { matter: THE_MATTER.matter, agent: "claude-acp", config: { model: "opus", effort: "low" } },
  ]);
});
