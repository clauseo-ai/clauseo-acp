// The Word tab's way to the tracked-changes list while the page reads only (word-writes.ts): one quiet press under the
// page's bar, shown while the file has changes the list can decide; and the list's way back to the document.
import { Button } from "@clauseo/components/ui/button.tsx";
import { useReaderWords } from "@clauseo/components/lib/words-reader.ts";

/** "Accept or reject changes": opens the file's tracked changes in the papers' panel. */
export function ReviewWay({ onPress }: { onPress: () => void }) {
  const w = useReaderWords();
  return (
    <div className="wt-review-way">
      <Button kind="quiet" size="small" onClick={onPress} data-testid="word-review-way">
        {w.r("Accept or reject changes")}
      </Button>
    </div>
  );
}

/** "Back to the document": from the tracked changes, opened from a file's preview, back to its tab. */
export function BackToDocument({ onPress }: { onPress: () => void }) {
  const w = useReaderWords();
  return (
    <div className="wt-back-to-document">
      <Button kind="quiet" size="small" onClick={onPress} data-testid="word-back-to-document">
        {w.r("Back to the document")}
      </Button>
    </div>
  );
}
