// A skill's own text as lines for its well (skill-text.tsx): headings, lines and gaps. Pure.

/** The text's lines as the well draws them. */
export function skillLines(text: string): { kind: "head" | "line" | "gap"; words: string }[] {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => !/^\s*(```|~~~)/.test(line))
    .map((line) => {
      const head = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
      if (head !== null)
        return { kind: "head" as const, words: (head[1] ?? "").replace(/\s+#+\s*$/, "") };
      if (line.trim() === "") return { kind: "gap" as const, words: "" };
      return { kind: "line" as const, words: line.replace(/\*\*(.+?)\*\*/g, "$1") };
    });
}
