// Who asks, above a permission request or a question a helper sent (C2's #1310: the entry's
// `helper`, read through helper-entries.ts askerOf): "The helper working on Trace the title asks:",
// the helper said by its task as its line says it; "A helper asks:" when the window has no entry
// for it, or the agent gave it no task words. The lead's own asks show no
// line. The rows give the stream and an older page's entries through HelperAskContext (helper-ask-context.ts, given in row-of.tsx).
import { use, useMemo } from "react";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { steps } from "@clauseo/components/lib/words-steps.ts";
import { useStreamPart, useViewStore } from "../../store/hooks.ts";
import type { StreamView } from "../../store/view.ts";
import type { EntryId, StreamId, ViewEntry } from "../../transport/protocol.ts";
import { HelperAskContext } from "./helper-ask-context.ts";
import { helperEntryId, helperPartOf, type HelperId } from "./helper-entries.ts";
import { taskOf } from "./helper-view.ts";

const NO_PAGE: ReadonlyMap<EntryId, ViewEntry> = new Map();

/** The helper's task as its line says it, from its entry (a page's, else the view's); null when neither has it or it
 * has no task words. */
const taskPick =
  (helper: HelperId, paged: ReadonlyMap<EntryId, ViewEntry>) =>
  (v: StreamView | undefined): string | null => {
    const id = helperEntryId(helper);
    const part = helperPartOf(paged.get(id) ?? v?.entries.get(id));
    return part?.kind === "helper" ? taskOf(part.entry) : null;
  };

/** "The helper working on {task} asks:" above a helper's ask; nothing for the lead's (`helper` null). */
export function HelperAsker({ helper }: { helper: HelperId | null }) {
  if (helper === null) return null;
  return <Asker helper={helper} />;
}

function Asker({ helper }: { helper: HelperId }) {
  const { lang } = useDisplay();
  const at = use(HelperAskContext);
  const paged = at?.paged ?? NO_PAGE;
  const stream = at?.stream ?? ("" as StreamId);
  const store = useViewStore();
  const pickTask = useMemo(() => taskPick(helper, paged), [helper, paged]);
  const task = useStreamPart(store, stream, pickTask);
  const words =
    task === null
      ? steps(lang, "A helper asks:")
      : steps(lang, "The helper working on {task} asks:", { task });
  return (
    <p className="helper-asker text-small font-ui" data-testid="helper-asker" data-helper={helper}>
      <Say>{words}</Say>
    </p>
  );
}
