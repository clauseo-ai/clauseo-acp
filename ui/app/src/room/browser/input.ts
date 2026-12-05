// The lawyer's mouse and keys over the browser panel, as the guard's input events (transport/browser-feed.ts,
// PanelInput). Pure, so each mapping has a test. The page's coordinates are CSS pixels: the picture is drawn to fill
// the canvas's box, keeping the page's shape, so a point in the box maps by the box's share of the page's size.
import type { FrameMeta, PanelInput } from "../../transport/browser-feed.ts";

/** CDP's modifier bits: Alt 1, Control 2, Meta (Command) 4, Shift 8. */
export function mods(e: {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}): number {
  return (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
}

/** The box the picture is drawn in. */
export type Box = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

/** A point in the window over `box` as the page's CSS pixels. */
export function pagePoint(
  box: Box,
  meta: FrameMeta,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const x = box.width > 0 ? ((clientX - box.left) / box.width) * meta.dw : 0;
  const y = box.height > 0 ? ((clientY - box.top) / box.height) * meta.dh : 0;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), Math.max(max - 1, 0));
  return { x: clamp(x, meta.dw), y: clamp(y, meta.dh) };
}

const BUTTONS = ["left", "middle", "right"] as const;

type MouseLike = {
  clientX: number;
  clientY: number;
  button: number;
  buttons: number;
  detail: number;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
};

/** A press, a release or a move over the picture. */
export function mouse(
  type: "down" | "up" | "move",
  e: MouseLike,
  box: Box,
  meta: FrameMeta,
): PanelInput {
  const { x, y } = pagePoint(box, meta, e.clientX, e.clientY);
  const pressed =
    type === "move" ? (e.buttons & 1 ? 0 : e.buttons & 4 ? 1 : e.buttons & 2 ? 2 : -1) : e.button;
  return {
    t: "mouse",
    type,
    x,
    y,
    button: BUTTONS[pressed] ?? "none",
    clicks: type === "move" ? 0 : Math.max(1, Math.min(e.detail, 3)),
    buttons: e.buttons & 31,
    mods: mods(e),
  };
}

/** A wheel turn over the picture, its deltas in CSS pixels (a line is 16, a page the page's height). */
export function wheel(
  e: MouseLike & { deltaX: number; deltaY: number; deltaMode: number },
  box: Box,
  meta: FrameMeta,
): PanelInput {
  const { x, y } = pagePoint(box, meta, e.clientX, e.clientY);
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? meta.dh : 1;
  const cap = (v: number) => Math.max(-10000, Math.min(10000, v * unit));
  return {
    t: "mouse",
    type: "wheel",
    x,
    y,
    button: "none",
    clicks: 0,
    buttons: 0,
    mods: mods(e),
    dx: cap(e.deltaX),
    dy: cap(e.deltaY),
  };
}

type KeyLike = {
  key: string;
  code: string;
  keyCode: number;
  location: number;
  isComposing: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
};

/** Whether a key press is the input method's (composing): it goes to the textarea, and its text comes as composition. */
export const composing = (e: KeyLike): boolean =>
  e.isComposing || e.key === "Process" || e.keyCode === 229;

/** Whether a key press types one character (a letter in any script): it carries its text. AltGr arrives as Control with
 * Alt on Windows, and types too. */
export const types = (e: KeyLike): boolean =>
  Array.from(e.key).length === 1 && !e.metaKey && (!e.ctrlKey || e.altKey);

/** Whether a key press types more than one character (an Inscript conjunct such as क्ष): not a named key, whose names
 * are plain ASCII words. Its text comes as input, not with the key. */
export const textOnly = (e: KeyLike): boolean =>
  Array.from(e.key).length > 1 && !/^[A-Za-z0-9]+$/.test(e.key);

/** Whether the room keeps the key: Command or Control with Escape, or F6 (Windows keeps Control with Escape for its
 * Start menu), leaves the page for the panel's own buttons. */
export const leaves = (e: KeyLike): boolean =>
  (e.key === "Escape" && (e.metaKey || e.ctrlKey)) || e.key === "F6";

/** Whether the room keeps a key press for itself: the paste shortcut, whose text comes with the paste event. */
export const pastes = (e: KeyLike): boolean =>
  (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "v";

/** A key going down or up. Enter carries its "\r", as a page's form expects. */
export function key(type: "down" | "up", e: KeyLike): PanelInput {
  const text = type === "up" ? undefined : types(e) ? e.key : e.key === "Enter" ? "\r" : undefined;
  return {
    t: "key",
    type,
    key: e.key.slice(0, 32) || "Unidentified",
    code: e.code.slice(0, 32) || "Unidentified",
    keyCode: e.keyCode >= 0 && e.keyCode < 256 ? e.keyCode : 0,
    ...(text === undefined ? {} : { text }),
    mods: mods(e),
    loc: Math.min(Math.max(e.location, 0), 3),
  };
}

/** Text that came in whole (a paste, an input method's commit, dictation), cut into pieces the guard takes. */
export function text(value: string): PanelInput[] {
  const pieces: PanelInput[] = [];
  const chars = Array.from(value);
  for (let at = 0; at < chars.length; at += 4096)
    pieces.push({ t: "text", text: chars.slice(at, at + 4096).join("") });
  return pieces;
}

/** An input method's text still being composed, its caret at the end. */
export function compose(value: string): PanelInput {
  const chars = Array.from(value).slice(0, 4096);
  return { t: "compose", text: chars.join(""), start: chars.length, end: chars.length };
}
