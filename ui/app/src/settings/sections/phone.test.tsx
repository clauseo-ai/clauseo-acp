// @vitest-environment happy-dom
// Settings › Phone (phone.tsx): a coming-soon page. It says what reaching Clauseo from a phone will be, shows the
// drawing and its Coming soon tag, and holds nothing a lawyer could press, type in or follow, in either language.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import "@clauseo/components/lib/words-hi.ts";
import { DEFAULT_DISPLAY, showDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { ph } from "@clauseo/components/lib/words-phone.ts";
import { Phone } from "./phone.tsx";

const unmounts: (() => void)[] = [];
afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  document.body.replaceChildren();
  showDisplay(DEFAULT_DISPLAY);
});

async function mount(lang: Lang): Promise<HTMLElement> {
  showDisplay({ ...DEFAULT_DISPLAY, lang });
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(<Phone />));
  unmounts.push(() => act(() => root.unmount()));
  return el;
}

for (const lang of ["en", "hi"] as const) {
  test(`in ${lang}, the page says Coming soon, what it will do and where the work happens, under the drawing`, async () => {
    const el = await mount(lang);
    const text = el.textContent ?? "";
    expect(el.querySelector('[data-testid="phone-soon"]')?.textContent).toBe(
      ph(lang, "Coming soon"),
    );
    for (const caption of ["Your phone", "This computer"] as const)
      expect(text).toContain(ph(lang, caption));
    expect(text).toContain(
      ph(
        lang,
        "Your phone will talk to Clauseo on this computer. The work happens here, and your documents stay here.",
      ),
    );
    expect(el.querySelectorAll("svg")).toHaveLength(2);
    for (const svg of el.querySelectorAll("svg"))
      expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
}

test("nothing on the page can be pressed, typed in, followed or focused", async () => {
  const el = await mount("en");
  expect(
    el.querySelectorAll("button, a, input, select, textarea, [role=button], [role=link]"),
  ).toHaveLength(0);
  expect(el.querySelectorAll("[tabindex], [onclick]")).toHaveLength(0);
});

test("the Hindi has every line the English has", () => {
  for (const [key, hindi] of Object.entries(ph.hi)) {
    expect(hindi, key).not.toBeNull();
    expect(hindi, key).not.toBe(key);
  }
  expect(Object.keys(ph.hi)).toHaveLength(8);
});
