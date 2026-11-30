// Home's conversation (home-place.ts): while Home stands, the work is a new conversation in the matter Home picked,
// and Home stands only while that draft is open and unsent. Opening Home picks the open matter, or the scratch matter
// with none open or the open one's folder missing; once the matter's conversations are in, a new conversation starts
// there (a draft already open is kept, with its words). Home then leaves on its own when that draft stops being the
// open one: its first Ask made it a thread, or another conversation opened. Picking another matter on Home opens that
// matter and starts its draft the same way, Home standing meanwhile.
import { useEffect, useRef } from "react";
import type { MatterId } from "../../transport/protocol.ts";
import type { Conversations, ConversationsView } from "../conversations.ts";
import type { Matters, MattersView } from "../matters.ts";

/** The matter Home starts in when it opens: the open matter, else the scratch matter (null when neither is listed). */
export function homeMatter(view: MattersView): MatterId | null {
  if (view.open !== null && !view.folderMissing) return view.open.matter;
  return view.matters.find((m) => m.kind === "scratch")?.matter ?? null;
}

/** Keeps Home's draft (see the file's head); answers the pick of another matter. */
export function useHomeDraft({
  shown,
  view,
  talks,
  matters,
  conversations,
  onStart,
  onLeave,
}: {
  shown: boolean;
  view: MattersView;
  talks: ConversationsView;
  matters: Matters;
  conversations: Conversations;
  onStart: () => boolean;
  onLeave: () => void;
}): (matter: MatterId) => void {
  // the key of the draft Home holds, once it is open; null until then, and again after a pick
  const held = useRef<string | null>(null);
  // the matter the lawyer picked on Home, and the matter Home last asked matters.ts to open
  const wanted = useRef<MatterId | null>(null);
  const asked = useRef<MatterId | null>(null);
  const acts = useRef({ matters, conversations, onStart, onLeave });
  useEffect(() => {
    acts.current = { matters, conversations, onStart, onLeave };
  });
  const open = view.open?.matter ?? null;
  const fallback = homeMatter(view);
  const { matter, phase, drafting, open: key } = talks;
  useEffect(() => {
    const now = acts.current;
    if (!shown) {
      held.current = null;
      wanted.current = null;
      asked.current = null;
      return;
    }
    if (held.current !== null) {
      if (key !== held.current || !drafting) now.onLeave();
      return;
    }
    const target = wanted.current ?? fallback;
    if (target === null) return;
    if (open !== target) {
      if (asked.current !== target) now.matters.open(target);
      asked.current = target;
      return;
    }
    if (matter !== target || phase !== "ready") return;
    if (drafting && key !== null) {
      held.current = key;
      return;
    }
    if (now.onStart()) now.conversations.startNew();
  }, [shown, open, fallback, matter, phase, drafting, key]);
  return (picked) => {
    if (picked === (wanted.current ?? open)) return;
    held.current = null;
    wanted.current = picked;
    asked.current = picked;
    matters.open(picked);
  };
}
