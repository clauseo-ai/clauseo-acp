// The file's styles and theme: each style resolved down its basedOn chain once (a loop in the chain stops it), the
// document defaults under all of them, and the theme's fonts and colours (the colour map in settings.xml applied).
import { mergePara, mergeRun, styleLevel, type PP, type RP, type Theme } from "./props.ts";
import { child, kids, val, type El } from "./xml.ts";

/** Word's Normal template's paragraph, for a file with no styles part. */
const NORMAL_TEMPLATE: El = {
  n: "w:pPr",
  a: {},
  c: [{ n: "w:spacing", a: { "w:after": "160", "w:line": "278", "w:lineRule": "auto" }, c: [] }],
};

type Style = {
  type: string;
  basedOn?: string;
  pPr?: El;
  rPr?: El;
  tblPr?: El;
  tcPr?: El;
  trPr?: El;
  /** Conditional formats of a table style, by w:type (firstRow, band1Horz …). */
  cond: Map<string, { pPr?: El; rPr?: El; tcPr?: El }>;
};

/** A table style's run and paragraph properties for a cell's paragraphs, outermost first. */
export type Layer = { rPr: El[]; pPr: El[] };

export type TableStyle = {
  tblPr: El[];
  tcPr: El[];
  /** The style's own run and paragraph properties, root first, for the cells' paragraphs. */
  rPr: El[];
  pPr: El[];
  cond: Map<string, { pPr?: El; rPr?: El; tcPr?: El }>;
};

export class Styles {
  readonly theme: Theme;
  readonly #styles = new Map<string, Style>();
  readonly #runCache = new WeakMap<RP, Map<string, RP>>();
  readonly #links = new Set<string>();

  /** Whether a character style is Word's Hyperlink style: inside a contents field's links and a page reference,
   * Word draws its words without it (runs.ts). */
  isLink(id: string | undefined): boolean {
    return id !== undefined && this.#links.has(id);
  }
  readonly #paraCache = new Map<string, { pp: PP; rp: RP }>();
  readonly defaultRun: RP;
  readonly defaultPara: PP;
  readonly defaultParaStyle: string | undefined;
  readonly defaultTableStyle: string | undefined;
  readonly #defaultCharStyle: string | undefined;

  constructor(styles: El | undefined, theme: Theme) {
    this.theme = theme;
    const defaults = child(styles, "w:docDefaults");
    // a run default in the file starts from Times New Roman at 10 pt (its own face and size over them); with none (no
    // styles part, no docDefaults, or docDefaults with paragraph defaults only) Word takes its own Normal template's
    // run: the theme's body face (the file's theme, else Word's own Office theme, Calibri) at 12 pt. With no styles
    // part at all its paragraphs take the template's too: 8 pt after each, lines 278/240 apart. (Measured in Word for
    // Mac, 2026, on each of those files and on a kit file whose theme's body face is Times New Roman.)
    const none = styles === undefined;
    const runDefault = child(defaults, "w:rPrDefault");
    const base: RP =
      runDefault !== undefined
        ? { ascii: "Times New Roman", sz: 10, szCs: 10 }
        : { ascii: theme.minor["latin"] || "Calibri", sz: 12, szCs: 12 };
    this.defaultRun = mergeRun(base, child(runDefault, "w:rPr"), theme);
    this.defaultPara = mergePara(
      {},
      none ? NORMAL_TEMPLATE : child(child(defaults, "w:pPrDefault"), "w:pPr"),
      theme,
    );
    let para: string | undefined;
    let table: string | undefined;
    let char: string | undefined;
    for (const s of kids(styles, "w:style")) {
      const id = s.a["w:styleId"];
      if (id === undefined) continue;
      const type = s.a["w:type"] ?? "paragraph";
      const cond = new Map<string, { pPr?: El; rPr?: El; tcPr?: El }>();
      for (const c of kids(s, "w:tblStylePr")) {
        const t = c.a["w:type"];
        if (t === undefined) continue;
        const pPr = child(c, "w:pPr");
        const rPr = child(c, "w:rPr");
        const tcPr = child(c, "w:tcPr");
        cond.set(t, { ...(pPr && { pPr }), ...(rPr && { rPr }), ...(tcPr && { tcPr }) });
      }
      const style: Style = { type, cond };
      // Word's own Hyperlink character style, by id or by name
      const name = val(s, "w:name")?.toLowerCase();
      if (type === "character" && (id === "Hyperlink" || name === "hyperlink")) this.#links.add(id);
      const basedOn = val(s, "w:basedOn");
      if (basedOn !== undefined && basedOn !== id) style.basedOn = basedOn;
      for (const k of ["pPr", "rPr", "tblPr", "tcPr", "trPr"] as const) {
        const el = child(s, `w:${k}`);
        if (el !== undefined) style[k] = el;
      }
      // a style defined twice: Word takes the later definition
      this.#styles.set(id, style);
      const isDefault = s.a["w:default"] === "1" || s.a["w:default"] === "true";
      if (isDefault && type === "paragraph") para ??= id;
      if (isDefault && type === "table") table ??= id;
      if (isDefault && type === "character") char ??= id;
    }
    this.defaultParaStyle = para;
    this.defaultTableStyle = table;
    this.#defaultCharStyle = char;
  }

  /** A style's chain, from the root down to `id`, at most 32 deep and never round a loop. */
  #chain(id: string | undefined): Style[] {
    const out: Style[] = [];
    const seen = new Set<string>();
    let at = id;
    while (at !== undefined && !seen.has(at) && out.length < 32) {
      seen.add(at);
      const s = this.#styles.get(at);
      if (s === undefined) break;
      out.unshift(s);
      at = s.basedOn;
    }
    return out;
  }

  /** A paragraph style's paragraph and run properties over the defaults. */
  /** A paragraph style's paragraph and run properties over the defaults and, in a table cell, over the table
   * style's (`layer`): Word puts the table style below the paragraph style. Toggle properties flip down the chain. */
  para(id: string | undefined, layer: Layer | null = null): { pp: PP; rp: RP } {
    const sid = id ?? this.defaultParaStyle ?? "";
    const key =
      layer === null
        ? sid
        : `${sid}\u0000${layer.rPr.map(this.#idOf).join(",")}\u0000${layer.pPr.map(this.#idOf).join(",")}`;
    const cached = this.#paraCache.get(key);
    if (cached !== undefined) return cached;
    let pp = this.defaultPara;
    let rp = this.defaultRun;
    for (const el of layer?.pPr ?? []) pp = mergePara(pp, el, this.theme);
    // the table style's layers (its own and its conditions') are one level to Word: within it a later layer sets a
    // toggle, it never flips it, so a header cell in the first column stays bold
    for (const el of layer?.rPr ?? []) rp = mergeRun(rp, el, this.theme);
    const chain = this.#chain(sid === "" ? undefined : sid);
    // a missing style falls back to the default paragraph style, as Word does
    const use = chain.length === 0 && id !== undefined ? this.#chain(this.defaultParaStyle) : chain;
    for (const s of use) pp = mergePara(pp, s.pPr, this.theme);
    rp = styleLevel(
      rp,
      use.map((s) => s.rPr),
      this.theme,
    );
    const out = { pp, rp };
    if (this.#paraCache.size < 20_000) this.#paraCache.set(key, out);
    return out;
  }

  readonly #ids = new WeakMap<El, number>();
  #next = 0;
  #idOf = (el: El): number => {
    let id = this.#ids.get(el);
    if (id === undefined) {
      id = ++this.#next;
      this.#ids.set(el, id);
    }
    return id;
  };

  /** `base` with a character style's run properties laid over it, kept per base (each paragraph style's
   * properties are one object, so a paragraph's runs share the work). */
  run(base: RP, id: string | undefined): RP {
    const sid = id ?? this.#defaultCharStyle;
    if (sid === undefined) return base;
    let mine = this.#runCache.get(base);
    if (mine === undefined) {
      mine = new Map();
      this.#runCache.set(base, mine);
    }
    const cached = mine.get(sid);
    if (cached !== undefined) return cached;
    const rp = styleLevel(
      base,
      this.#chain(sid)
        .filter((s) => s.type === "character")
        .map((s) => s.rPr),
      this.theme,
    );
    mine.set(sid, rp);
    return rp;
  }

  /** A table style's layers, root first. */
  table(id: string | undefined): TableStyle {
    const chain = this.#chain(id ?? this.defaultTableStyle);
    const rPr: El[] = [];
    const pPr: El[] = [];
    const cond = new Map<string, { pPr?: El; rPr?: El; tcPr?: El }>();
    const tblPr: El[] = [];
    const tcPr: El[] = [];
    for (const s of chain) {
      if (s.tblPr) tblPr.push(s.tblPr);
      if (s.tcPr) tcPr.push(s.tcPr);
      if (s.rPr) rPr.push(s.rPr);
      if (s.pPr) pPr.push(s.pPr);
      for (const [k, v] of s.cond) cond.set(k, v);
    }
    return { tblPr, tcPr, rPr, pPr, cond };
  }

  /** The paragraph style a numbering level names (w:pStyle in a level), if it is one. */
  has(id: string): boolean {
    return this.#styles.has(id);
  }
}

/** The theme's fonts and colours, with settings.xml's colour map applied. */
export function readTheme(theme: El | undefined, settings: El | undefined): Theme {
  const elements = child(theme, "a:themeElements");
  const fonts = child(elements, "a:fontScheme");
  const face = (el: El | undefined): Record<string, string> => {
    const out: Record<string, string> = {};
    if (el === undefined) return out;
    const latin = child(el, "a:latin")?.a["typeface"];
    const cs = child(el, "a:cs")?.a["typeface"];
    if (latin) out["latin"] = latin;
    if (cs) out["cs"] = cs;
    for (const f of kids(el, "a:font")) {
      const script = f.a["script"];
      const typeface = f.a["typeface"];
      if (script !== undefined && typeface) out[script] = typeface;
    }
    return out;
  };
  const colors: Record<string, string> = {};
  for (const c of kids(child(elements, "a:clrScheme"))) {
    const name = c.n.slice(2);
    const srgb = child(c, "a:srgbClr")?.a["val"];
    const sys = child(c, "a:sysClr")?.a["lastClr"];
    const v = srgb ?? sys;
    if (v !== undefined && /^[0-9a-fA-F]{6}$/.test(v)) colors[name] = `#${v.toLowerCase()}`;
  }
  // settings' clrSchemeMapping says which scheme colour bg1, t1 and the rest stand for
  const map = child(settings, "w:clrSchemeMapping");
  if (map !== undefined) {
    for (const [k, v] of Object.entries(map.a)) {
      const name = k.slice(2);
      const target = colors[v];
      if (target !== undefined) colors[name] = target;
    }
  }
  colors["bg1"] ??= colors["lt1"] ?? "#ffffff";
  colors["tx1"] ??= colors["dk1"] ?? "#000000";
  colors["bg2"] ??= colors["lt2"] ?? "#ffffff";
  colors["tx2"] ??= colors["dk2"] ?? "#000000";
  return {
    major: face(child(fonts, "a:majorFont")),
    minor: face(child(fonts, "a:minorFont")),
    colors,
  };
}
