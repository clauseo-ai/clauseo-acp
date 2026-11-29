// @vitest-environment happy-dom
// window.clauseo, as a view's page calls it: each action through the starter's handle, held to its limits first; a
// date in the room's language; lanes that keep labels apart; a word-level difference; a table that sorts and filters;
// tabs that switch by click and by arrow key.
import { afterEach, expect, test } from "vitest";
import { makeKit } from "./kit-api.ts";
import { diff, formatDate, lanes } from "./kit-text.ts";
import { BRIDGE, LIMITS } from "./protocol.ts";

const posts: [string, Record<string, unknown>][] = [];

function kit() {
  posts.length = 0;
  Object.defineProperty(window, BRIDGE, {
    configurable: true,
    value: { post: (type: string, fields: Record<string, unknown>) => posts.push([type, fields]) },
  });
  return makeKit(window);
}

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.lang = "";
});

test("the kit takes the starter's handle once and hides it from the page", () => {
  const k = kit();
  expect(BRIDGE in window).toBe(false);
  k.open("Notice to the bank.pdf", { page: 3 });
  k.ask("Draft the reply on these dates");
  k.copy("4 March 2026");
  expect(posts).toEqual([
    ["open", { path: "Notice to the bank.pdf", page: 3 }],
    ["ask", { text: "Draft the reply on these dates" }],
    ["copy", { text: "4 March 2026" }],
  ]);
});

test("a call outside its limits goes nowhere; the page hears why as a problem", () => {
  const k = kit();
  k.open("");
  k.open("a".repeat(LIMITS.pathMax + 1));
  k.open("Lease.pdf", { page: 0 });
  k.open("Lease.pdf", { page: 2.5 });
  k.ask(" ");
  k.ask("x".repeat(LIMITS.askMax + 1));
  k.copy("x".repeat(LIMITS.copyMax + 1));
  expect(posts.map(([type]) => type)).toEqual(Array.from({ length: 7 }, () => "problem"));
});

test("theme and lang read the frame's root; onTheme hears each change until stopped", () => {
  const k = kit();
  document.documentElement.dataset["theme"] = "night";
  document.documentElement.lang = "hi";
  expect([k.theme, k.lang]).toEqual(["dark", "hi"]);
  const heard: string[] = [];
  const stop = k.onTheme((now) => heard.push(`${now.theme} ${now.lang}`));
  window.dispatchEvent(
    new CustomEvent("clauseo:theme", { detail: { theme: "light", lang: "en" } }),
  );
  stop();
  window.dispatchEvent(new CustomEvent("clauseo:theme", { detail: { theme: "dark", lang: "en" } }));
  expect(heard).toEqual(["light en"]);
});

test("a date is the room's: day, month and year, the calendar day a date-only string names", () => {
  expect(formatDate("2026-03-04", "en")).toBe("4 March 2026");
  expect(formatDate("2026-03-04", "hi")).toContain("2026");
  expect(formatDate("2026-03-04", "en", { month: "short", day: "numeric" })).toBe("4 Mar");
  expect(formatDate("not a date", "en")).toBe("not a date");
});

test("lanes keep labels that would collide apart, in the order given", () => {
  const items = [
    { start: 0, end: 40 },
    { start: 30, end: 70 },
    { start: 45, end: 80 },
    { start: 75, end: 90 },
  ];
  expect(lanes(items)).toEqual([0, 1, 0, 1]);
  expect(lanes(items, { gap: 10 })).toEqual([0, 1, 2, 0]);
  expect(lanes([])).toEqual([]);
});

test("a difference word by word: what stays, what went, what came", () => {
  expect(diff("pay within thirty days", "pay within fourteen days")).toEqual([
    { op: "same", text: "pay within " },
    { op: "del", text: "thirty" },
    { op: "ins", text: "fourteen" },
    { op: "same", text: " days" },
  ]);
  expect(diff("", "new")).toEqual([{ op: "ins", text: "new" }]);
  const el = document.createElement("p");
  kit().diff("a b", "a c", el);
  expect(el.innerHTML).toBe('a <del class="cl-del">b</del><ins class="cl-ins">c</ins>');
});

const TABLE = `<table id="t"><thead><tr><th>Date</th><th>Event</th><th>Amount</th></tr></thead><tbody>
<tr><td>2026-03-04</td><td>Notice served</td><td>₹1,200</td></tr>
<tr><td>2025-11-20</td><td>Lease signed</td><td>₹90</td></tr>
<tr><td>2026-01-15</td><td>Reply filed</td><td>₹15,000</td></tr>
</tbody></table>`;

const column = (i: number) =>
  [...document.querySelectorAll("#t tbody tr")].map((r) => r.children[i]?.textContent);

test("a sortable table sorts by dates, amounts and words, each heading saying how", () => {
  document.body.innerHTML = TABLE;
  const k = kit();
  const handle = k.table("#t", { sortable: true });
  expect(handle).not.toBeNull();
  const heads = [...document.querySelectorAll<HTMLElement>("#t th")];
  heads[0]!.querySelector("button")!.click();
  expect(column(0)).toEqual(["2025-11-20", "2026-01-15", "2026-03-04"]);
  expect(heads[0]!.getAttribute("aria-sort")).toBe("ascending");
  heads[0]!.querySelector("button")!.click();
  expect(column(0)).toEqual(["2026-03-04", "2026-01-15", "2025-11-20"]);
  expect(heads[0]!.getAttribute("aria-sort")).toBe("descending");
  heads[2]!.querySelector("button")!.click();
  expect(column(2)).toEqual(["₹90", "₹1,200", "₹15,000"]);
  expect(heads[0]!.getAttribute("aria-sort")).toBe("none");
  handle!.sort(1);
  expect(column(1)).toEqual(["Lease signed", "Notice served", "Reply filed"]);
});

test("a filtered table keeps the rows holding the field's words, and says when none do", () => {
  document.body.innerHTML = TABLE;
  const handle = kit().table("#t", { filter: "Filter the events" });
  const label = document.querySelector(".cl-filter");
  expect(label?.textContent).toBe("Filter the events");
  const input = label?.querySelector("input");
  input!.value = "reply";
  input!.dispatchEvent(new Event("input"));
  const shown = () =>
    [...document.querySelectorAll<HTMLElement>("#t tbody tr")].filter((r) => !r.hidden).length;
  expect(shown()).toBe(1);
  handle!.filter("nothing like it");
  expect(shown()).toBe(0);
  expect(document.querySelector<HTMLElement>(".cl-none")?.hidden).toBe(false);
  expect(kit().table("#missing")).toBeNull();
});

test("tabs switch their panels by click and by arrow keys, each tab naming its panel", () => {
  document.body.innerHTML = `<div id="tabs" class="cl-tabs"><div class="cl-tablist">
    <button class="cl-tab">Dates</button><button class="cl-tab">Parties</button></div>
    <section class="cl-panel">A</section><section class="cl-panel">B</section></div>`;
  kit().tabs("#tabs");
  const tabs = [...document.querySelectorAll<HTMLElement>(".cl-tab")];
  const panels = [...document.querySelectorAll<HTMLElement>(".cl-panel")];
  expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");
  expect(panels.map((p) => p.hidden)).toEqual([false, true]);
  expect(panels[1]!.getAttribute("aria-labelledby")).toBe(tabs[1]!.id);
  tabs[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  expect(panels.map((p) => p.hidden)).toEqual([true, false]);
  tabs[0]!.click();
  expect(panels.map((p) => p.hidden)).toEqual([false, true]);
});
