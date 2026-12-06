// @vitest-environment happy-dom
// Where two cells' borders meet, the one Word draws, drawn once: on the sample with a red boxed cell in a gridded
// table, a header row with a heavy bottom line, a cell with no borders in a gridded table, and merged cells (each as
// Word draws it, measured at 200%).
import { expect, test } from "vitest";
import { parseDocx } from "@clauseo/components/docx/docx.ts";
import type { Doc } from "@clauseo/components/docx/model.ts";
import { tableEdges } from "@clauseo/components/docx/samples-third.ts";
import type { Env } from "./build.ts";
import { tableEl, winner } from "./table.ts";

function envOf(doc: Doc): Env {
  return {
    doc,
    pfNow: { rf: 0 },
    fonts: { stack: () => "serif", line: () => 1.15 } as unknown as Env["fonts"],
    ink: () => 0,
    own: () => false,
    wid: () => 0,
    key: () => "",
    say: { picture: "", chart: "", diagram: "", open: "" },
    openInWord: () => {},
    measure: () => 0,
  } as unknown as Env;
}

/** Each drawn cell's top and left as drawn (a border, or a hairline drawn inside), by its words. */
async function edges() {
  const doc = await parseDocx(await tableEdges());
  const env = envOf(doc);
  const out = new Map<string, { top: string; left: string; bottom: string; right: string }>();
  for (const b of doc.body) {
    if (b.k !== "tbl") continue;
    const el = tableEl(b, env, (x) => {
      const p = document.createElement("p");
      p.textContent = x.k === "p" ? x.r.map((r) => ("x" in r ? r.x : "")).join("") : "";
      return p;
    });
    for (const td of el.querySelectorAll("td")) {
      const s = td.style;
      const shadow = s.getPropertyValue("box-shadow");
      const hair = (dir: "top" | "bottom") => {
        const m = new RegExp(
          `inset 0 ${dir === "top" ? "" : "-"}([\\d.]+)px 0 0 (#[0-9a-f]+)`,
        ).exec(shadow);
        return m === null ? null : `hair ${m[2]}`;
      };
      const line = (side: string) => {
        const v = s.getPropertyValue(`border-${side}`);
        return v === "" || v.startsWith("none") ? "none" : v;
      };
      out.set(td.textContent ?? "", {
        top: hair("top") ?? line("top"),
        bottom: hair("bottom") ?? line("bottom"),
        left: line("left"),
        right: line("right"),
      });
    }
  }
  return out;
}

test("the cell's own border wins over the table's where they meet, and is drawn once", async () => {
  const e = await edges();
  // b2's own red on all four sides: drawn by b2 (top, left) and by the cells below and right of it
  expect(e.get("b2 boxed red")?.top).toMatch(/c00000/);
  expect(e.get("b2 boxed red")?.left).toMatch(/c00000/);
  expect(e.get("b3")?.left).toMatch(/c00000/);
  expect(e.get("c2")?.top).toMatch(/c00000/);
  // and not drawn twice: the cells that share those edges draw nothing on them
  expect(e.get("a2")?.bottom).toBe("none");
  expect(e.get("b1")?.right).toBe("none");
  expect(e.get("b2 boxed red")?.right).toBe("none");
});

test("a header row's heavy bottom line is the one line under it: the grid's hairline below is not drawn too", async () => {
  const e = await edges();
  for (const w of ["d1", "d2", "d3"]) {
    expect(e.get(w)?.top).toMatch(/^3px solid/);
  }
  expect(e.get("Term")?.bottom).toBe("none");
});

test("a cell with no borders of its own keeps the lines its neighbours draw, as Word draws them", async () => {
  const e = await edges();
  expect(e.get("g2 no borders")?.top).toBe("hair #000000");
  expect(e.get("h2")?.top).toBe("hair #000000");
  expect(e.get("g3")?.left).not.toBe("none");
});

test("which border wins: a line over none, the cell's own over the table's, the heavier, the style, the darker", () => {
  const thin = { w: 1, s: "solid", c: "#000000" };
  const red = { w: 1, s: "solid", c: "#c00000" };
  const heavy = { w: 3, s: "solid", c: "#808080" };
  expect(winner({ s: undefined, own: true }, { s: thin, own: false })).toBe(thin);
  expect(winner({ s: red, own: true }, { s: thin, own: false })).toBe(red);
  expect(winner({ s: thin, own: false }, { s: heavy, own: false })).toBe(heavy);
  expect(winner({ s: { ...thin, s: "dotted" }, own: false }, { s: thin, own: false })).toBe(thin);
  expect(winner({ s: red, own: false }, { s: thin, own: false })).toBe(thin);
});
