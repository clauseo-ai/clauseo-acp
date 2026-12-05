// The bring-in model (bring-in.ts) over a scripted host: a path in the field offers a copy, whose press previews every
// candidate, takes the longest that exists, previews it alone, brings it in and puts its name in the path's place; a
// Cancel in the native confirm leaves the field and the offer as they were; a refusal says why; a drop brings in what is
// ready, names it at the field's end and says what couldn't come in; a copy that fails part way names what came in; with
// no matter, or too many, a drop does nothing.
import { describe, expect, test } from "vitest";
import type {
  BringInItem,
  BringInPreview,
  CommandEnvelope,
  HostQuery,
  MatterId,
  QueryResult,
} from "../../transport/protocol.ts";
import { BringIn, DROP_MAX, NONE_LEFT_OUT } from "./bring-in.ts";

const MATTER = "01900000-0000-7000-8000-000000000001" as MatterId;

const ready = (
  from: string,
  to: string,
  extra: Partial<{
    folder: boolean;
    left_out: number;
    left_out_big: number;
    left_out_names: number;
  }> = {},
): BringInItem => ({
  from,
  name: to,
  plan: {
    ready: {
      to,
      folder: extra.folder ?? false,
      files: 1,
      bytes: 5,
      left_out: extra.left_out ?? 0,
      left_out_big: extra.left_out_big ?? 0,
      left_out_names: extra.left_out_names ?? 0,
    },
  },
});
const refused = (
  from: string,
  name: string,
  why: BringInItem["plan"] extends infer P
    ? P extends { refused: { why: infer W } }
      ? W
      : never
    : never,
): BringInItem => ({
  from,
  name,
  plan: { refused: { why } },
});

/** A host answering each preview by `answer`, and each bring_in by `bring` (a throw refuses it). */
function rig(answer: (from: readonly string[]) => BringInItem[], bring: () => void = () => {}) {
  const queries: (readonly string[])[] = [];
  const commands: CommandEnvelope[] = [];
  let typed = "";
  const appended: string[] = [];
  const transport = {
    query: async (q: HostQuery): Promise<QueryResult> => {
      if (typeof q !== "object" || !("preview_bring_in" in q) || q.preview_bring_in === undefined)
        throw new Error("no");
      const from = q.preview_bring_in.from;
      queries.push(from);
      const items = answer(from);
      const preview: BringInPreview = items.some((i) => "ready" in i.plan)
        ? { token: `t${queries.length}`, items }
        : { items };
      return { bring_in_preview: preview };
    },
    dispatch: async (c: CommandEnvelope) => {
      commands.push(c);
      bring();
      return "done" as const;
    },
  };
  const model = new BringIn(transport, {
    typed: () => typed,
    setTyped: (t) => {
      typed = t;
    },
    append: (t) => appended.push(t),
    mention: () => {},
  });
  model.setMatter(MATTER);
  return {
    model,
    queries,
    commands,
    appended,
    type: (t: string) => {
      typed = t;
      model.typed(t);
    },
    typed: () => typed,
  };
}

describe("a path in the field", () => {
  test("is offered, and its press brings in the longest candidate that exists, named in its place", async () => {
    const r = rig((from) =>
      from.map((p) =>
        p === "/Users/m/Smith v Jones/Lease.pdf"
          ? ready(p, "Lease.pdf")
          : refused(p, p.split("/").pop() ?? p, "not_found"),
      ),
    );
    r.type("Summarise /Users/m/Smith v Jones/Lease.pdf please");
    // the words can't say where the path ends: the offer names the one candidate that ends in an extension
    expect(r.model.view()).toEqual({ kind: "offer", name: "Lease.pdf" });
    await r.model.bringTyped();
    // every candidate, then the chosen one alone, so the token covers it only
    expect(r.queries[0]?.length).toBe(4);
    expect(r.queries[1]).toEqual(["/Users/m/Smith v Jones/Lease.pdf"]);
    expect(r.commands.map((c) => c.command)).toEqual([
      { bring_in: { matter: MATTER, token: "t2" } },
    ]);
    expect(r.typed()).toBe("Summarise “Lease.pdf” please");
    expect(r.model.view()).toEqual({
      kind: "done",
      names: ["Lease.pdf"],
      leftOut: NONE_LEFT_OUT,
      refused: [],
    });
  });

  test("a Cancel in the confirm leaves the field and the offer as they were", async () => {
    const r = rig(
      (from) => from.map((p) => ready(p, "Lease.pdf")),
      () => {
        throw { code: "matter.bring_in_declined", message: "cancel", retryable: false };
      },
    );
    r.type("/Users/m/Lease.pdf");
    await r.model.bringTyped();
    expect(r.typed()).toBe("/Users/m/Lease.pdf");
    expect(r.model.view()).toEqual({ kind: "offer", name: "Lease.pdf" });
  });

  test("a refusal says why and copies nothing; its close goes back to the offer", async () => {
    const r = rig((from) => from.map((p) => refused(p, ".ssh", "hidden")));
    r.type("~/.ssh/id_ed25519");
    await r.model.bringTyped();
    expect(r.commands).toEqual([]);
    expect(r.model.view()).toEqual({ kind: "refused", refused: [{ name: ".ssh", why: "hidden" }] });
    r.model.dismiss();
    expect(r.model.view().kind).toBe("offer");
  });

  test("a stale preview or a failed copy shows the host's code", async () => {
    const r = rig(
      (from) => from.map((p) => ready(p, "Lease.pdf")),
      () => {
        throw { code: "matter.bring_in_stale", message: "used", retryable: false };
      },
    );
    r.type("/Users/m/Lease.pdf");
    await r.model.bringTyped();
    expect(r.model.view()).toEqual({ kind: "failed", code: "matter.bring_in_stale" });
  });

  test("a place named with no path gets the hint; plain words get nothing", () => {
    const r = rig(() => []);
    r.type("use the notice on my desktop");
    expect(r.model.view()).toEqual({ kind: "hint" });
    r.type("use the notice in this matter");
    expect(r.model.view()).toEqual({ kind: "idle" });
  });
});

describe("a drop on the window", () => {
  test("brings in what is ready, names it at the field's end, and says what couldn't come in", async () => {
    const r = rig((from) => [
      ready(from[0] ?? "", "Exhibits", {
        folder: true,
        left_out: 2,
        left_out_big: 1,
        left_out_names: 3,
      }),
      refused(from[1] ?? "", "AGENTS.md", "instructions"),
    ]);
    r.model.dragging(true);
    expect(r.model.view()).toEqual({ kind: "drag" });
    await r.model.dropped(["/Users/m/Exhibits", "/Users/m/AGENTS.md"]);
    expect(r.appended).toEqual(["“Exhibits”"]);
    expect(r.model.view()).toEqual({
      kind: "done",
      names: ["Exhibits"],
      leftOut: { hidden: 2, big: 1, names: 3 },
      refused: [{ name: "AGENTS.md", why: "instructions" }],
    });
  });

  test("a copy that failed part way names what came in, at the field's end too", async () => {
    const r = rig(
      (from) => from.map((p) => ready(p, p.split("/").pop() ?? p)),
      () => {
        throw {
          code: "matter.bring_in_failed",
          message: "disk",
          retryable: true,
          files: ["Lease.pdf"],
        };
      },
    );
    await r.model.dropped(["/Users/m/Lease.pdf", "/Users/m/Will.pdf"]);
    expect(r.model.view()).toEqual({
      kind: "partial",
      placed: ["Lease.pdf"],
      of: 2,
      refused: [],
    });
    expect(r.appended).toEqual(["“Lease.pdf”"]);
  });

  test("a copy that failed before anything came in shows the host's code", async () => {
    const r = rig(
      (from) => from.map((p) => ready(p, p.split("/").pop() ?? p)),
      () => {
        throw { code: "matter.bring_in_failed", message: "disk", retryable: true };
      },
    );
    await r.model.dropped(["/Users/m/Lease.pdf", "/Users/m/Will.pdf"]);
    expect(r.model.view()).toEqual({ kind: "failed", code: "matter.bring_in_failed" });
    expect(r.appended).toEqual([]);
  });

  test("with no matter open, or more than the limit, nothing is asked", async () => {
    const r = rig((from) => from.map((p) => ready(p, "x")));
    r.model.setMatter(null);
    await r.model.dropped(["/Users/m/a.pdf"]);
    expect(r.model.view()).toEqual({ kind: "no_matter" });
    r.model.setMatter(MATTER);
    await r.model.dropped(Array.from({ length: DROP_MAX + 1 }, (_, n) => `/Users/m/${n}.pdf`));
    expect(r.model.view()).toEqual({ kind: "too_many", via: "drop" });
    expect(r.queries).toEqual([]);
  });

  test("a drag leaving the window puts back what the words ask for", () => {
    const r = rig(() => []);
    r.type("/Users/m/Lease.pdf");
    r.model.dragging(true);
    r.model.dragging(false);
    expect(r.model.view()).toEqual({ kind: "offer", name: "Lease.pdf" });
  });
});

test("an unquoted folder path with a space is offered by no name, as the words can't tell where it ends", () => {
  const r = rig(() => []);
  r.type("look at /Users/m/Smith v Jones");
  expect(r.model.view()).toEqual({ kind: "offer", name: null });
  r.type('look at "/Users/m/Smith v Jones"');
  expect(r.model.view()).toEqual({ kind: "offer", name: "Smith v Jones" });
});

test("a drag over and away while a line stands brings that line back", async () => {
  const r = rig((from) => from.map((p) => ready(p, "Lease.pdf")));
  await r.model.dropped(["/Users/m/Lease.pdf"]);
  const done = r.model.view();
  expect(done.kind).toBe("done");
  r.model.dragging(true);
  expect(r.model.view()).toEqual({ kind: "drag" });
  r.model.dragging(false);
  expect(r.model.view()).toBe(done);
});
