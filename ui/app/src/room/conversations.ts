// The open matter's conversations: its threads as rows, the one open, the draft a New conversation makes, and what each
// row says it's doing. One small store the rail and the work read (useSyncExternalStore), built once per room; it
// follows the matter matters.ts has open.
//
// - The list is `list_threads` (with H6's seen marks and last stops where the NextHost's matters part gives them),
//   read each time a matter opens. Archived threads are hidden. H4's `threads_changed` keeps it current where the
//   host sends it. A thread's header in the view store (the open thread's, and the threads of conversations left
//   while they work, which matters.ts keeps subscribed until they rest: U2's rule until H4) is newer than the list, so
//   its title and status win, and are kept once its view goes. A held view that goes while its thread was working
//   reads the list again, so the row doesn't stay "Answering." after the turn's end slipped past.
// - New conversation is a draft row, the room's alone (U6, "Decided here"): nothing reaches the host until its first
//   send, which runs `create_thread`, `send_prompt` (the session's), then `rename_thread` with the title its first
//   message gives (conversation-title.ts), a placeholder the agent's own title replaces (#339). Left empty, it drops.
// - Each conversation has a key: the work column's key and its composer draft's, so moving between conversations
//   remounts the work and each keeps its own words. A thread's key is its id, unless the room opened it before knowing
//   it (a matter just opened, before its list is in; a draft that became the thread): then it keeps that first key, so
//   the work isn't remounted under a question on its way.
// - The agents (R15's list_agents, for the plan choice) are read at start and again on each settings_changed, since
//   setting up a plan writes its agents entry: a plan signed in while the room is open joins the choice. The default
//   plan weighs the plans signed in and the last asked with (plan-default.ts). A draft's model and effort picks go with
//   its create_thread (conversations-agents.ts).
// - H6: a thread is marked seen when it opens with the window focused, when its turn ends while open and focused, and
//   when the window comes back to it unseen (its answer ended while the lawyer was elsewhere: D-037).
import { draftOf, joinDrafts } from "@clauseo/components/clauseo/paste-chips-logic.ts";
import { late } from "@clauseo/components/lib/late.ts";
import { pickReopenThread } from "../store/reopen.ts";
import type { ViewStore } from "../store/store.ts";
import { streamOf } from "../store/view.ts";
import { internalError, toHostError, type HostTransport } from "../transport/host-transport.ts";
import type {
  AgentId,
  ConfigPicks,
  MatterId,
  MessageId,
  ThreadId,
  Timestamp,
} from "../transport/protocol.ts";
import { AgentList } from "./conversations-agents.ts";
import { agentOf, makeView, threadOf } from "./conversations-make.ts";
import { rememberPicks, rememberPlan } from "./plan-default.ts";
import type { Drafts } from "./thread/session.ts";
import { giveToComposer, takeStopped, unsentDrafts, type Why } from "./thread/unsent-restore.ts";
import {
  applyChange,
  freshState,
  keepHeard,
  keepKept,
  type MatterState,
} from "./conversations-state.ts";
import { resting, type ConversationsView, type Known } from "./conversations-view.ts";
import type { AppEvent, NextHost } from "./host-next.ts";
import type { Matters } from "./matters.ts";
import { onWindowBack } from "./window-back.ts";

export type { ConversationRow, ConversationsView } from "./conversations-view.ts";

/** The code the host gives a title its check refuses (`check_display_title`'s format error: `command.invalid`). */
const TITLE_REFUSED = "command.invalid";

export class Conversations {
  readonly #transport: HostTransport;
  readonly #store: ViewStore;
  readonly #matters: Matters;
  readonly #next: NextHost;
  /** The composer drafts, by conversation key (session.ts's Drafts): an empty one drops its draft row on leaving. */
  readonly #drafts: Drafts;
  readonly #focused: () => boolean;
  readonly #by = new Map<MatterId, MatterState>();
  readonly #listeners = new Set<() => void>();
  readonly #agents: AgentList;
  #current: MatterState | null = null;
  #n = 0;
  #focus: { key: string; n: number } | null = null;
  /** A conversation to open once its matter opens (openThread), with its summary where the list leaves it out. */
  #target: { matter: MatterId; thread: ThreadId; known?: Known } | null = null;
  /** Each held thread's header as last read: what changed, and which views went. */
  #seenHeaders = new Map<ThreadId, unknown>();
  #view: ConversationsView;
  #stop: (() => void)[] = [];
  #live = false;

  constructor(
    transport: HostTransport,
    store: ViewStore,
    matters: Matters,
    drafts: Drafts,
    /** Whether the window has focus, for H6's marks: the document's, unless given. */
    focused: () => boolean = () => document.hasFocus(),
  ) {
    this.#transport = transport;
    this.#store = store;
    this.#matters = matters;
    this.#next = matters.next;
    this.#drafts = drafts;
    this.#focused = focused;
    this.#agents = new AgentList(
      transport,
      matters.next,
      () => this.#emit(),
      () => this.#live,
    );
    this.#view = this.#make();
  }

  view = (): ConversationsView => this.#view;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Follows the open matter and listens for changes; returns the stop. */
  start(): () => void {
    this.#live = true;
    this.#stop.push(this.#matters.subscribe(() => this.#follow()));
    this.#stop.push(this.#store.subscribe(() => this.#headers()));
    this.#stop.push(onWindowBack(() => this.#back()));
    const app = this.#next.app;
    if (app !== null) this.#stop.push(app.subscribeApp((event) => this.#hear(event)));
    this.#stop.push(...this.#agents.start());
    this.#follow();
    return () => {
      this.#live = false;
      for (const stop of this.#stop.splice(0)) stop();
    };
  }

  /** Opens a conversation by its key. Leaving a draft with nothing typed drops it. */
  open(key: string): void {
    const m = this.#current;
    if (m === null) return;
    if (m.open === key) {
      // the open one pressed again: the field takes the focus, as for any other
      this.#focusOn(key);
      this.#emit();
      return;
    }
    this.#leave(m);
    m.open = key;
    this.#opened(m);
    this.#focusOn(key);
    this.#emit();
  }

  /** Opens the thread `thread` of `matter`: now, when the matter is open; else once matters.ts opens it, in place of
   * the conversation that would reopen there. Its list need not be in: the thread opens when it lists it. An archived
   * thread, which the host's list leaves out, comes with its summary (`known`, Find's): it opens at once, and stays
   * open over the list's reads while it is the one open, though it never takes a row. */
  openThread(matter: MatterId, thread: ThreadId, known?: Known): void {
    const m = this.#current;
    if (m !== null && m.matter === matter) {
      this.#target = null;
      if (known !== undefined) this.#keep(m, known);
      this.open(m.keys.get(thread) ?? thread);
      return;
    }
    this.#target = known === undefined ? { matter, thread } : { matter, thread, known };
  }

  #keep(m: MatterState, known: Known): void {
    m.kept = known;
    if (!m.threads.has(known.thread)) m.threads.set(known.thread, known);
  }

  #focusOn(key: string): void {
    this.#focus = { key, n: (this.#focus?.n ?? 0) + 1 };
  }

  /** New conversation: the draft opens, its row shown; a draft already there opens again. */
  startNew(): void {
    const m = this.#current;
    if (m === null) return;
    if (m.draft === null || m.open !== m.draft.key) this.#leave(m);
    m.draft ??= { key: this.#key(), shown: true, chosen: null };
    m.draft.shown = true;
    m.open = m.draft.key;
    this.#focusOn(m.open);
    this.#emit();
  }

  /** The plan the lawyer chose for the draft, in the composer. With the list failed the open key is a draft with no
   * draft yet: the choice makes one, unshown, under that key. */
  choose(agent: AgentId): void {
    const m = this.#current;
    if (m === null || m.open === null) return;
    if (m.draft === null || m.draft.key !== m.open) {
      if (threadOf(m, m.open) !== null) return;
      m.draft = { key: m.open, shown: false, chosen: agent };
    } else m.draft.chosen = agent;
    this.#emit();
  }

  /** The lawyer's model or effort picks in the draft (pickers.ts), for the plan it runs now: create_thread sends
   * them. A change of model comes with the effort the new model takes (pickers.ts's modelPick). */
  pick(chosen: ConfigPicks): void {
    const m = this.#current;
    if (m === null || m.open === null || threadOf(m, m.open) !== null) return;
    const kind = this.#agents.kindOf(agentOf(m, this.#agents));
    if (kind === undefined) return;
    m.draft ??= { key: m.open, shown: false, chosen: null };
    if (m.draft.key !== m.open) return;
    const picks = m.draft.picks ?? {};
    m.draft.picks = { ...picks, [kind]: { ...picks[kind], ...chosen } };
    // the plan's last pick, which the next new conversation starts from
    rememberPicks(kind, chosen);
    this.#emit();
  }

  /** The thread the first send of the conversation `key` (the session's own) goes to: its thread once the list is in,
   * else a new one, made with the agent its draft runs (`create_thread`), which takes the key. The key is the
   * session's, not whatever is open when the answers come back, so a move made meanwhile can't take the question.
   * Rejects with the host's error. */
  create = async (key: string): Promise<ThreadId> => {
    const m = this.#current;
    if (m === null) throw internalError("no matter is open");
    // a failed list is read again: a thread made now might sit beside the one to reopen
    if (m.phase === "failed") await this.#list(m);
    else if (m.phase === "loading") await m.listing;
    if (m.phase !== "ready") throw toHostError(m.refusal);
    const open = threadOf(m, key);
    if (open !== null) return open;
    const agent = agentOf(m, this.#agents, key);
    const picks = m.draft?.key === key ? m.draft.picks : undefined;
    const config = this.#agents.configFor(agent, picks, this.#matters.view().open);
    const made = await this.#transport.dispatch({
      command_id: crypto.randomUUID(),
      command: {
        create_thread: { matter: m.matter, agent, ...(config === undefined ? {} : { config }) },
      },
    });
    if (typeof made === "string" || made.thread_created === undefined)
      throw internalError("create_thread answered without a thread");
    const thread = made.thread_created.thread;
    // idle until its question is accepted and its header says otherwise; a threads_changed heard first is newer
    if (!m.threads.has(thread))
      m.threads.set(thread, { thread, matter: m.matter, agent, status: "idle", queue_held: false });
    m.made.add(thread);
    m.unsent.add(thread);
    m.keys.set(thread, key);
    if (m.draft !== null && m.draft.key === key) m.draft = null;
    if (m === this.#current) this.#emit();
    return thread;
  };

  /** A prompt was accepted in `thread`: its plan is the last asked with; untitled and unrenamed, it takes a title. */
  sent = (thread: ThreadId, text: string): void => {
    const m = this.#stateOf(thread);
    const known = m?.threads.get(thread);
    if (m === undefined || known === undefined) return;
    rememberPlan(known.agent);
    m.unsent.delete(thread);
    const header = this.#store.view(streamOf(thread))?.header?.header;
    if ((header?.title ?? known.title) !== undefined || m.renamed.has(thread)) return;
    m.renamed.add(thread);
    // the title's rules load with the first question, off the first paint
    void late(import("./conversation-title.ts")).then(({ titleOf }) => {
      const title = titleOf(text);
      if (title !== null && this.#live) this.#rename(m, thread, title);
    });
  };

  /** Rename: the conversation `key` takes the name the lawyer typed, at once, and the host keeps it (`rename_thread`,
   * not a placeholder, so neither its first words nor the agent's title replace it). A refusal puts the old name
   * back. */
  rename = (key: string, typed: string): void => {
    // the host's title rules, loaded with the first question's (conversation-title.ts): the name cut to
    // MAX_TITLE_CHARS characters, counted as characters; one it would refuse (nothing that shows, a bidi control, a
    // line separator) keeps the old name and says why on the row, with the code the host's check gives
    void late(import("./conversation-title.ts")).then(({ isTitle, MAX_TITLE_CHARS }) => {
      const title = Array.from(typed).slice(0, MAX_TITLE_CHARS).join("").trim();
      if (isTitle(title)) this.#renameTo(key, title);
      else this.#refuseTyped(key);
    });
  };

  /** A typed name the host would refuse (`check_display_title`, refused as `command.invalid`): nothing is sent, the
   * old name stays, and the row says why, as for a refusal the host gives. */
  #refuseTyped(key: string): void {
    const m = this.#current;
    const thread = m === null ? null : threadOf(m, key);
    if (m === null || thread === null) return;
    m.renameRefused.set(thread, TITLE_REFUSED);
    this.#emit();
  }

  #renameTo(key: string, title: string): void {
    const m = this.#current;
    const thread = m === null ? null : threadOf(m, key);
    const was = thread === null ? undefined : m?.threads.get(thread);
    if (m === null || thread === null || was === undefined) return;
    // what a refusal puts back: from before the first rename still unanswered, so a thread not renamed before keeps
    // its first-words title to come and its old name, however many quick renames the host refuses
    const pending = m.renaming.get(thread);
    const base = pending?.base ?? { renamed: m.renamed.has(thread), title: was.title };
    const attempt = (pending?.attempt ?? 0) + 1;
    m.renaming.set(thread, { attempt, base });
    m.renamed.add(thread);
    m.typed.set(thread, title);
    m.renameRefused.delete(thread);
    m.threads.set(thread, { ...was, title });
    this.#emit();
    const command = { rename_thread: { thread, title } };
    this.#transport.dispatch({ command_id: crypto.randomUUID(), command }).then(
      () => {
        const now = m.renaming.get(thread);
        if (now === undefined) return;
        // the latest one taken: nothing left to put back; an earlier one taken: a later refusal comes back to it
        if (now.attempt === attempt) m.renaming.delete(thread);
        else now.base = { renamed: true, title };
      },
      (error: unknown) => {
        const code = toHostError(error).code;
        console.warn(`rename_thread failed: ${JSON.stringify(code)}`);
        const now = m.renaming.get(thread);
        // a later rename speaks for the row
        if (now?.attempt !== attempt) return;
        m.renaming.delete(thread);
        m.typed.delete(thread);
        if (!now.base.renamed) m.renamed.delete(thread);
        m.renameRefused.set(thread, code);
        const shown = m.threads.get(thread);
        if (shown !== undefined) {
          const { title: _typed, ...rest } = shown;
          m.threads.set(
            thread,
            now.base.title === undefined ? rest : { ...rest, title: now.base.title },
          );
        }
        if (m === this.#current) this.#emit();
      },
    );
  }

  #rename(m: MatterState, thread: ThreadId, title: string): void {
    const command = { rename_thread: { thread, title, placeholder: true } };
    this.#transport.dispatch({ command_id: crypto.randomUUID(), command }).then(
      () => {
        const now = m.threads.get(thread);
        if (now === undefined || now.title !== undefined) return;
        m.threads.set(thread, { ...now, title });
        // with the next frame's flush, not a commit of its own beside it: the reply lands mid-stream (#253)
        this.#store.inFrame(() => {
          if (m === this.#current) this.#emit();
        });
      },
      (error: unknown) =>
        console.warn(`rename_thread failed: ${JSON.stringify(toHostError(error).code)}`),
    );
  }

  /** H13, Retry from here: a new thread from the question `message` of `thread`, asked again; it opens once the
   * host has made it, and nothing is deleted. `at` is the question's time, for the line the new thread opens with.
   * Rejects with the host's error. */
  retry = async (thread: ThreadId, message: MessageId, at: Timestamp): Promise<void> => {
    const host = this.#next.retry;
    const m = this.#stateOf(thread);
    if (host === null || m === undefined) throw internalError("this host can't retry a question");
    // where the lawyer is now: the new thread opens only if they haven't moved on while it was made
    const was = m.open;
    const made = await host.retryFrom(thread, message);
    m.made.add(made);
    const from = m.threads.get(thread);
    m.threads.set(made, {
      thread: made,
      matter: m.matter,
      agent: from?.agent ?? agentOf(m, this.#agents),
      status: "starting",
      queue_held: false,
    });
    m.retried.set(made, { from: thread, at });
    if (!this.#live || m !== this.#current) return;
    if (m.open !== was) {
      this.#emit();
      return;
    }
    this.#leave(m);
    m.open = made;
    this.#opened(m);
    this.#focusOn(made);
    this.#emit();
  };

  /* ---------- following the matter ---------- */

  #follow(): void {
    if (!this.#live) return;
    const matter = this.#matters.view().open?.matter ?? null;
    if (matter === (this.#current?.matter ?? null)) return;
    if (this.#current !== null) this.#leave(this.#current);
    this.#focus = null;
    if (matter === null) {
      this.#current = null;
      this.#emit();
      return;
    }
    let m = this.#by.get(matter);
    if (m === undefined) {
      m = freshState(matter);
      this.#by.set(matter, m);
    }
    const asked = this.#target?.matter === matter ? this.#target : null;
    const target = asked?.thread ?? null;
    this.#target = null;
    if (asked?.known !== undefined) this.#keep(m, asked.known);
    if (target !== null) {
      // the conversation asked for, under its own key; until the list holds it (or Find gave it), a key that waits
      const listed = (m.phase === "ready" || m.kept?.thread === target) && m.threads.has(target);
      m.open = m.keys.get(target) ?? (listed ? target : this.#key());
      if (!listed && !m.keys.has(target)) m.keys.set(target, m.open);
      m.pending = listed ? null : m.open;
      this.#focusOn(m.open);
    }
    const revisit = m.open !== null && m.phase === "ready" && m.pending === null;
    if (m.open === null) {
      m.open = this.#key();
      m.pending = m.open;
    }
    this.#current = m;
    // back in a matter: the conversation open there opens again, and H6 hears it seen
    if (revisit) this.#opened(m);
    void this.#list(m);
    this.#emit();
  }

  /** Reads the matter's list; an answer older than a later read is dropped, and a thread a threads_changed told of
   * after the read was asked keeps what the change said. */
  #list(m: MatterState): Promise<void> {
    const ticket = (m.ticket += 1);
    const since = m.heardN;
    const rows = this.#next.matters;
    const read = (async () => {
      try {
        const threads: Known[] =
          rows !== null
            ? await rows.listThreads(m.matter)
            : ((await this.#transport.query({ list_threads: { matter: m.matter } })).threads ?? []);
        if (!this.#live || ticket !== m.ticket) return;
        const listed = new Map(threads.map((t) => [t.thread, this.#withHeader(t, m)]));
        // a thread this room made that the answer predates stays
        for (const made of m.made) {
          const known = m.threads.get(made);
          if (!listed.has(made) && known !== undefined) listed.set(made, known);
        }
        keepHeard(m, listed, since);
        keepKept(m, listed);
        m.threads = listed;
        m.phase = "ready";
        m.refused = null;
        this.#settle(m);
      } catch (error) {
        if (!this.#live || ticket !== m.ticket) return;
        console.warn(`list_threads failed: ${JSON.stringify(error)}`);
        if (m.phase === "loading") m.phase = "failed";
        m.refused = toHostError(error).code;
        m.refusal = error;
      }
      if (m === this.#current) this.#emit();
    })();
    m.listing = read;
    return read;
  }

  /** With the list in: an open thread still listed stays open, and so does a draft. A key waiting for the list takes
   * the thread to reopen (the newest not archived), keeping the key, or becomes the draft; an open thread archived or
   * gone gives way to the thread to reopen, or the draft, under its own key. */
  #settle(m: MatterState): void {
    const key = m.open;
    if (key === null || m.draft?.key === key) return;
    const thread = threadOf(m, key);
    const pending = m.pending === key;
    const live =
      thread !== null &&
      (m.threads.get(thread)?.status !== "archived" || m.kept?.thread === thread);
    if (live) {
      // a conversation asked for (openThread), now listed: it opens, and H6 hears it seen
      if (pending) {
        m.pending = null;
        this.#opened(m);
      }
      return;
    }
    // an archived thread asked for gives up its key to the one that reopens
    if (thread !== null && pending) m.keys.delete(thread);
    m.pending = null;
    const pick = pickReopenThread([...m.threads.values()]);
    if (pick !== null) {
      if (pending && !m.keys.has(pick.thread)) m.keys.set(pick.thread, key);
      else m.open = m.keys.get(pick.thread) ?? pick.thread;
      this.#opened(m);
      return;
    }
    m.draft ??= { key: pending ? key : this.#key(), shown: false, chosen: null };
    m.open = m.draft.key;
  }

  /** ThreadsChanged's removed: a conversation the host stops listing because every message it had was stopped before
   * its turn started (#1282). Each one's words, open or not, go into the matter's draft, never lost; when the open one
   * goes, the draft opens, with the focus, and its composer says the message wasn't sent. */
  #keepRemovedWords(m: MatterState, removed: readonly ThreadId[]): void {
    const words: string[] = [];
    let why: Why = "neutral";
    let wasOpen = false;
    for (const thread of removed) {
      const key = m.keys.get(thread) ?? thread;
      const got = takeStopped(this.#store.view(streamOf(thread)), streamOf(thread));
      if (got === null) continue;
      words.push(got.text);
      if (got.why === "stopped") why = "stopped";
      if (m.open === key) wasOpen = true;
      if (key !== m.draft?.key) this.#drafts.delete(key);
    }
    if (words.length === 0) return;
    m.draft ??= { key: this.#key(), shown: true, chosen: null };
    m.draft.shown = true;
    const key = m.draft.key;
    const text = words.join("\n\n");
    unsentDrafts.set(key, why);
    // the draft's composer, mounted (the lawyer typing in it), takes them into its field; else its store, read as it
    // mounts
    if (!giveToComposer(key, text, why)) {
      const back = draftOf(text);
      const there = this.#drafts.get(key);
      this.#drafts.set(key, there === undefined ? back : joinDrafts(there, back, "\n\n"));
    }
    if (!wasOpen) return;
    m.open = key;
    this.#focusOn(key);
  }

  /** The listed thread a key names, or null (a draft, a key waiting for the list, a thread gone). */
  /** The conversation open is left: a draft with nothing typed goes, and so does a thread this room made whose first
   * question the host refused (archived: nothing is deleted, and no empty thread stays listed or reopens). */
  #leave(m: MatterState): void {
    const key = m.open;
    if (key === null) return;
    const kept = this.#drafts.get(key);
    const typed = kept !== undefined && (kept.typed.trim() !== "" || kept.pastes.length > 0);
    if (typed) return;
    // words of whitespace only go with their conversation
    this.#drafts.delete(key);
    const d = m.draft;
    if (d !== null && d.key === key) {
      m.draft = null;
      return;
    }
    const thread = threadOf(m, key);
    if (thread === null || !m.unsent.has(thread)) return;
    m.unsent.delete(thread);
    const known = m.threads.get(thread);
    if (known !== undefined) m.threads.set(thread, { ...known, status: "archived" });
    this.#transport
      .dispatch({ command_id: crypto.randomUUID(), command: { archive_thread: { thread } } })
      .catch((error: unknown) =>
        console.warn(`archive_thread failed: ${JSON.stringify(toHostError(error).code)}`),
      );
  }

  /** A conversation opened: H6 marks its thread seen, if the window has focus. */
  #opened(m: MatterState): void {
    const thread = m.open === null ? null : threadOf(m, m.open);
    if (thread !== null) this.#markSeen(m, thread);
  }

  #markSeen(m: MatterState, thread: ThreadId): void {
    const rows = this.#next.matters;
    if (rows === null || !this.#focused()) return;
    const known = m.threads.get(thread);
    if (known !== undefined && known.seen !== undefined)
      m.threads.set(thread, { ...known, seen: true });
    rows.command({ mark_seen: { thread } }).catch((error: unknown) => {
      console.warn(`mark_seen failed: ${JSON.stringify(error)}`);
    });
  }

  /** The window came back: the open thread, if its answer waits unseen, is marked seen, once. */
  #back(): void {
    const m = this.#current;
    const thread = m === null || m.open === null ? null : threadOf(m, m.open);
    const known = thread === null ? undefined : m?.threads.get(thread);
    if (m === null || thread === null || known?.seen !== false || known.last_stop === undefined)
      return;
    if (!this.#live || !this.#focused()) return;
    this.#markSeen(m, thread);
    this.#emit();
  }

  /* ---------- live updates ---------- */

  /** A thread with its header's title and status, where the store holds its view; a name the lawyer typed over
   * either until the header says it (m.typed). */
  #withHeader(t: Known, m: MatterState): Known {
    const header = this.#store.view(streamOf(t.thread))?.header?.header;
    const typed = m.typed.get(t.thread);
    if (typed !== undefined && header?.title === typed) m.typed.delete(t.thread);
    const named = typed === undefined ? t : { ...t, title: typed };
    if (header === undefined) return named;
    return {
      ...named,
      status: header.status,
      agent: header.agent,
      ...(typed !== undefined || header.title === undefined ? {} : { title: header.title }),
    };
  }

  /** After each flush: the current matter's headers into its rows. A held view gone while its thread worked reads the
   * list again; the open thread's turn ending while the window has focus marks it seen (H6). */
  #headers(): void {
    const m = this.#current;
    if (!this.#live || m === null) return;
    let changed = false;
    let lost = false;
    const openThread = m.open === null ? null : threadOf(m, m.open);
    for (const [thread, known] of m.threads) {
      const header = this.#store.view(streamOf(thread))?.header ?? undefined;
      const was = this.#seenHeaders.get(thread);
      if (header === was) continue;
      if (header === undefined) {
        this.#seenHeaders.delete(thread);
        if (!resting(known.status) || typeof known.status === "object") lost = true;
        continue;
      }
      this.#seenHeaders.set(thread, header);
      const next = this.#withHeader(known, m);
      if (next.status === known.status && next.title === known.title && next.agent === known.agent)
        continue;
      m.threads.set(thread, next);
      changed = true;
      if (thread === openThread && !resting(known.status) && resting(next.status))
        this.#markSeen(m, thread);
    }
    if (lost) void this.#list(m);
    if (changed) this.#emit();
  }

  /** H4's threads_changed: a matter's whole list, or what changed in it. Matters not visited are read when opened. */
  #hear(event: AppEvent): void {
    if (!this.#live || !("threads_changed" in event)) return;
    const m = this.#by.get(event.threads_changed.matter);
    if (m === undefined) return;
    this.#keepRemovedWords(m, event.threads_changed.removed);
    applyChange(m, event.threads_changed, (t) => this.#withHeader(t, m));
    if (m.phase === "ready") this.#settle(m);
    if (m === this.#current) this.#emit();
  }

  /* ---------- the view ---------- */

  #key(): string {
    this.#n += 1;
    return `conversation-${this.#n}`;
  }

  #stateOf(thread: ThreadId): MatterState | undefined {
    for (const m of this.#by.values()) if (m.threads.has(thread)) return m;
    return undefined;
  }

  #make(): ConversationsView {
    return makeView(this.#current, {
      choice: this.#agents,
      retry: this.#next.retry !== null,
      focus: this.#focus,
    });
  }

  #emit(): void {
    this.#view = this.#make();
    for (const listener of this.#listeners) listener();
  }
}
