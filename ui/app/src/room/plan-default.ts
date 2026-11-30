// What a new conversation's default plan weighs beyond its matter (agent.ts's agentFor, D-014, D-043): which plans are
// signed in, from the setup store the first run keeps (store/setup.ts, one per transport, started by first-run.tsx), so
// the default follows a sign-in or sign-out as it happens; and the plan the lawyer last asked a question with, in any
// matter, kept in this computer's localStorage beside the display settings (display-store.ts's
// clauseo.display), seeded by the first sign-in while none is kept. The
// per-matter memory waits for the pickers' host prefs (UpdateMatter.agent_prefs); a matter's own threads stand for it.
// Beside it, each plan's model and effort the lawyer last picked, in any matter or conversation, by agent kind: a new
// conversation's draft starts from them where its matter remembers none for the plan (draftPicksOf).
import type { HostTransport } from "../transport/host-transport.ts";
import type { AgentId, AgentKind, ConfigPicks } from "../transport/protocol.ts";
import { isSignedIn, setupStoreOf, type SetupSource, type SetupState } from "../store/setup.ts";
import { hasSetup } from "./first-run/hold.ts";
import { canonicalAgent, kindOf } from "./agent.ts";

/** The plans signed in, by kind; null while no sign-in state has been heard. */
export type Signed = ReadonlySet<AgentKind> | null;

/** The localStorage key of the plan last asked with: an agent id. */
export const LAST_PLAN_KEY = "clauseo.last-plan";

type Store = Pick<Storage, "getItem" | "setItem">;

/** The page's localStorage, or null where it can't be reached (a sandboxed page, a test without it). */
const local = (): Store | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** The plan the lawyer last asked a question with, anywhere; null before the first. */
export function lastPlan(storage: Store | null = local()): AgentId | null {
  try {
    const id = storage?.getItem(LAST_PLAN_KEY) ?? null;
    return id === null || id === "" ? null : id;
  } catch {
    return null;
  }
}

/** Keeps `agent` as the plan last asked with. */
export function rememberPlan(agent: AgentId, storage: Store | null = local()): void {
  try {
    if (lastPlan(storage) !== agent) storage?.setItem(LAST_PLAN_KEY, agent);
  } catch {
    // only the next default reads it
  }
}

/** The localStorage key of each plan's model and effort last picked: picks under the agent's own option ids, by agent
 * kind, as JSON. */
export const LAST_PICKS_KEY = "clauseo.last-picks";

type KindPicks = Partial<Record<AgentKind, ConfigPicks>>;

/** Each plan's last picks as kept; what can't be read as picks of strings counts as none. */
function keptPicks(storage: Store | null): KindPicks {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(LAST_PICKS_KEY) ?? "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const kept: Record<string, ConfigPicks> = {};
    for (const [kind, picks] of Object.entries(parsed)) {
      if (typeof picks !== "object" || picks === null || Array.isArray(picks)) continue;
      const values = Object.entries(picks).filter(
        (pick): pick is [string, string] => typeof pick[1] === "string",
      );
      if (values.length > 0) kept[kind] = Object.fromEntries(values);
    }
    return kept;
  } catch {
    return {};
  }
}

/** The model and effort the lawyer last picked for `kind`'s plan, anywhere; undefined before the first. */
export function lastPicks(
  kind: AgentKind,
  storage: Store | null = local(),
): ConfigPicks | undefined {
  return keptPicks(storage)[kind];
}

/** Keeps a pick of `kind`'s model or effort (a model's comes with the effort it takes, pickers.ts's modelPick) over
 * what was kept for it. */
export function rememberPicks(
  kind: AgentKind,
  picks: ConfigPicks,
  storage: Store | null = local(),
): void {
  try {
    const kept = keptPicks(storage);
    const next = { ...kept[kind], ...picks };
    if (JSON.stringify(next) === JSON.stringify(kept[kind])) return;
    storage?.setItem(LAST_PICKS_KEY, JSON.stringify({ ...kept, [kind]: next }));
  } catch {
    // only the next conversation's draft reads it
  }
}

/** The picks a new conversation (or a switch to `kind`'s plan) goes with: while its matter remembers none for the plan
 * (`agent_prefs`, which the host applies itself, under the draft's own), the last the lawyer picked for the plan
 * anywhere with the lawyer's own made there laid over them, so an effort changed alone keeps the last model; the draft
 * then shows and sends them as its own. A model the plan no longer offers is passed over where they are read
 * (pickers.ts's draftShown). */
export function draftPicksOf(
  kind: AgentKind,
  picked: ConfigPicks | undefined,
  remembered: ConfigPicks | undefined,
  storage: Store | null = local(),
): ConfigPicks | undefined {
  if (remembered !== undefined) return picked;
  const last = lastPicks(kind, storage);
  if (picked === undefined || last === undefined) return picked ?? last;
  return { ...last, ...picked };
}

/** The plans signed in, by kind; null while no sign-in state has been heard (a host without the setup wire, or
 * before its first word), when the default doesn't weigh sign-in. */
export function signedKinds(state: SetupState): Signed {
  const heard = Object.entries(state.agents).filter(([, a]) => a.signIn !== undefined);
  if (heard.length === 0) return null;
  const kinds = new Set<AgentKind>();
  for (const [id, a] of heard) {
    const kind = kindOf(id, []);
    if (kind !== undefined && isSignedIn(a.signIn)) kinds.add(kind);
  }
  return kinds;
}

/** The first sign-in seeds the plan last asked with, so a new install's first conversations go to
 * the plan the lawyer signed in to first: when none is kept yet and `next` adds exactly one kind
 * to `prev`, that kind's agent is kept. Two plans signed in at once say nothing of which came
 * first, so they keep nothing. Never over a kept one. */
export function seedLastPlan(prev: Signed, next: Signed, storage: Store | null = local()): void {
  if (next === null || lastPlan(storage) !== null) return;
  const added = [...next].filter((k) => prev === null || !prev.has(k));
  const [first] = added;
  if (added.length === 1 && first !== undefined) rememberPlan(canonicalAgent(first), storage);
}

const same = (a: Signed, b: Signed) =>
  a === b || (a !== null && b !== null && a.size === b.size && [...a].every((k) => b.has(k)));

/** The signed-in plans, as last heard: `signed`, null until a sign-in state is heard. */
export class SignedPlans {
  signed: Signed = null;

  /** Hears them where the transport carries the setup wire, calling `changed` after each new set (the first at once if
   * one is known). Returns the stop; a transport without the wire hears nothing. */
  watch(transport: HostTransport, changed: () => void): () => void {
    if (!hasSetup(transport)) return () => {};
    const store = setupStoreOf(transport as HostTransport & SetupSource);
    const read = () => {
      const next = signedKinds(store.state());
      if (same(next, this.signed)) return;
      seedLastPlan(this.signed, next);
      this.signed = next;
      changed();
    };
    read();
    return store.subscribe(read);
  }
}
