// The PDF view when its own code could not load (a webview too old for pdf.js, decision record 0068): the tab says it
// couldn't show the document, with Open, never a blank pane. Its own small chunk, without pdf.js.
import type { DocViewProps } from "../view.ts";
import { Failed } from "./pdf-said.tsx";
import "./pdf.css";

export default function Unopened({ name, onOpenOutside }: DocViewProps) {
  return (
    <section className="pv" aria-label={name} data-testid="pdf-view">
      <div className="pv-body">
        <div className="pv-desk" data-status="failed">
          <Failed failure="unsupported" onOpenOutside={onOpenOutside} onAgain={() => {}} />
        </div>
      </div>
    </section>
  );
}
