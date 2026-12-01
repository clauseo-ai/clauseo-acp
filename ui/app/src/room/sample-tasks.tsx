// The sample matter's first tasks on a new conversation's page too (run 4), under its line (new-conversation-line.tsx),
// so the lawyer can try each in turn: Home offers them only while the matter has no conversation (home.tsx). They are
// Home's own cards (TaskCards, loaded with Home's chunk only here), and a press puts a task's words in this
// conversation's composer (task-fill.ts), never sends them. The room shows this with the line, so the cards go with it
// at the first question. A matter of the lawyer's own and the scratch matter get none.
import { lazy, Suspense, useMemo } from "react";
import { late } from "@clauseo/components/lib/late.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import type { MatterSummary } from "../transport/protocol.ts";
import { isSample } from "./first-run/sample.ts";
import { firstTasks } from "./home/tasks.ts";

const TaskCards = lazy(() =>
  late(import("./home/home.tsx")).then((m) => ({ default: m.TaskCards })),
);

export function SampleTasks({
  transport,
  matter,
}: {
  transport: HostTransport;
  matter: MatterSummary | null;
}) {
  // read once per matter (the sample's mark is in page storage), not on each of the room's renders
  const id = matter?.matter ?? null;
  const kind = matter?.kind ?? null;
  const tasks = useMemo(
    () =>
      id === null || kind === null || kind === "scratch" || !isSample(id)
        ? null
        : firstTasks({ matter: id, kind }),
    [id, kind],
  );
  if (tasks === null) return null;
  return (
    <div className="mx-auto box-content max-w-measure px-thread-pad pb-s4">
      <Suspense fallback={null}>
        <TaskCards transport={transport} tasks={tasks} />
      </Suspense>
    </div>
  );
}
