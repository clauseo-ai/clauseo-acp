import { describe, expect, test } from "vitest";
import type { FrameMeta } from "../../transport/browser-feed.ts";
import { compose, composing, key, mouse, pagePoint, pastes, text, wheel } from "./input.ts";

type KeyLike = Parameters<typeof key>[1];

const META: FrameMeta = { seq: 1, dw: 1280, dh: 640, ps: 1, tab: "T" };
const BOX = { left: 100, top: 50, width: 640, height: 320 };
const NO_MODS = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };

describe("the browser panel's input", () => {
  test("a point on the picture maps to the page's CSS pixels by the picture's share of the page", () => {
    expect(pagePoint(BOX, META, 420, 210)).toEqual({ x: 640, y: 320 });
    expect(pagePoint(BOX, META, 0, 0), "kept on the page").toEqual({ x: 0, y: 0 });
    expect(pagePoint(BOX, META, 5000, 5000)).toEqual({ x: 1279, y: 639 });
  });

  test("a click is the button pressed and its count; a move names the button held", () => {
    const e = {
      clientX: 100,
      clientY: 50,
      button: 0,
      buttons: 1,
      detail: 2,
      ...NO_MODS,
      shiftKey: true,
    };
    expect(mouse("down", e, BOX, META)).toEqual({
      t: "mouse",
      type: "down",
      x: 0,
      y: 0,
      button: "left",
      clicks: 2,
      buttons: 1,
      mods: 8,
    });
    const right = mouse("move", { ...e, buttons: 2 }, BOX, META);
    expect(right).toMatchObject({ button: "right", clicks: 0 });
    const none = mouse("move", { ...e, buttons: 0 }, BOX, META);
    expect(none).toMatchObject({ button: "none" });
    const lines = wheel({ ...e, deltaX: 0, deltaY: 3, deltaMode: 1 }, BOX, META);
    expect(lines).toMatchObject({ type: "wheel", dy: 48 });
  });

  test("a key that types one character carries it, in any script; Enter carries a return; the rest carry none", () => {
    const k = (over: Partial<KeyLike>): KeyLike => ({
      key: "a",
      code: "KeyA",
      keyCode: 65,
      location: 0,
      isComposing: false,
      ...NO_MODS,
      ...over,
    });
    expect(key("down", k({ key: "क", code: "KeyK", keyCode: 75 }))).toMatchObject({ text: "क" });
    expect(key("down", k({ key: "Enter", code: "Enter", keyCode: 13 }))).toMatchObject({
      text: "\r",
    });
    expect(key("down", k({ key: "Backspace", code: "Backspace", keyCode: 8 }))).not.toHaveProperty(
      "text",
    );
    expect(
      key("down", k({ key: "a", metaKey: true })),
      "a shortcut types nothing",
    ).not.toHaveProperty("text");
    expect(key("up", k({}))).not.toHaveProperty("text");
    expect(composing(k({ key: "Process", keyCode: 229 }))).toBe(true);
    expect(pastes(k({ key: "v", metaKey: true }))).toBe(true);
    expect(pastes(k({ key: "v" }))).toBe(false);
  });

  test("whole text goes in pieces the guard takes, and a composition keeps its caret at the end", () => {
    expect(text("नमस्ते")).toEqual([{ t: "text", text: "नमस्ते" }]);
    expect(text("x".repeat(5000)).map((e) => (e.t === "text" ? e.text.length : 0))).toEqual([
      4096, 904,
    ]);
    expect(compose("नम")).toEqual({ t: "compose", text: "नम", start: 2, end: 2 });
  });
});
