// Which plans first start's Plan step draws a card for, and so which the papers line under the cards names.
import type { PlanCard } from "./first-steps.tsx";

/** A plan has a card while it has something to show: a line, an offer, ready or connected. A plan with nothing (the
 * firm's policy keeps it off) has none. */
export const hasCard = (plan: PlanCard): boolean =>
  plan.install !== null || plan.offer !== null || plan.ready || plan.connected;

/** The plan the papers line names: the one plan with a card, else null, and the line names both. It names every plan
 * on screen, so a plan picked or connected beside the other's card never leaves that card's plan unnamed. */
export function papersPlan(plans: readonly PlanCard[]): string | null {
  const shown = plans.filter(hasCard);
  return shown.length === 1 ? (shown[0]?.name ?? null) : null;
}
