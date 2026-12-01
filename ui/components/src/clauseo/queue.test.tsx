// @vitest-environment happy-dom
// Messages while Clauseo works, rendered with invented messages: the queue over the composer, its full and held
// lines, editing and removing a message, the line that steers the running answer, and the wait for another
// conversation in the same matter.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import { mt } from "../lib/words-matters.ts";
import {
  OtherConversationWait,
  QueueStrip,
  SteerHint,
  SteerMark,
  SteerNote,
  SteerWaiting,
} from "./queue.tsx";
import { QUEUE_CAP, type QueuedMessage } from "./queue-model.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
let root: Root | null = null;

async function mount(node: ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(node));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
});

const txt = (n: Element | null | undefined) => (n?.textContent ?? "").replace(/\u00a0/g, " ");
const press = async (label: string) => {
  const b = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (x) => txt(x).trim() === label,
  );
  if (b === undefined) throw new Error(`no button ${label}`);
  await act(async () => b.click());
};

const messages = (n: number): QueuedMessage[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `q${i + 1}`,
    text: `Check annexure ${i + 1} against the notice.`,
  }));
const none = () => {};

describe("the queue over the composer", () => {
  test("two slips show, then a row that opens the rest; the head is one line", async () => {
    await mount(
      <QueueStrip
        items={messages(3)}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
      />,
    );
    expect(document.querySelectorAll(".queue-item")).toHaveLength(2);
    expect(txt(document.querySelector(".queue-say"))).toBe("3 queued, sent in order.");
    await press("1 more");
    expect(document.querySelectorAll(".queue-item")).toHaveLength(3);
    // Edit and Remove come in under the pointer; Send now stays
    expect(document.querySelectorAll(".queue-item .queue-more-act")).toHaveLength(6);
    expect(
      document.querySelector(".queue-item .queue-send")?.classList.contains("queue-more-act"),
    ).toBe(false);
    await press("Show fewer");
    expect(document.querySelectorAll(".queue-item")).toHaveLength(2);
  });

  test("each message says when it goes under its words, and says nothing of it while the queue is held", async () => {
    const strip = (held: boolean) => (
      <QueueStrip
        items={messages(2)}
        held={held ? { kind: "stopped", at: "4:32 pm" } : null}
        when={mt("en", "Sends when {name} finishes", { name: "ChatGPT" })}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
      />
    );
    await mount(strip(false));
    const whens = [...document.querySelectorAll(".queue-item .queue-when")].map(txt);
    expect(whens).toEqual(["Sends when ChatGPT finishes", "Sends when ChatGPT finishes"]);
    // after the words, beside Send now's row
    expect(document.querySelector(".queue-item")?.lastElementChild?.className).toBe("queue-when");
    await act(async () => root?.render(strip(true)));
    expect(document.querySelectorAll(".queue-when")).toHaveLength(0);
  });

  test("Edit and Remove stand in the row's tab order before Send now, held together apart from it", async () => {
    await mount(
      <QueueStrip
        items={messages(1)}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
      />,
    );
    const row = document.querySelector(".queue-item");
    const acts = [...(row?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    expect(acts.map((b) => txt(b).trim())).toEqual(["Edit", "Remove", "Send now"]);
    // in the DOM, focusable, never taken out of the tab order: no tabindex, inert, hidden or disabled
    for (const b of acts) {
      expect(b.tabIndex).toBe(0);
      expect(b.disabled).toBe(false);
      expect(b.closest("[inert], [hidden], [aria-hidden='true']")).toBeNull();
    }
    // the two that come in sit together, apart from Send now, so they can stand over the line's end
    const more = row?.querySelector(".queue-more");
    expect([...(more?.querySelectorAll("button") ?? [])].map((b) => txt(b).trim())).toEqual([
      "Edit",
      "Remove",
    ]);
    expect(more?.contains(row?.querySelector(".queue-send") ?? null)).toBe(false);
    // Edit takes focus as Tab would give it, first in the row
    acts[0]?.focus();
    expect(document.activeElement).toBe(acts[0]);
  });

  test("one message says it goes once the answer is done; an empty queue shows nothing", async () => {
    await mount(
      <QueueStrip
        items={messages(1)}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
      />,
    );
    expect(txt(document.querySelector(".queue-say"))).toBe(
      "1 queued, sent once this answer is done.",
    );
    expect(document.querySelector(".queue-fold")).toBeNull();
    await act(async () =>
      root?.render(
        <QueueStrip items={[]} onEdit={none} onRemove={none} onSendNow={none} onSendNext={none} />,
      ),
    );
    expect(document.querySelector(".queue")).toBeNull();
  });

  test("a full queue says so on its one line", async () => {
    await mount(
      <QueueStrip
        items={messages(QUEUE_CAP)}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
      />,
    );
    expect(txt(document.querySelector(".queue-say"))).toBe(
      "10 queued, sent in order. The queue holds 10.",
    );
    expect(txt(document.querySelector(".queue-fold"))).toBe("8 more");
  });

  test("held after Stop, the queue says why, and Send next sends", async () => {
    let next = 0;
    await mount(
      <QueueStrip
        items={messages(2)}
        held={{ kind: "stopped", at: "4:32 pm" }}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={() => (next += 1)}
      />,
    );
    expect(txt(document.querySelector(".queue-say"))).toBe(
      "The queue is held. You stopped the answer at 4:32 pm, so nothing more is sent until you send.",
    );
    expect(document.querySelector(".queue")?.hasAttribute("data-held")).toBe(true);
    await press("Send next");
    expect(next).toBe(1);
  });

  test("Edit saves the new words, an emptied edit can't be saved, and Remove and Send now name their message", async () => {
    const edits: [string, string][] = [];
    const removed: string[] = [];
    const sent: string[] = [];
    await mount(
      <QueueStrip
        items={messages(2)}
        onEdit={(id, text) => edits.push([id, text])}
        onRemove={(id) => removed.push(id)}
        onSendNow={(id) => sent.push(id)}
        onSendNext={none}
      />,
    );
    const first = document.querySelector(".queue-item");
    await act(async () => first?.querySelectorAll<HTMLButtonElement>("button")[2]?.click());
    await act(async () =>
      document
        .querySelectorAll<HTMLButtonElement>(".queue-item")[1]
        ?.querySelectorAll("button")[1]
        ?.click(),
    );
    expect(sent).toEqual(["q1"]);
    expect(removed).toEqual(["q2"]);
    await act(async () =>
      document.querySelector<HTMLButtonElement>(".queue-item .queue-more-act")?.click(),
    );
    const field = document.querySelector<HTMLTextAreaElement>(".queue-edit");
    expect(document.querySelector("label[for='queue-edit-q1']")?.textContent).toBe(
      "Edit queued message 1",
    );
    const setValue = (v: string) =>
      field !== null && Reflect.set(HTMLTextAreaElement.prototype, "value", v, field);
    await act(async () => {
      setValue("   ");
      field?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(
      [...document.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => b.textContent === "Save",
      )?.disabled,
    ).toBe(true);
    await act(async () => {
      setValue(" Check the annexures. ");
      field?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("Save");
    // the words as written, as Ask sends them
    expect(edits).toEqual([["q1", " Check the annexures. "]]);
    expect(document.querySelector(".queue-edit")).toBeNull();
  });
});

const IDS = {
  row: "queued",
  edit: "queued-edit",
  remove: "queued-remove",
  sendNow: "queued-send-now",
  sendNext: "send-next",
  say: "queue-say",
  note: "queue-error",
};
const byId = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];

describe("the queue's hooks, the held queue with no stop to name, a refused press, and focus", () => {
  test("testIds land on the rows (with their turn), the acts, Send next and the head", async () => {
    const items = messages(2).map((m, i) => ({ ...m, turn: `t${i + 1}` }));
    await mount(
      <QueueStrip
        items={items}
        held={{ kind: "stopped", at: "4:32 pm" }}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
        testIds={IDS}
      />,
    );
    expect(byId("queued").map((r) => r.dataset["turn"])).toEqual(["t1", "t2"]);
    expect(byId("queued-edit")).toHaveLength(2);
    expect(byId("queued-remove")).toHaveLength(2);
    expect(byId("queued-send-now")).toHaveLength(2);
    expect(txt(byId("send-next")[0])).toBe("Send next");
    expect(byId("queue-say")[0]?.getAttribute("role")).toBe("status");
    // no hooks by default
    await act(async () =>
      root?.render(
        <QueueStrip
          items={items}
          onEdit={none}
          onRemove={none}
          onSendNow={none}
          onSendNext={none}
        />,
      ),
    );
    expect(document.querySelector("[data-testid]")).toBeNull();
  });

  test("held with no stop to name: the count alone, the cap line at ten, and Send next", async () => {
    await mount(
      <QueueStrip
        items={messages(QUEUE_CAP)}
        held={{ kind: "held" }}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
      />,
    );
    expect(txt(document.querySelector(".queue-say"))).toBe("10 queued. The queue holds 10.");
    expect(document.querySelector(".queue")?.hasAttribute("data-held")).toBe(true);
    expect(document.querySelector(".queue-next")).not.toBeNull();
    // one held message: no "sent once this answer is done", as nothing goes until the lawyer sends
    await act(async () =>
      root?.render(
        <QueueStrip
          items={messages(1)}
          held={{ kind: "held" }}
          onEdit={none}
          onRemove={none}
          onSendNow={none}
          onSendNext={none}
        />,
      ),
    );
    expect(txt(document.querySelector(".queue-say"))).toBe("1 queued.");
    expect(document.querySelector(".queue-next")).not.toBeNull();
  });

  test("the fold row names the list it opens", async () => {
    await mount(
      <QueueStrip
        items={messages(4)}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
      />,
    );
    const fold = document.querySelector(".queue-fold");
    const list = document.querySelector(".queue-list");
    expect(list?.id).not.toBe("");
    expect(fold?.getAttribute("aria-controls")).toBe(list?.id);
  });

  test("a refused press's words join the head's status line with their code", async () => {
    await mount(
      <QueueStrip
        items={messages(2)}
        note={{ words: mt("en", "That message had already gone."), code: "thread.turn_not_queued" }}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
        testIds={IDS}
      />,
    );
    const note = byId("queue-error")[0];
    expect(txt(note)).toBe("That message had already gone.");
    expect(note?.dataset["code"]).toBe("thread.turn_not_queued");
    expect(note?.closest('[role="status"]')).toBe(byId("queue-say")[0]);
  });

  test("a row Remove or Send now took away hands the focus to the next row's Send now, else out", async () => {
    let out = 0;
    const strip = (items: QueuedMessage[]) => (
      <QueueStrip
        items={items}
        onEdit={none}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
        onFocusOut={() => (out += 1)}
        testIds={IDS}
      />
    );
    const all = messages(3);
    await mount(strip(all));
    byId("queued-remove")[0]!.focus();
    await act(async () => byId("queued-remove")[0]!.click());
    await act(async () => root?.render(strip(all.slice(1))));
    expect(document.activeElement).toBe(byId("queued-send-now")[0]);
    // the last one's Send now: no row follows
    await act(async () => byId("queued-send-now")[1]!.click());
    await act(async () => root?.render(strip(all.slice(1, 2))));
    expect(out).toBe(1);
    // a row that goes without a press moves no focus
    byId("queued-edit")[0]!.focus();
    await act(async () => root?.render(strip([])));
    expect(out).toBe(1);
  });
});

describe("editing a queued message", () => {
  const editFirst = async (onEdit: (id: string, text: string, refused: () => void) => void) => {
    await mount(
      <QueueStrip
        items={messages(1)}
        onEdit={onEdit}
        onRemove={none}
        onSendNow={none}
        onSendNext={none}
        testIds={IDS}
      />,
    );
    await act(async () => byId("queued-edit")[0]!.click());
    return document.querySelector<HTMLTextAreaElement>(".queue-edit")!;
  };
  const typeIn = (field: HTMLTextAreaElement, v: string) =>
    act(async () => {
      Reflect.set(HTMLTextAreaElement.prototype, "value", v, field);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const key = (field: HTMLTextAreaElement, init: KeyboardEventInit) =>
    act(async () => {
      field.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
      );
    });

  test("Enter while an input method composes saves nothing; Enter after it does", async () => {
    const edits: string[] = [];
    const field = await editFirst((_id, text) => edits.push(text));
    await typeIn(field, "Check the सम्मन");
    await key(field, { key: "Enter", isComposing: true });
    await key(field, { key: "Enter", keyCode: 229 });
    expect(edits).toEqual([]);
    expect(document.querySelector(".queue-edit")).not.toBeNull();
    await key(field, { key: "Enter" });
    expect(edits).toEqual(["Check the सम्मन"]);
  });

  test("after Save or Escape the focus is back on the row's Edit", async () => {
    let field = await editFirst(none);
    await typeIn(field, "New words.");
    await key(field, { key: "Enter" });
    expect(document.activeElement).toBe(byId("queued-edit")[0]);
    await act(async () => byId("queued-edit")[0]!.click());
    field = document.querySelector<HTMLTextAreaElement>(".queue-edit")!;
    expect(document.activeElement).toBe(field);
    await key(field, { key: "Escape" });
    expect(document.activeElement).toBe(byId("queued-edit")[0]);
  });

  test("a refused edit opens the field again holding the words", async () => {
    let refuse = () => {};
    const field = await editFirst((_id, _text, refused) => (refuse = refused));
    await typeIn(field, "Kept words.");
    await key(field, { key: "Enter" });
    expect(document.querySelector(".queue-edit")).toBeNull();
    await act(async () => refuse());
    expect(document.querySelector<HTMLTextAreaElement>(".queue-edit")?.value).toBe("Kept words.");
  });
});

describe("steering the running answer", () => {
  test("Send now and Queue are quiet buttons on the line above the field, and Enter queues", async () => {
    await mount(
      <SteerHint
        text={mt(
          "en",
          "Enter sends your words when {name} finishes. Send now stops the answer and sends them.",
          { name: "Claude" },
        )}
        onSendNow={none}
        onQueue={none}
        full
      />,
    );
    expect(txt(document.querySelector(".steer-hint-text"))).toBe(
      "Enter sends your words when Claude finishes. Send now stops the answer and sends them.",
    );
    // Send now carries the send arrow, 16 px and hidden from assistive technology; the word names the button
    const sendNow = document.querySelector<HTMLButtonElement>(".steer-hint .mat-send-now");
    const arrow = sendNow?.querySelector("svg");
    expect(arrow?.getAttribute("aria-hidden")).toBe("true");
    expect(arrow?.getAttribute("width")).toBe("16");
    expect(arrow?.getAttribute("height")).toBe("16");
    expect(sendNow?.querySelectorAll("svg")).toHaveLength(1);
    expect(txt(sendNow).trim()).toBe("Send now");
    expect(sendNow?.getAttribute("aria-label")).toBeNull();
    const queue = document.querySelector<HTMLButtonElement>(".steer-hint .mat-queue");
    expect(queue?.getAttribute("aria-keyshortcuts")).toBe("Enter");
    expect(queue?.className).not.toContain("bg-primary");
    // a full queue takes no more
    expect(queue?.disabled).toBe(true);
  });

  test("words the answer hasn't taken in wait as a slip saying when they go, with Send now", async () => {
    const sent = vi.fn();
    await mount(
      <SteerWaiting
        text="Deal with the notice first."
        when={mt("en", "Sends when {name} finishes", { name: "Claude" })}
        onSendNow={sent}
        note={{ words: mt("en", "That message had already gone."), code: "thread.turn_not_queued" }}
      />,
    );
    expect(document.querySelector(".steer-mark")).toBeNull();
    expect(txt(document.querySelector(".steer-wait .steer-mark-text"))).toBe(
      "Deal with the notice first.",
    );
    expect(txt(document.querySelector(".steer-wait-when"))).toBe(
      "Sends when Claude finishes" + "That message had already gone.",
    );
    const sendNow = document.querySelector<HTMLButtonElement>(".steer-wait .queue-send");
    expect(txt(sendNow)).toBe("Send now");
    await act(async () => sendNow!.click());
    expect(sent).toHaveBeenCalledTimes(1);
  });

  test("the lawyer's words stand in the answer, and a search moved aside is explained", async () => {
    await mount(
      <>
        <SteerMark
          who={mt("en", "You, {time}, while Clauseo answered", { time: "4:35 pm" })}
          text="Deal with the notice first."
        />
        <SteerNote
          text={mt(
            "en",
            "Your words at {time} came in while Clauseo searched Indian Kanoon for {what}. That search carried on in the background, finished at {done}, and this answer uses it.",
            {
              time: "4:35 pm",
              what: "judgments on limitation",
              done: "4:36 pm",
            },
          )}
          found={[{ at: "4:36 pm", what: "Acme Ltd v. State, (2001) 1 ABC 1" }]}
        />
      </>,
    );
    expect(txt(document.querySelector(".steer-mark"))).toContain("Deal with the notice first.");
    expect(txt(document.querySelector(".steer-note"))).toContain(
      "That search carried on in the background",
    );
  });
});

test("another conversation's wait says until when, and offers Queue or Stop the other", async () => {
  const pressed: string[] = [];
  await mount(
    <OtherConversationWait
      title="Draft plaint"
      by="4:41 pm"
      onQueue={() => pressed.push("queue")}
      onStopOther={() => pressed.push("stop")}
    />,
  );
  expect(txt(document.querySelector(".queue-wait-head"))).toBe(
    "Waiting for 'Draft plaint' to finish, by 4:41 pm",
  );
  await press("Stop the other");
  await press("Queue");
  expect(pressed).toEqual(["stop", "queue"]);
});

test("with no time the wait says only what it waits for, and names no clock", async () => {
  await mount(
    <OtherConversationWait
      title="Draft plaint"
      onQueue={none}
      onStopOther={none}
      testIds={{ section: "other-wait", stop: "stop-other", queue: "queue" }}
    />,
  );
  const section = document.querySelector('[data-testid="other-wait"]');
  expect(txt(section?.querySelector(".queue-wait-head"))).toBe(
    "Waiting for 'Draft plaint' to finish.",
  );
  expect(txt(section)).not.toMatch(/\d|by /);
  expect(document.querySelector('[data-testid="stop-other"]')?.textContent).toBe("Stop the other");
  expect(document.querySelector('[data-testid="queue"]')?.textContent).toBe("Queue");
});

test("without onQueue only Stop the other shows; a disabled Queue takes no press", async () => {
  await mount(<OtherConversationWait title="Draft plaint" onStopOther={none} />);
  expect([...document.querySelectorAll("button")].map((b) => txt(b))).toEqual(["Stop the other"]);
  await act(async () => root?.unmount());
  const pressed: string[] = [];
  root = createRoot(host!);
  await act(async () =>
    root?.render(
      <OtherConversationWait
        title="Draft plaint"
        onQueue={() => pressed.push("queue")}
        queueDisabled
        onStopOther={none}
      />,
    ),
  );
  await press("Queue");
  expect(pressed).toEqual([]);
});

test("without the heading the wait keeps its second line and Stop the other; it names nothing twice", async () => {
  await mount(<OtherConversationWait title="Draft plaint" heading={false} onStopOther={none} />);
  expect(document.querySelector(".queue-wait-head")).toBeNull();
  expect(txt(document.querySelector(".queue-say"))).toBe(
    "One conversation changes a matter's documents at a time. Your message is ready to go.",
  );
  expect([...document.querySelectorAll("button")].map((x) => txt(x))).toEqual(["Stop the other"]);
  expect(document.querySelector(".queue-wait")?.getAttribute("aria-label")).toBeNull();
  expect(document.querySelector('[role="status"]')).toBeNull();
});

test("the title-only wait has its Hindi", () => {
  expect(mt("hi", "Waiting for '{title}' to finish.", { title: "x" })).toBe(
    "'x' के पूरा होने की प्रतीक्षा है।",
  );
});
