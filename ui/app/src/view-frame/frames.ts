// No child frame in a view. A frame the page made (an empty `about:blank` one) would be a window of its own, with
// fresh constructors the starter took away (WebRTC's) and, on Windows, whatever the desktop's engine injects into every
// frame (Tauri's IPC globals). Its own opaque origin keeps its globals out of reach today; this does not lean on that
// alone. Before the page's code (starter.ts calls it), it closes every way a page makes or inserts a frame:
//   - createElement and createElementNS give an inert element for a frame's tag;
//   - every way to insert a node (appendChild, insertBefore, replaceChild, append, prepend, before, after, replaceWith,
//     replaceChildren, insertAdjacentElement, a Range's insertNode and surroundContents) takes frames out of the node
//     first, inside template contents too, and a call with a frame itself inserts nothing, so no window is ever made;
//   - every way to insert markup (innerHTML, outerHTML, insertAdjacentHTML, setHTMLUnsafe, a shadow root's innerHTML,
//     execCommand's insertHTML) parses it inert first and takes frames out;
//   - document.write and writeln, after the starter's own, write nothing (a page writing into its own parse is the
//     one route no check of a string can follow);
//   - a frame element's window, document, address and inline document read as nothing and set nothing;
//   - window.frames and window.length show none;
//   - a MutationObserver takes out any frame something else still put in.
// The checks use the engine's own functions as they were before any page script ran (taken here, first), so a page
// that replaces a built-in (querySelectorAll, removeChild, Array's methods) changes nothing. Each refusal is a problem.

/** A frame's tags: each makes a window of its own (or, for object and embed, can). */
export const FRAME_TAGS: readonly string[] = Object.freeze([
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "portal",
  "fencedframe",
]);
const FRAMES = "iframe,frame,frameset,object,embed,portal,fencedframe";
const REFUSED = "The page tried to make a frame inside the view; a view has none.";

type Win = Window & typeof globalThis;
type Proto = Record<string, unknown>;
type Fn = (...args: unknown[]) => unknown;
/** A property descriptor with its accessors as plain fields of function type: the engine's own getters and setters
 * are taken as the values they are and only ever called with `apply` on the object they belong to. */
type Desc = {
  readonly get?: Fn;
  readonly set?: Fn;
  readonly value?: unknown;
  readonly writable?: boolean;
  readonly enumerable?: boolean;
  readonly configurable?: boolean;
};

/** The document interfaces: an engine may hold a document's members on any of them. */
const DOCUMENTS = ["Document", "HTMLDocument", "XMLDocument"] as const;
/** The interfaces that may hold the markup setters. */
const MARKUP = ["Element", "HTMLElement", "ShadowRoot"] as const;

/** The engine's own functions the checks use, taken before any page script ran. */
function intrinsics(win: Win) {
  const apply = Reflect.apply;
  const describe = Object.getOwnPropertyDescriptor;
  const desc = (o: object, key: PropertyKey): Desc | undefined =>
    describe(o, key) as Desc | undefined;
  const proto = (name: string): Proto | undefined =>
    (win as unknown as Record<string, { prototype: Proto } | undefined>)[name]?.prototype;
  /** `member` as `name`'s prototype has it, or the first prototype above it that owns it. */
  const owned = (name: string, member: string) => {
    for (let p: object | null = proto(name) ?? null; p !== null; p = Object.getPrototypeOf(p)) {
      const d = desc(p, member);
      if (d !== undefined) return d;
    }
    return undefined;
  };
  const getter = (name: string, member: string) => owned(name, member)?.get as Fn | undefined;
  const method = (name: string, member: string) => owned(name, member)?.value as Fn | undefined;
  const nodeType = getter("Node", "nodeType");
  const localName = getter("Element", "localName");
  const parentNode = getter("Node", "parentNode");
  const removeChild = method("Node", "removeChild");
  const listLength = getter("NodeList", "length");
  const listItem = method("NodeList", "item");
  const content = getter("HTMLTemplateElement", "content");
  const qsa: Record<number, Fn | undefined> = {
    1: method("Element", "querySelectorAll"),
    9: method("Document", "querySelectorAll"),
    11: method("DocumentFragment", "querySelectorAll"),
  };
  const call = (f: Fn | undefined, self: unknown, ...args: unknown[]): unknown => {
    if (f === undefined) return undefined;
    try {
      return apply(f, self, args);
    } catch {
      return undefined;
    }
  };
  /** `obj[name]` through the engine's own getter `g`; read as it stands only where the engine has no such getter
   * (a test's DOM keeps some as plain fields). */
  const read = (g: Fn | undefined, obj: unknown, name: string): unknown => {
    if (g !== undefined) return call(g, obj);
    try {
      return (obj as Record<string, unknown>)[name];
    } catch {
      return undefined;
    }
  };
  // a NodeList through its own getters; a plain array (a test's DOM gives one for addedNodes) as it stands
  const isArray = Array.isArray;
  const lengthOf = (list: unknown) =>
    ((isArray(list) ? list.length : read(listLength, list, "length")) as number | undefined) ?? 0;
  const itemOf = (list: unknown, i: number) =>
    isArray(list) || listItem === undefined
      ? (list as Record<number, unknown>)[i]
      : call(listItem, list, i);
  const typeOf = (n: unknown) =>
    typeof n === "object" && n !== null
      ? (read(nodeType, n, "nodeType") as number | undefined)
      : undefined;
  const isFrame = (n: unknown): boolean => {
    if (typeOf(n) !== 1) return false;
    const tag = read(localName, n, "localName");
    for (let i = 0; i < FRAME_TAGS.length; i += 1) if (FRAME_TAGS[i] === tag) return true;
    return false;
  };
  const contentOf = (t: unknown) => read(content, t, "content");
  /** Every frame in `root`, template contents (and theirs) among them. */
  const framesIn = (root: unknown): unknown[] => {
    const out: unknown[] = [];
    const walk = (r: unknown, depth: number) => {
      const find = qsa[typeOf(r) ?? 0];
      if (find === undefined || depth > 32) return;
      // indexed loops, never an iterator: a page could replace Array's
      for (let pass = 0; pass < 2; pass += 1) {
        const frames = pass === 0;
        const list = call(find, r, frames ? FRAMES : "template");
        const n = lengthOf(list);
        for (let i = 0; i < n; i += 1) {
          const el = itemOf(list, i);
          if (frames) out[out.length] = el;
          else walk(contentOf(el), depth + 1);
        }
      }
    };
    walk(root, 0);
    return out;
  };
  const remove = (el: unknown) => {
    const p = read(parentNode, el, "parentNode");
    if (p !== null && p !== undefined) call(removeChild, p, el);
  };
  const addedNodes = getter("MutationRecord", "addedNodes");
  /** The nodes a mutation added, read through the engine's own getters. */
  const added = (record: unknown): unknown[] => {
    const list = read(addedNodes, record, "addedNodes");
    const n = lengthOf(list);
    const out: unknown[] = [];
    for (let i = 0; i < n; i += 1) out[i] = itemOf(list, i);
    return out;
  };
  const lower = (String.prototype as unknown as { readonly toLowerCase: Fn }).toLowerCase;
  const toLower = (s: string): string => apply(lower, s, []) as string;
  return { apply, desc, proto, call, isFrame, framesIn, remove, contentOf, added, toLower };
}

/**
 * Seals `win` against child frames. `problem` hears each refusal. Gives back the document's own `write`, as it was,
 * for the starter's one write of the page; the page's own write is refused from now on.
 */
export function sealFrames(win: Win, problem: (text: string) => void): (html: string) => void {
  const doc = win.document;
  const k = intrinsics(win);
  const { apply, desc, proto: P, call } = k;
  const refused = () => problem(REFUSED);

  /** Replaces the method `name` of `proto` by `make(the original)`; nothing where the engine has none. */
  const wrap = (proto: Proto | undefined, name: string, make: (orig: Fn) => Fn) => {
    const d = proto === undefined ? undefined : desc(proto, name);
    if (proto === undefined || d === undefined || typeof d.value !== "function") return;
    Object.defineProperty(proto, name, { ...d, value: make(d.value as Fn) });
  };
  /** Replaces the setter of `name` on `proto`; its getter stays. */
  const wrapSet = (proto: Proto | undefined, name: string, make: (set: Fn) => Fn) => {
    const d = proto === undefined ? undefined : desc(proto, name);
    if (proto === undefined || d?.set === undefined) return;
    Object.defineProperty(proto, name, { ...d, set: make(d.set as Fn) as (v: unknown) => void });
  };
  /** Makes `name` on `proto` read as null and set nothing. */
  const blank = (proto: Proto | undefined, name: string) => {
    const d = proto === undefined ? undefined : desc(proto, name);
    if (proto === undefined || d === undefined) return;
    Object.defineProperty(
      proto,
      name,
      typeof d.value === "function"
        ? { ...d, value: () => null }
        : { configurable: true, enumerable: d.enumerable ?? false, get: () => null, set: () => {} },
    );
  };

  // the prototypes that may own each member: the interfaces' own, and every prototype on the chains of the objects
  // the page will use (an engine may give a window's document, or its elements, classes of their own)
  const protos: Proto[] = [];
  const addChain = (p: object | null | undefined) => {
    for (; p != null && p !== Object.prototype; p = Object.getPrototypeOf(p))
      if (!protos.includes(p as Proto)) protos.push(p as Proto);
  };
  for (const name of [
    ...DOCUMENTS,
    ...MARKUP,
    "CharacterData",
    "DocumentType",
    "DocumentFragment",
    "Range",
  ])
    addChain(P(name));
  for (const sample of [
    doc,
    doc.createElement("div"),
    doc.createElement("template"),
    doc.createTextNode(""),
    doc.createDocumentFragment(),
    doc.createRange(),
  ])
    addChain(Object.getPrototypeOf(sample) as object | null);
  // a frame element's own prototypes (made here, before createElement is replaced, and never inserted): those on its
  // chain that a div's chain lacks, and the interfaces' own
  const divChain: object[] = [];
  for (
    let p: object | null = Object.getPrototypeOf(doc.createElement("div"));
    p !== null;
    p = Object.getPrototypeOf(p)
  )
    divChain.push(p);
  const frameProtos: Proto[] = [];
  const addFrameProto = (p: object | null | undefined) => {
    if (p != null && !divChain.includes(p) && !frameProtos.includes(p as Proto))
      frameProtos.push(p as Proto);
  };
  for (const tag of FRAME_TAGS)
    for (
      let p: object | null = Object.getPrototypeOf(doc.createElement(tag));
      p !== null;
      p = Object.getPrototypeOf(p)
    )
      addFrameProto(p);
  for (const name of [
    "HTMLIFrameElement",
    "HTMLFrameElement",
    "HTMLObjectElement",
    "HTMLEmbedElement",
  ])
    addFrameProto(P(name));
  /** Each prototype that owns `member` itself. */
  const owners = (member: string): Proto[] => protos.filter((p) => Object.hasOwn(p, member));

  // the originals the markup check uses
  const docOwner = owners("createElement")[0];
  const makeElement =
    docOwner === undefined ? undefined : (desc(docOwner, "createElement")?.value as Fn);
  const markupOwner = owners("innerHTML")[0];
  const innerHTML = markupOwner === undefined ? undefined : desc(markupOwner, "innerHTML");
  const contentOwner = owners("content").find((p) => desc(p, "content")?.get !== undefined);
  const content =
    contentOwner === undefined ? undefined : (desc(contentOwner, "content")?.get as Fn);
  const write = (doc as unknown as { readonly write: Fn }).write;

  /** Takes every frame out of `node`; false when `node` is a frame itself. */
  const strip = (node: unknown): boolean => {
    if (k.isFrame(node)) {
      refused();
      return false;
    }
    const found = k.framesIn(node);
    for (let i = 0; i < found.length; i += 1) k.remove(found[i]);
    if (found.length > 0) refused();
    return true;
  };
  /** Markup with every frame taken out, parsed inert in a template; the markup as given where it holds none. */
  const clean = (html: unknown): unknown => {
    if (innerHTML?.get === undefined || innerHTML.set === undefined) return html;
    const text = `${html as string}`;
    const t = call(makeElement, doc, "template");
    call(innerHTML.set as Fn, t, text);
    const found = k.framesIn(content === undefined ? k.contentOf(t) : call(content, t));
    if (found.length === 0) return text;
    for (let i = 0; i < found.length; i += 1) k.remove(found[i]);
    refused();
    return call(innerHTML.get as Fn, t);
  };

  // a frame's tag makes an inert element (made first, then checked: the tag is read once, by the engine)
  for (const member of ["createElement", "createElementNS"])
    for (const proto of owners(member))
      wrap(
        proto,
        member,
        (orig) =>
          function (this: unknown, ...args: unknown[]) {
            const el = apply(orig, this, args);
            if (!k.isFrame(el)) return el;
            refused();
            return apply(
              orig,
              this,
              member === "createElement" ? ["clauseo-no-frame"] : [null, "clauseo-no-frame"],
            );
          },
      );

  // every insertion of a node: its frames out first; a call with a frame itself among its nodes inserts nothing
  const FIRST: readonly string[] = [
    "appendChild",
    "insertBefore",
    "replaceChild",
    "insertNode",
    "surroundContents",
  ];
  const nodeArgs = (orig: Fn, first: boolean) =>
    function (this: unknown, ...args: unknown[]) {
      const n = first ? (args.length > 0 ? 1 : 0) : args.length;
      for (let i = 0; i < n; i += 1) if (!strip(args[i])) return first ? args[0] : undefined;
      return apply(orig, this, args);
    };
  for (const member of [
    ...FIRST,
    "append",
    "prepend",
    "before",
    "after",
    "replaceWith",
    "replaceChildren",
  ])
    for (const proto of owners(member))
      wrap(proto, member, (orig) => nodeArgs(orig, FIRST.includes(member)));
  for (const proto of owners("insertAdjacentElement"))
    wrap(
      proto,
      "insertAdjacentElement",
      (orig) =>
        function (this: unknown, where: unknown, el: unknown) {
          return strip(el) ? apply(orig, this, [where, el]) : null;
        },
    );

  // every insertion of markup: parsed inert, its frames out first
  for (const member of ["innerHTML", "outerHTML"])
    for (const proto of owners(member))
      wrapSet(
        proto,
        member,
        (set) =>
          function (this: unknown, html: unknown) {
            apply(set, this, [clean(html)]);
          },
      );
  for (const proto of owners("setHTMLUnsafe"))
    wrap(
      proto,
      "setHTMLUnsafe",
      (orig) =>
        function (this: unknown, html: unknown, ...rest: unknown[]) {
          return apply(orig, this, [clean(html), ...rest]);
        },
    );
  for (const proto of owners("insertAdjacentHTML"))
    wrap(
      proto,
      "insertAdjacentHTML",
      (orig) =>
        function (this: unknown, where: unknown, html: unknown) {
          return apply(orig, this, [where, clean(html)]);
        },
    );
  for (const proto of owners("execCommand"))
    wrap(
      proto,
      "execCommand",
      (orig) =>
        function (this: unknown, command: unknown, ui: unknown, value: unknown) {
          // the command read once, and that reading passed on: a page's object can't name another the second time
          const said = `${command as string}`;
          const markup = k.toLower(said) === "inserthtml";
          return apply(orig, this, [said, ui, markup ? clean(value) : value]);
        },
    );

  // a frame element gives no window, no document, and takes no address or inline document: on the interfaces, and
  // on the prototypes the engine really gives each frame's element (made here, never inserted)
  for (const proto of frameProtos)
    for (const member of [
      "contentWindow",
      "contentDocument",
      "getSVGDocument",
      "src",
      "srcdoc",
      "data",
    ])
      if (Object.hasOwn(proto, member)) blank(proto, member);
  for (const name of [
    "HTMLIFrameElement",
    "HTMLFrameElement",
    "HTMLObjectElement",
    "HTMLEmbedElement",
  ])
    for (const member of [
      "contentWindow",
      "contentDocument",
      "getSVGDocument",
      "src",
      "srcdoc",
      "data",
    ])
      blank(P(name), member);

  // no window shows a child: frames is empty, length 0
  const none = Object.freeze({ length: 0 });
  for (const [name, value] of [
    ["frames", none],
    ["length", 0],
  ] as const) {
    try {
      Object.defineProperty(win, name, { configurable: true, get: () => value, set: () => {} });
    } catch {
      // held fast by the engine: the insertions above leave it no child to show
    }
  }

  // the page's own writes: refused; the starter's one write of the page goes through the original
  for (const member of ["write", "writeln"])
    for (const proto of owners(member))
      wrap(
        proto,
        member,
        () =>
          function () {
            problem("The page used document.write; a view writes its page once, through Clauseo.");
          },
      );
  return (html) => {
    apply(write as Fn, doc, [html]);
  };
}

/** Watches `win`'s document from now on and takes out any frame something put in: the last guard, after every route
 * sealFrames closes. Made after document.open(), which ends what watched the document before it. */
export function watchFrames(win: Win, problem: (text: string) => void): MutationObserver {
  const k = intrinsics(win);
  const records = (list: MutationRecord[]) => {
    for (let r = 0; r < list.length; r += 1) {
      const nodes = k.added(list[r]);
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        const found = k.isFrame(n) ? [n] : k.framesIn(n);
        for (let j = 0; j < found.length; j += 1) {
          k.remove(found[j]);
          problem(REFUSED);
        }
      }
    }
  };
  const watch = new win.MutationObserver(records);
  watch.observe(win.document, { childList: true, subtree: true });
  return watch;
}
