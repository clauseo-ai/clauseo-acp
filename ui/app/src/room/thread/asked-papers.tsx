// A sent question's words with the papers they name as chips (asked-papers.ts): each a small raised pill in the
// question's own line, its file type's icon in its colour and its name (cut in the middle when long, as the composer's), its full path in the matter on hover, and to
// assistive technology "Document, Lease deed.pdf".
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { fileToneOf, fileTypeIcon } from "@clauseo/components/icons/file-type.ts";
import { useThreadWords } from "@clauseo/components/lib/words-thread.ts";
import { chipLabel } from "@clauseo/components/clauseo/composer-papers.ts";
import type { ContentBlock } from "../../transport/protocol.ts";
import { useMatterFolder } from "../folder-support.ts";
import { askedRuns } from "./asked-papers.ts";

export function AskedText({ text, content }: { text: string; content: readonly ContentBlock[] }) {
  const w = useThreadWords();
  const { runs } = askedRuns(text, content, useMatterFolder());
  return (
    <>
      {runs.map((run, i) => {
        if ("text" in run) return <Say key={i}>{run.text}</Say>;
        const { path, name } = run.paper;
        const Icon = fileTypeIcon(name);
        return (
          <span key={i} className="asked-paper" title={path} data-testid="asked-paper">
            <span className="asked-paper-icon" data-tone={fileToneOf(name)} aria-hidden="true">
              <Icon size={18} />
            </span>
            <span className="sr-only">{w.th("Document, {name}", { name })}</span>
            <span aria-hidden="true">{chipLabel(name)}</span>
          </span>
        );
      })}
    </>
  );
}
