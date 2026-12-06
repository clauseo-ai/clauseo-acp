// The drawing state an EMF or WMF plays its records into (GDI's device context: pens, brushes, fonts, the mapping from
// the picture's logical units to its frame), written out as SVG. SVG drawn through <img> runs no script and fetches
// nothing, and the page shows it as any picture. Only the parts of GDI pictures in Word files use are kept: lines,
// shapes, paths, words, bitmaps, the mapping and the world transform. Clipping and raster operations are left out.

export type Rgb = string;
type Pen = { k: "pen"; w: number; c: Rgb; none: boolean };
type Brush = { k: "brush"; c: Rgb; none: boolean; img?: string };
type Font = {
  k: "font";
  h: number;
  weight: number;
  italic: boolean;
  under: boolean;
  strike: boolean;
  face: string;
  angle: number;
};
export type Obj = Pen | Brush | Font | { k: "other" };

type M = [number, number, number, number, number, number];
const ID: M = [1, 0, 0, 1, 0, 0];

type State = {
  pen: Pen;
  brush: Brush;
  font: Font;
  text: Rgb;
  bk: Rgb;
  opaque: boolean;
  align: number;
  winOrg: [number, number];
  winExt: [number, number];
  vpOrg: [number, number];
  vpExt: [number, number];
  mapMode: number;
  world: M;
  fillRule: "evenodd" | "nonzero";
  at: [number, number];
};

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

/** A COLORREF (0x00bbggrr) as #rrggbb. */
export const rgb = (v: number): Rgb =>
  `#${[v & 255, (v >>> 8) & 255, (v >>> 16) & 255].map((n) => n.toString(16).padStart(2, "0")).join("")}`;

const r2 = (n: number) => Math.round(n * 100) / 100;

const STOCK: Readonly<Record<number, Obj>> = {
  0: { k: "brush", c: "#ffffff", none: false },
  1: { k: "brush", c: "#c0c0c0", none: false },
  2: { k: "brush", c: "#808080", none: false },
  3: { k: "brush", c: "#404040", none: false },
  4: { k: "brush", c: "#000000", none: false },
  5: { k: "brush", c: "#000000", none: true },
  6: { k: "pen", w: 1, c: "#ffffff", none: false },
  7: { k: "pen", w: 1, c: "#000000", none: false },
  8: { k: "pen", w: 1, c: "#000000", none: true },
};

const FONT: Font = {
  k: "font",
  h: 12,
  weight: 400,
  italic: false,
  under: false,
  strike: false,
  face: "Arial",
  angle: 0,
};

/** The device context and the SVG it draws. */
/** The most a point takes in a path's d: its letter, two coordinates of up to 14 characters each, a space. */
const POINT = 32;

export class Gdi {
  readonly objects = new Map<number, Obj>();
  #s: State = {
    pen: { k: "pen", w: 1, c: "#000000", none: false },
    brush: { k: "brush", c: "#ffffff", none: false },
    font: FONT,
    text: "#000000",
    bk: "#ffffff",
    opaque: true,
    align: 0,
    winOrg: [0, 0],
    winExt: [1, 1],
    vpOrg: [0, 0],
    vpExt: [1, 1],
    mapMode: 1,
    world: ID,
    fillRule: "evenodd",
    at: [0, 0],
  };
  readonly #saved: State[] = [];
  readonly #out: string[] = [];
  #path: string[] | null = null;
  /** Bounds of everything drawn, in device units, for a WMF with no frame of its own. */
  readonly drawn = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  /** Elements written, and the bytes of everything written (paths still being built included): either cap keeps a
   * hostile file from building a huge picture, a path of a million points as much as a million paths. */
  #count = 0;
  #bytes = 0;
  readonly #budget: number;
  static readonly MAX = 200_000;
  static readonly MAX_BYTES = 32 * 1024 * 1024;

  /** `budget`: the bytes the SVG may take, at most MAX_BYTES. */
  constructor(budget: number = Gdi.MAX_BYTES) {
    this.#budget = Math.max(Math.min(budget, Gdi.MAX_BYTES), 0);
  }

  get full(): boolean {
    return this.#count >= Gdi.MAX || this.#bytes >= this.#budget;
  }

  /** Whether `n` more bytes stay within the budget; where they don't, the budget is spent and nothing more is
   * written, so the picture never passes it. */
  #fits(n: number): boolean {
    if (this.full) return false;
    if (this.#bytes + n <= this.#budget) return true;
    this.#bytes = this.#budget;
    return false;
  }

  /** Charges `s` to the picture's bytes: false, and nothing written, where it would pass them. */
  #spend(s: string): boolean {
    if (!this.#fits(s.length)) return false;
    this.#bytes += s.length;
    return true;
  }

  // ---------- state ----------
  save(): void {
    if (this.#saved.length < 1024) this.#saved.push({ ...this.#s });
  }
  restore(n: number): void {
    // n < 0: that many back; n > 0: that saved level
    const at = n < 0 ? this.#saved.length + n : n - 1;
    if (at < 0 || at >= this.#saved.length) return;
    this.#s = this.#saved[at]!;
    this.#saved.length = at;
  }
  set winOrg(v: [number, number]) {
    this.#s.winOrg = v;
  }
  set winExt(v: [number, number]) {
    if (v[0] !== 0 && v[1] !== 0 && (this.#s.mapMode === 7 || this.#s.mapMode === 8))
      this.#s.winExt = v;
  }
  set vpOrg(v: [number, number]) {
    this.#s.vpOrg = v;
  }
  set vpExt(v: [number, number]) {
    if (v[0] !== 0 && v[1] !== 0 && (this.#s.mapMode === 7 || this.#s.mapMode === 8))
      this.#s.vpExt = v;
  }
  set mapMode(m: number) {
    this.#s.mapMode = m;
    // the metric modes: logical units of 0.1 mm, 0.01 mm, 0.01 in, 0.001 in or a twip, y up; as device units
    // here, a pixel at 96 per inch
    const per: Readonly<Record<number, number>> = {
      2: 96 / 254,
      3: 96 / 2540,
      4: 0.96,
      5: 0.096,
      6: 96 / 1440,
    };
    const k = per[m];
    if (k !== undefined) {
      this.#s.winExt = [1, 1];
      this.#s.vpExt = [k, -k];
    } else if (m === 1) {
      this.#s.winExt = [1, 1];
      this.#s.vpExt = [1, 1];
    }
  }
  set world(m: M) {
    this.#s.world = m;
  }
  modifyWorld(m: M, mode: number): void {
    const w = this.#s.world;
    const mul = (a: M, b: M): M => [
      a[0] * b[0] + a[1] * b[2],
      a[0] * b[1] + a[1] * b[3],
      a[2] * b[0] + a[3] * b[2],
      a[2] * b[1] + a[3] * b[3],
      a[4] * b[0] + a[5] * b[2] + b[4],
      a[4] * b[1] + a[5] * b[3] + b[5],
    ];
    if (mode === 1) this.#s.world = ID;
    else if (mode === 2) this.#s.world = mul(m, w);
    else if (mode === 3) this.#s.world = mul(w, m);
    else if (mode === 4) this.#s.world = m;
  }
  set textColor(c: Rgb) {
    this.#s.text = c;
  }
  set bkColor(c: Rgb) {
    this.#s.bk = c;
  }
  set bkMode(m: number) {
    this.#s.opaque = m === 2;
  }
  set textAlign(a: number) {
    this.#s.align = a;
  }
  set fillMode(m: number) {
    this.#s.fillRule = m === 2 ? "nonzero" : "evenodd";
  }
  select(id: number): void {
    const o = id >= 0x80000000 ? STOCK[id - 0x80000000] : this.objects.get(id);
    if (o === undefined) return;
    if (o.k === "pen") this.#s.pen = o;
    else if (o.k === "brush") this.#s.brush = o;
    else if (o.k === "font") this.#s.font = o;
  }

  // ---------- coordinates ----------
  /** A logical point in device units. */
  pt(x: number, y: number): [number, number] {
    const w = this.#s.world;
    const wx = x * w[0] + y * w[2] + w[4];
    const wy = x * w[1] + y * w[3] + w[5];
    const s = this.#s;
    const dx = ((wx - s.winOrg[0]) * s.vpExt[0]) / s.winExt[0] + s.vpOrg[0];
    const dy = ((wy - s.winOrg[1]) * s.vpExt[1]) / s.winExt[1] + s.vpOrg[1];
    const d = this.drawn;
    if (dx < d.x0) d.x0 = dx;
    if (dy < d.y0) d.y0 = dy;
    if (dx > d.x1) d.x1 = dx;
    if (dy > d.y1) d.y1 = dy;
    return [r2(dx), r2(dy)];
  }
  /** A logical length along x in device units. */
  len(v: number): number {
    const s = this.#s;
    const scale = Math.hypot(s.world[0], s.world[1]) * Math.abs(s.vpExt[0] / s.winExt[0]);
    return Math.abs(v * scale);
  }
  get at(): [number, number] {
    return this.#s.at;
  }
  set at(p: [number, number]) {
    this.#s.at = p;
  }

  // ---------- drawing ----------
  #emit(el: string): void {
    if (!this.#spend(el)) return;
    this.#count++;
    this.#out.push(el);
  }
  /** A piece of the path being built, charged as it is added. */
  #piece(d: string): void {
    if (this.#path !== null && this.#spend(d)) this.#path.push(d);
  }
  #paint(fill: boolean, stroke: boolean): string {
    const s = this.#s;
    const f = fill && !s.brush.none ? s.brush.c : "none";
    const st = stroke && !s.pen.none ? s.pen.c : "none";
    const w = r2(Math.max(this.len(s.pen.w), 0.75));
    return ` fill="${f}" fill-rule="${s.fillRule}" stroke="${st}"${st === "none" ? "" : ` stroke-width="${w}"`}`;
  }
  /** Points as a path's d, from logical points; null, and nothing built, where the most it could take would pass the
   * budget (POINT bytes a point). */
  #d(points: readonly [number, number][], close: boolean): string | null {
    if (!this.#fits(points.length * POINT + 1)) return null;
    const d = points
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${this.pt(x, y).join(" ")}`)
      .join("");
    return close ? `${d}Z` : d;
  }
  polygon(points: readonly [number, number][]): void {
    if (points.length < 2) return;
    const d = this.#d(points, true);
    if (d === null) return;
    if (this.#path !== null) this.#piece(d);
    else this.#emit(`<path d="${d}"${this.#paint(true, true)}/>`);
  }
  polyPolygon(polys: readonly (readonly [number, number][])[]): void {
    const kept = polys.filter((p) => p.length > 1);
    if (!this.#fits(kept.reduce((n, p) => n + p.length * POINT + 1, 0))) return;
    const d = kept.map((p) => this.#d(p, true) ?? "").join("");
    if (d === "") return;
    if (this.#path !== null) this.#piece(d);
    else this.#emit(`<path d="${d}"${this.#paint(true, true)}/>`);
  }
  polyline(points: readonly [number, number][], from?: [number, number]): void {
    const all = from === undefined ? points : [from, ...points];
    if (all.length < 2) return;
    const d = this.#d(all, false);
    if (d === null) return;
    if (this.#path !== null) {
      this.#piece(from === undefined ? d : (this.#d(points, false) ?? "").replace(/^M/, "L"));
    } else this.#emit(`<path d="${d}"${this.#paint(false, true)}/>`);
    this.#s.at = all[all.length - 1]!;
  }
  bezier(points: readonly [number, number][], from?: [number, number]): void {
    const all = from === undefined ? points : [from, ...points];
    if (all.length < 4 || !this.#fits(all.length * POINT + 1)) return;
    let d = `M${this.pt(...all[0]!).join(" ")}`;
    for (let i = 1; i + 2 < all.length; i += 3)
      d += `C${[all[i]!, all[i + 1]!, all[i + 2]!].map((p) => this.pt(...p).join(" ")).join(" ")}`;
    if (this.#path !== null) this.#piece(from === undefined ? d : d.replace(/^M[^C]*/, ""));
    else this.#emit(`<path d="${d}"${this.#paint(false, true)}/>`);
    this.#s.at = all[all.length - 1]!;
  }
  rect(l: number, t: number, r: number, b: number, rx = 0, ry = 0): void {
    if (rx === 0 && ry === 0) {
      this.polygon([
        [l, t],
        [r, t],
        [r, b],
        [l, b],
      ]);
      return;
    }
    const [x0, y0] = this.pt(l, t);
    const [x1, y1] = this.pt(r, b);
    this.#emit(
      `<rect x="${Math.min(x0, x1)}" y="${Math.min(y0, y1)}" width="${r2(Math.abs(x1 - x0))}" height="${r2(Math.abs(y1 - y0))}" rx="${r2(this.len(rx / 2))}"${this.#paint(true, true)}/>`,
    );
  }
  ellipse(l: number, t: number, r: number, b: number): void {
    const [x0, y0] = this.pt(l, t);
    const [x1, y1] = this.pt(r, b);
    this.#emit(
      `<ellipse cx="${r2((x0 + x1) / 2)}" cy="${r2((y0 + y1) / 2)}" rx="${r2(Math.abs(x1 - x0) / 2)}" ry="${r2(Math.abs(y1 - y0) / 2)}"${this.#paint(true, true)}/>`,
    );
  }
  beginPath(): void {
    this.#path = [];
  }
  moveTo(x: number, y: number): void {
    this.#s.at = [x, y];
    this.#piece(`M${this.pt(x, y).join(" ")}`);
  }
  lineTo(x: number, y: number): void {
    if (this.#path !== null) this.#piece(`L${this.pt(x, y).join(" ")}`);
    else {
      const d = this.#d([this.#s.at, [x, y]], false);
      if (d !== null) this.#emit(`<path d="${d}"${this.#paint(false, true)}/>`);
    }
    this.#s.at = [x, y];
  }
  closeFigure(): void {
    this.#piece("Z");
  }
  #pathD = "";
  endPath(): void {
    this.#pathD = (this.#path ?? []).join("");
    this.#path = null;
  }
  drawPath(fill: boolean, stroke: boolean): void {
    if (this.#pathD !== "") this.#emit(`<path d="${this.#pathD}"${this.#paint(fill, stroke)}/>`);
    this.#pathD = "";
  }
  text(x: number, y: number, words: string, dx?: readonly number[]): void {
    if (words.trim() === "") return;
    const s = this.#s;
    const f = s.font;
    const [px, py] = this.pt(x, y);
    const size = r2(Math.max(this.len(Math.abs(f.h) || 12), 1));
    const anchor = (s.align & 6) === 6 ? "middle" : (s.align & 2) === 2 ? "end" : "start";
    // TA_BASELINE (24) sits on the baseline; TA_TOP (0) hangs the words below the point
    const base =
      (s.align & 24) === 24
        ? ""
        : (s.align & 8) === 8
          ? ' dominant-baseline="text-after-edge"'
          : ' dominant-baseline="text-before-edge"';
    const deco = [f.under ? "underline" : "", f.strike ? "line-through" : ""]
      .filter(Boolean)
      .join(" ");
    let xs = "";
    if (dx !== undefined && dx.length === Array.from(words).length && anchor === "start") {
      let acc = x;
      const pos = dx.map((d) => {
        const at = this.pt(acc, y)[0];
        acc += d;
        return at;
      });
      xs = ` x="${pos.join(" ")}"`;
    }
    const rot = f.angle === 0 ? "" : ` transform="rotate(${r2(-f.angle / 10)} ${px} ${py})"`;
    this.#emit(
      `<text${xs === "" ? ` x="${px}"` : xs} y="${py}" font-family="${esc(f.face)}" font-size="${size}" font-weight="${f.weight}"${f.italic ? ' font-style="italic"' : ""}${deco === "" ? "" : ` text-decoration="${deco}"`} fill="${s.text}" text-anchor="${anchor}"${base}${rot} xml:space="preserve">${esc(words)}</text>`,
    );
  }
  /** A bitmap (a data: URL) stretched over a logical rectangle. */
  image(x: number, y: number, w: number, h: number, href: string): void {
    const [x0, y0] = this.pt(x, y);
    const [x1, y1] = this.pt(x + w, y + h);
    const flipX = x1 < x0;
    const flipY = y1 < y0;
    const tx = flipX || flipY ? ` transform="scale(${flipX ? -1 : 1} ${flipY ? -1 : 1})"` : "";
    const ax = flipX ? -x0 : x0;
    const ay = flipY ? -y0 : y0;
    this.#emit(
      `<image x="${r2(ax)}" y="${r2(ay)}" width="${r2(Math.abs(x1 - x0))}" height="${r2(Math.abs(y1 - y0))}" preserveAspectRatio="none" href="${href}"${tx}/>`,
    );
  }

  /** The SVG, over the frame given in device units (or what was drawn, where none is). */
  svg(frame?: { x: number; y: number; w: number; h: number }): string {
    const d = this.drawn;
    const f =
      frame !== undefined && frame.w > 0 && frame.h > 0
        ? frame
        : { x: d.x0, y: d.y0, w: Math.max(d.x1 - d.x0, 1), h: Math.max(d.y1 - d.y0, 1) };
    // stretched to the frame the document gives it, as Word draws a metafile
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2(f.x)} ${r2(f.y)} ${r2(f.w)} ${r2(f.h)}" width="${r2(f.w)}" height="${r2(f.h)}" preserveAspectRatio="none">${this.#out.join("")}</svg>`;
  }
}

/** A device-independent bitmap (its BITMAPINFO and bits) as a BMP file's data: URL. */
export function dibUrl(info: Uint8Array, bits: Uint8Array): string | null {
  if (info.length < 40 || bits.length === 0) return null;
  const head = new Uint8Array(14);
  const v = new DataView(head.buffer);
  v.setUint8(0, 0x42);
  v.setUint8(1, 0x4d);
  v.setUint32(2, 14 + info.length + bits.length, true);
  v.setUint32(10, 14 + info.length, true);
  const all = new Uint8Array(14 + info.length + bits.length);
  all.set(head, 0);
  all.set(info, 14);
  all.set(bits, 14 + info.length);
  let s = "";
  for (let i = 0; i < all.length; i += 0x8000)
    s += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return `data:image/bmp;base64,${btoa(s)}`;
}

export const defaultFont = FONT;
