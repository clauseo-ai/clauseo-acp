// @vitest-environment happy-dom
// When a key may act on the file: only a plain press that started on the page inside the view.
import type { KeyboardEvent } from "react";
import { expect, test } from "vitest";
import { onPage } from "./keys.ts";

const press = (target: Element, currentTarget: Element, init: Partial<KeyboardEvent> = {}) =>
  ({
    key: "a",
    keyCode: 65,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    nativeEvent: { isComposing: false },
    target,
    currentTarget,
    ...init,
  }) as unknown as KeyboardEvent<HTMLElement>;

test("a key that started outside the view, as a portal's does, never acts; one on its page does", () => {
  const view = document.createElement("div");
  view.className = "wv";
  const para = document.createElement("div");
  para.className = "wp";
  view.append(para);
  const portal = document.createElement("div");
  document.body.append(view, portal);
  expect(onPage(press(para, view))).toBe(true);
  expect(onPage(press(view, view))).toBe(true);
  expect(onPage(press(portal, view))).toBe(false);
  const menu = document.createElement("div");
  menu.setAttribute("role", "menu");
  view.append(menu);
  expect(onPage(press(menu, view))).toBe(false);
  expect(onPage(press(para, view, { shiftKey: false, keyCode: 229 }))).toBe(false);
  // a press on a card's words leaves the focus on the view: the key is judged by where that press was
  const card = document.createElement("div");
  card.className = "wv-card";
  view.append(card);
  expect(onPage(press(view, view), card)).toBe(false);
  expect(onPage(press(view, view), para)).toBe(true);
  view.remove();
  portal.remove();
});
