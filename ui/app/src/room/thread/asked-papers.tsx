// A sent question's words with the papers they name as chips (asked-papers.ts): each a small raised pill in the
// question's own line, its file type's icon in its colour and its name (cut in the middle when long, as the composer's), its full path in the matter on hover, and to
// assistive technology "Document, Lease deed.pdf". Pressed, it opens the paper as an answer's link does: its preview
// as a tab of the pane where it has one (preview/which.ts), else its program. Words quoted from a document stand at
// the question's head as the composer's quote chip (quote-chip.tsx), pressed to open the document at them.
import { use } from "react";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { QuoteFace } from "@clauseo/components/clauseo/quote-chip.tsx";
import { MarkdownHostContext } from "@clauseo/components/markdown/host.ts";
import { fileToneOf, fileTypeIcon } from "@clauseo/components/icons/file-type.ts";
import { useThreadWords } from "@clauseo/components/lib/words-thread.ts";
import { chipLabel } from "@clauseo/components/clauseo/composer-papers.ts";
import type { ContentBlock } from "../../transport/protocol.ts";
import { useMatterFolder } from "../folder-support.ts";
import { askedRuns } from "./asked-papers.ts";

/** `text` is the question's words as drawn; `whole` false when the fold cut them short, so a quote reaching the cut
 * is shown as words, never as a chip that would open a cut passage. */
export function AskedText({
  text,
  content,
  whole = true,
}: {
  text: string;
  content: readonly ContentBlock[];
  whole?: boolean;
}) {
  const w = useThreadWords();
  const host = use(MarkdownHostContext);
  const { runs } = askedRuns(text, content, useMatterFolder(), whole);
  return (
    <>
      {runs.map((run, i) => {
        if ("text" in run) return <Say key={i}>{run.text}</Say>;
        if ("quote" in run) {
          const { path, page, words } = run.quote;
          return (
            <button
              key={i}
              type="button"
              className="asked-quote q-quote"
              data-testid="asked-quote"
              onClick={() =>
                host.openPath(path, { ...(page === undefined ? {} : { page }), words })
              }
            >
              <QuoteFace quote={run.quote} />
            </button>
          );
        }
        const { path, name } = run.paper;
        const Icon = fileTypeIcon(name);
        return (
          <button
            key={i}
            type="button"
            className="asked-paper"
            title={path}
            data-testid="asked-paper"
            onClick={() => host.openPath(path)}
          >
            <span className="asked-paper-icon" data-tone={fileToneOf(name)} aria-hidden="true">
              <Icon size={18} />
            </span>
            <span className="sr-only">{w.th("Document, {name}", { name })}</span>
            <span aria-hidden="true">{chipLabel(name)}</span>
          </button>
        );
      })}
    </>
  );
}
