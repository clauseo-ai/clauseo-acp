// Where a link in a Word file may take the lawyer: the web, mail, or a bookmark in the file, from a w:hyperlink's
// relationship or anchor, or from a HYPERLINK field's instruction; anything else is not a link.

const SAFE_LINK = /^(https?:|mailto:)/i;

/** A link target the view may offer: the web, mail, or a bookmark in the file; anything else is not a link. */
export function linkOf(target: string | undefined, anchor: string | undefined): string | undefined {
  if (anchor !== undefined && anchor !== "") return `#${anchor}`;
  if (target === undefined) return undefined;
  const t = target.trim();
  return SAFE_LINK.test(t) ? t.slice(0, 2048) : undefined;
}

/** A HYPERLINK field's target: its URL, or its \l bookmark. */
export function hyperlinkInstr(instr: string): string | undefined {
  const m = /^\s*HYPERLINK\s+(.*)$/i.exec(instr);
  if (m === null) return undefined;
  const args = m[1] ?? "";
  const anchor = /\\l\s+"([^"]*)"/.exec(args)?.[1];
  const url = /^"([^"]*)"/.exec(args.trim())?.[1];
  return linkOf(url, anchor);
}
