// Settings › Bring over from other apps (decision record 0066), its flow apart from its parts: what this computer holds
// of other apps (`other_apps`), and the old chats' flow: a source read (`preview_chats`), the chats picked by key with
// search and select all, then the matter they go into (made first with `create_matter` when there is none: "Imported
// chats", in the default location or a folder the lawyer chose) and `import_chats`. One action at a time; each answer
// counts only while no later action was asked.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ChatApp,
  ChatRow,
  ChatsFrom,
  ChatsRefusal,
  OtherAppsFound,
  PickedFolder,
} from "../../transport/bindings.ts";
import type { HostTransport } from "../../transport/host-transport.ts";

/** How many rows the list draws at once; the rest are reached by searching. */
export const ROWS_SHOWN = 200;

/** What `other_apps` answered: loading until the first answer, failed when it did not answer (never zero chats). */
export type OtherApps = { k: "loading" } | { k: "found"; found: OtherAppsFound } | { k: "failed" };

/** What `other_apps` answered, read again after an import and on Try again. A read again after one that answered keeps
 * the last answer shown until the new one comes; a failed read again keeps it too. */
export function useOtherApps(transport: HostTransport): {
  apps: OtherApps;
  reload: () => void;
  /** After a failed look: looking again, said as such. */
  retry: () => void;
} {
  const [apps, setApps] = useState<OtherApps>({ k: "loading" });
  const asked = useRef(0);
  const reload = useCallback(() => {
    const n = (asked.current += 1);
    transport.query("other_apps").then(
      (answer) => {
        if (n !== asked.current) return;
        const found = answer.other_apps;
        setApps((was) =>
          found !== undefined ? { k: "found", found } : was.k === "found" ? was : { k: "failed" },
        );
      },
      () => {
        if (n === asked.current) setApps((was) => (was.k === "found" ? was : { k: "failed" }));
      },
    );
  }, [transport]);
  useEffect(reload, [reload]);
  const retry = useCallback(() => {
    setApps({ k: "loading" });
    reload();
  }, [reload]);
  return { apps, reload, retry };
}

/** Why the list is not shown: the host's refusal, a list too old, the export picker that did not open, or a failure
 * of another kind (its code). */
export type ChatsTrouble =
  | { k: "refused"; why: ChatsRefusal }
  | { k: "expired" }
  | { k: "picker" }
  | { k: "failed"; code: string };

/** Where the chats' flow is. */
export type ChatsPhase =
  | { k: "idle" }
  | { k: "reading"; from: ChatsFrom }
  | { k: "list"; from: ChatsFrom; token: string; chats: ChatRow[]; more: number; leftOut: number }
  | {
      k: "importing";
      from: ChatsFrom;
      token: string;
      chats: ChatRow[];
      more: number;
      leftOut: number;
    }
  /** `from` is null when nothing was read: the export picker did not open. */
  | { k: "trouble"; from: ChatsFrom | null; trouble: ChatsTrouble }
  | { k: "done"; written: number; already: number; matter: string };

/** The app a source reads, for its row: an app's own, or null for an export (ChatGPT's or Claude's). */
export const appOf = (from: ChatsFrom): ChatApp | null => ("app" in from ? from.app : null);

const codeOf = (error: unknown): string =>
  typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "internal";

/** Whether a chat's row matches the search words: every word in its title, in any case. */
export function matches(row: ChatRow, words: string): boolean {
  const title = row.title.toLocaleLowerCase();
  return words
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => title.includes(word));
}

export type ChatsFlow = {
  phase: ChatsPhase;
  /** The picked chats, by key. */
  pick: ReadonlySet<string>;
  words: string;
  setWords: (words: string) => void;
  /** The listed chats the search shows, those already brought over included. */
  shown: readonly ChatRow[];
  tick: (key: string, on: boolean) => void;
  /** Ticks (or clears) every chat the search shows that isn't brought over yet. */
  tickAll: (on: boolean) => void;
  /** Reads a source: an app's chats, or an export at a picked path. */
  read: (from: ChatsFrom) => void;
  /** The native export picker, then its read; `answered` runs when the picker gave a file or failed (the phase changes
   * then). A cancelled picker leaves the phase as it was. */
  chooseExport: (answered?: () => void) => void;
  /** Writes the picked chats into `into` (a matter), or a new "Imported chats" matter in `folder` (the default
   * location when null), named `name`. */
  bring: (
    into: { matter: string; name: string } | null,
    folder: PickedFolder | null,
    name: string,
  ) => void;
  reset: () => void;
};

/** The chats' flow over `transport`; `imported` runs after an import (the page reads what's found again). */
export function useChats(transport: HostTransport, imported: () => void): ChatsFlow {
  const [phase, setPhase] = useState<ChatsPhase>({ k: "idle" });
  const [pick, setPick] = useState<ReadonlySet<string>>(new Set());
  const [words, setWords] = useState("");
  const asked = useRef(0);
  const busy = phase.k === "reading" || phase.k === "importing";
  const listed = phase.k === "list" || phase.k === "importing" ? phase.chats : null;
  const shown = useMemo(
    () =>
      listed === null ? [] : words.trim() === "" ? listed : listed.filter((r) => matches(r, words)),
    [listed, words],
  );

  const read = (from: ChatsFrom) => {
    const n = (asked.current += 1);
    setWords("");
    setPhase({ k: "reading", from });
    transport.query({ preview_chats: { from } }).then(
      (answer) => {
        if (n !== asked.current) return;
        const preview = answer.chat_preview;
        if (preview === undefined) {
          setPhase({ k: "trouble", from, trouble: { k: "failed", code: "internal" } });
        } else if ("refused" in preview) {
          setPhase({ k: "trouble", from, trouble: { k: "refused", why: preview.refused.why } });
        } else {
          const { token, chats, more, left_out } = preview.found;
          setPick(new Set(chats.filter((c) => !c.imported).map((c) => c.key)));
          setPhase({ k: "list", from, token, chats, more, leftOut: left_out });
        }
      },
      (error: unknown) => {
        if (n === asked.current)
          setPhase({ k: "trouble", from, trouble: { k: "failed", code: codeOf(error) } });
      },
    );
  };

  const reset = () => {
    asked.current += 1;
    setPick(new Set());
    setWords("");
    setPhase({ k: "idle" });
  };

  const send = async (command: Parameters<HostTransport["dispatch"]>[0]["command"]) =>
    transport.dispatch({ command_id: crypto.randomUUID(), command });

  const bring: ChatsFlow["bring"] = (into, folder, name) => {
    if (phase.k !== "list" || pick.size === 0) return;
    const n = (asked.current += 1);
    const { from, token, chats } = phase;
    const all = chats.filter((c) => !c.imported).every((c) => pick.has(c.key));
    setPhase({ ...phase, k: "importing" });
    const run = async () => {
      let matter = into;
      if (matter === null) {
        const source =
          folder === null
            ? ("default_location" as const)
            : { new_folder: { folder: folder.folder } };
        const made = await send({ create_matter: { name, source } });
        if (typeof made !== "object" || !("matter_created" in made)) throw { code: "internal" };
        matter = { matter: made.matter_created.matter, name };
      }
      const pickWire = all
        ? ("all" as const)
        : { keys: chats.filter((c) => pick.has(c.key)).map((c) => c.key) };
      const done = await send({ import_chats: { token, pick: pickWire, matter: matter.matter } });
      if (typeof done !== "object" || !("chats_imported" in done)) throw { code: "internal" };
      return { ...done.chats_imported, matter: matter.name };
    };
    run().then(
      (result) => {
        if (n !== asked.current) return;
        setPick(new Set());
        setPhase({
          k: "done",
          written: result.written,
          already: result.already,
          matter: result.matter,
        });
        imported();
      },
      (error: unknown) => {
        if (n !== asked.current) return;
        const code = codeOf(error);
        const trouble: ChatsTrouble =
          code === "chats.preview_expired" ? { k: "expired" } : { k: "failed", code };
        setPhase({ k: "trouble", from, trouble });
        // a matter may have been made before the import failed: what's found says so
        imported();
      },
    );
  };

  return {
    phase,
    pick,
    words,
    setWords,
    shown,
    tick: (key, on) =>
      setPick((was) => {
        const next = new Set(was);
        if (on) next.add(key);
        else next.delete(key);
        return next;
      }),
    tickAll: (on) =>
      setPick((was) => {
        const next = new Set(was);
        for (const row of shown) {
          if (row.imported) continue;
          if (on) next.add(row.key);
          else next.delete(row.key);
        }
        return next;
      }),
    read: (from) => !busy && read(from),
    chooseExport: (answered) => {
      if (busy || transport.pickExport === undefined) return;
      void transport.pickExport().then(
        (path) => {
          if (path === null) return;
          answered?.();
          read({ export: path });
        },
        () => {
          asked.current += 1;
          answered?.();
          setPhase({ k: "trouble", from: null, trouble: { k: "picker" } });
        },
      );
    },
    bring,
    reset,
  };
}
