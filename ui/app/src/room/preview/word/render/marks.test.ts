// @vitest-environment happy-dom
// Marks are found loosely: a quote comes back with its quotes, dashes, spaces and line breaks changed.
import { expect, test } from "vitest";
import { indexOf } from "./find.ts";
import { findMarks, loose } from "./marks.ts";

function page(html: string): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = html;
  document.body.replaceChildren(el);
  return el;
}

test("quotes, dashes, spaces, line breaks and paragraph ends match loosely; a mark not found has no range", () => {
  expect(loose("“The  Tenant’s” deposit — refunded")).toBe(`"the tenant's" deposit - refunded`);
  const el = page(
    `<div class="wp">The Tenant’s deposit &ndash; ₹1,00,000 &mdash; is refunded<br>within 30 days</div><div class="wp">of the keys.</div>`,
  );
  const found = findMarks(indexOf(el, "changes"), [
    { n: 1, words: "tenant's deposit - ₹1,00,000 — is refunded within 30 days of the keys" },
    { n: 2, words: '"The   Tenant\'s deposit"' },
    { n: 3, words: "never in the file" },
  ]);
  expect([...found.keys()]).toEqual([1, 2]);
  expect(found.get(1)?.toString()).toBe(
    "Tenant’s deposit – ₹1,00,000 — is refundedwithin 30 daysof the keys",
  );
  // the quote marks an answer put round its quotation are not looked for
  expect(found.get(2)?.toString()).toBe("The Tenant’s deposit");
});
