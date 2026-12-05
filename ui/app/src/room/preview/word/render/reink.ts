// A block kept across a reload (render/page.ts), inked again where the authors' inks moved, without building it again.
import type { Env } from "./build.ts";

/** A block kept across a reload, inked again where the authors' inks moved: its changes' marks and its margin bar,
 * by each change's key (data-c, data-cs), without building it again. */
export function reink(env: Env): (block: HTMLElement) => void {
  const at = new Map(env.doc.changes.map((c, i) => [c.key, i]));
  return (block) => inkAgain(block, env, at);
}

function inkAgain(block: HTMLElement, env: Env, at: ReadonlyMap<string, number>): void {
  const marks = block.matches("[data-c]") ? [block] : [];
  for (const el of [...marks, ...block.querySelectorAll<HTMLElement>("[data-c]")]) {
    const i = at.get(el.dataset["c"] ?? "");
    if (i !== undefined) el.dataset["a"] = String(env.ink(i));
  }
  const bars = block.matches("[data-cs]") ? [block] : [];
  for (const el of [...bars, ...block.querySelectorAll<HTMLElement>("[data-cs]")]) {
    const ids = (el.dataset["cs"] ?? "").split(" ").map((k) => at.get(k));
    const first = ids.find((i) => i !== undefined);
    if (first !== undefined) el.dataset["ch"] = String(env.ink(first));
    if (ids.some((i) => i !== undefined && env.own(i))) el.dataset["own"] = "";
    else delete el.dataset["own"];
  }
}
