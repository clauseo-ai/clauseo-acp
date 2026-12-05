// Attach files in the bring-in model (bring-in.ts) over a scripted host: the native picker's answer, then the copy.
// Closed with nothing chosen, nothing is sent and no line stands; files chosen are brought in by the preview's token,
// and each copy the matter lists is put in the field as an `@` token, the rest by quoted name; more than 20 says so; a
// second picker already open says nothing; any other refusal says why; with no matter open, the line says to open one.
// A copy refused because the matter is busy is held: Try again waits until the matter is free, then brings it in by the
// same token. A drop while the picker is open brings nothing in and says to drop again.
import { expect, test } from "vitest";
import type { MentionItem } from "@clauseo/components/clauseo/composer.tsx";
import type {
  BringInPicked,
  CommandEnvelope,
  HostError,
  HostQuery,
  MatterId,
  QueryResult,
} from "../../transport/protocol.ts";
import { BringIn } from "./bring-in.ts";

const MATTER = "01900000-0000-7000-8000-000000000001" as MatterId;

/** The host's refusal by `code`. */
const refusal = (code: string): HostError =>
  ({ code, message: code, retryable: false }) as unknown as HostError;

const lease: MentionItem = { id: "f1", label: "Lease.pdf", text: "Lease.pdf" };

/** A host whose picker answers `picked` (or refuses with `refuse`, or waits for `pickAnswer`); the matter lists
 * `listed`; `bringRefusals` refuses the next copies, one each. */
function rig(
  picked: BringInPicked | null,
  refuse?: HostError,
  listed: MentionItem[] = [lease],
  bringRefusals: HostError[] = [],
  pickAnswer?: Promise<BringInPicked>,
) {
  const queries: HostQuery[] = [];
  const commands: CommandEnvelope[] = [];
  const mentioned: (readonly MentionItem[])[] = [];
  const appended: string[] = [];
  const transport = {
    query: async (q: HostQuery): Promise<QueryResult> => {
      queries.push(q);
      if (refuse !== undefined) throw refuse;
      if (pickAnswer !== undefined) return { bring_in_picked: await pickAnswer };
      return { bring_in_picked: picked! };
    },
    dispatch: async (c: CommandEnvelope) => {
      commands.push(c);
      const refused = bringRefusals.shift();
      if (refused !== undefined) throw refused;
      return "done" as const;
    },
  };
  const model = new BringIn(
    transport,
    {
      typed: () => "",
      setTyped: () => {},
      append: (t) => appended.push(t),
      mention: (items) => mentioned.push(items),
    },
    async (_matter, paths) => listed.filter((item) => paths.includes(item.text)),
  );
  model.setMatter(MATTER);
  return { model, queries, commands, mentioned, appended };
}

const ready = (to: string) => ({
  from: `/Users/mehra/Desktop/${to}`,
  name: to,
  plan: {
    ready: {
      to,
      folder: false,
      files: 1,
      bytes: 5,
      left_out: 0,
      left_out_big: 0,
      left_out_names: 0,
    },
  },
});

test("a closed picker sends nothing more and leaves no line", async () => {
  const r = rig("cancelled");
  await r.model.attach();
  expect(r.queries).toEqual([{ pick_bring_in: { matter: MATTER } }]);
  expect(r.commands).toHaveLength(0);
  expect(r.model.view()).toEqual({ kind: "idle" });
});

test("files chosen come in by the token, the listed one as an @ token and the other by name", async () => {
  const r = rig({ picked: { token: "t1", items: [ready("Lease.pdf"), ready("Notes.docx")] } });
  await r.model.attach();
  expect(r.commands.map((c) => c.command)).toEqual([{ bring_in: { matter: MATTER, token: "t1" } }]);
  expect(r.mentioned).toEqual([[lease]]);
  expect(r.appended).toEqual(["“Notes.docx”"]);
  const view = r.model.view();
  expect(view.kind === "done" ? view.names : null).toEqual(["Lease.pdf", "Notes.docx"]);
});

test("a refused file is said, and nothing copies when none can come in", async () => {
  const r = rig({
    picked: { items: [{ from: "/x/.ssh", name: ".ssh", plan: { refused: { why: "hidden" } } }] },
  });
  await r.model.attach();
  expect(r.commands).toHaveLength(0);
  expect(r.model.view()).toEqual({ kind: "refused", refused: [{ name: ".ssh", why: "hidden" }] });
});

test("more than 20 says so; a picker open already says nothing; another refusal says why", async () => {
  const many = rig({ too_many: { picked: 25 } });
  await many.model.attach();
  expect(many.model.view()).toEqual({ kind: "too_many", via: "attach" });
  const open = rig(null, refusal("matter.bring_in_declined"));
  await open.model.attach();
  expect(open.model.view()).toEqual({ kind: "idle" });
  const busy = rig(null, refusal("matter.turn_running"));
  await busy.model.attach();
  expect(busy.model.view()).toEqual({ kind: "failed", code: "matter.turn_running" });
});

test("with no matter open, the line says to open one and no picker opens", async () => {
  const r = rig("cancelled");
  r.model.setMatter(null);
  await r.model.attach();
  expect(r.queries).toHaveLength(0);
  expect(r.model.view()).toEqual({ kind: "no_matter" });
});

test("a copy refused while the matter is busy is held: Try again waits until it is free, then uses the same token", async () => {
  const r = rig(
    { picked: { token: "t1", items: [ready("Lease.pdf")] } },
    undefined,
    [lease],
    [refusal("matter.turn_running")],
  );
  // another conversation started answering while the picker was open
  r.model.setMatterBusy(true);
  await r.model.attach();
  expect(r.model.view()).toEqual({ kind: "held", free: false });
  expect(r.mentioned).toEqual([]);
  // typing changes nothing while the line stands, and Try again does nothing while the matter is busy
  r.model.typed("see the lease");
  await r.model.retry();
  expect(r.commands).toHaveLength(1);
  r.model.setMatterBusy(false);
  expect(r.model.view()).toEqual({ kind: "held", free: true });
  await r.model.retry();
  const token = { bring_in: { matter: MATTER, token: "t1" } };
  expect(r.commands.map((c) => c.command)).toEqual([token, token]);
  expect(r.mentioned).toEqual([[lease]]);
  expect(r.model.view().kind).toBe("done");
  // nothing held after it: a second Try again sends nothing
  await r.model.retry();
  expect(r.commands).toHaveLength(2);
});

test("closing a held copy's line lets it go", async () => {
  const r = rig(
    { picked: { token: "t1", items: [ready("Lease.pdf")] } },
    undefined,
    [lease],
    [refusal("matter.turn_running")],
  );
  await r.model.attach();
  expect(r.model.view()).toEqual({ kind: "held", free: true });
  r.model.dismiss();
  expect(r.model.view()).toEqual({ kind: "idle" });
  await r.model.retry();
  expect(r.commands).toHaveLength(1);
});

test("a drop while the picker is open brings nothing in and says to drop again once it is closed", async () => {
  let answer: (p: BringInPicked) => void = () => {};
  const waiting = new Promise<BringInPicked>((resolve) => {
    answer = resolve;
  });
  const r = rig(null, undefined, [lease], [], waiting);
  const attaching = r.model.attach();
  await r.model.dropped(["/Users/mehra/Desktop/Notes.docx"]);
  expect(r.model.view()).toEqual({ kind: "picker_open" });
  // no preview of the drop was asked for: only the picker
  expect(r.queries).toEqual([{ pick_bring_in: { matter: MATTER } }]);
  answer("cancelled");
  await attaching;
  expect(r.commands).toHaveLength(0);
});
