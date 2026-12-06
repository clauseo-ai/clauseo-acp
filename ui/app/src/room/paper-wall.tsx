// The wall's papers as a list (paper-list.tsx over paper-tree.ts): a line per paper the wall lists, under the folders
// its path names, a Word document's line opening it in Word and any other file of a type the desktop opens with the
// computer's default app (word/open-in-word.ts), the press's words at the line's end under the pointer or the focus.
// A name too long for its line loses letters from its middle, never its extension, and shows whole in the line's
// tooltip. What a line's open said stands under the list until the next press of a line (word/wall-said.tsx, in the
// thread's chunk with the change note's lines): the Protected View line, or a refused open's words. A .docx the host
// found tracked changes or comments in has a second, quiet press at its line's end, Tracked changes, which puts the
// file's tracked changes in the list's place (word/changes-pane.tsx, its own chunk, loaded on that press), with Back to
// the list. The room keys the wall by its matter, so another matter's wall starts with nothing under it; which folders
// stand open is kept per matter (paper-tree.ts). Among the papers, by path, a dimmed line for each file only online and
// each folder Clauseo couldn't open (wall-away.ts), which opens nothing, with why on it and how to keep it in its tip.
import { fileToneOf, fileTypeIcon } from "@clauseo/components/icons/file-type.ts";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { late } from "@clauseo/components/lib/late.ts";
import { t } from "@clauseo/components/lib/words.ts";
import { LayerProvider } from "@clauseo/components/ui/layer.tsx";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { Papers } from "./host-next.ts";
import { PaperRow, PaperTree } from "./paper-list.tsx";
import { keepOpenFolders, keptOpenFolders, openOfItself, paperTree } from "./paper-tree.ts";
import { awayWords, wallItems } from "./wall-away.ts";
import type { TrackedChanges, WordOpen, WordOpened } from "./word/open-in-word.ts";
import type { RoomDocPane } from "./preview/room-docs.ts";

const WallSaid = lazy(() =>
  late(import("./thread/list.tsx")).then((m) => ({ default: m.WallSaid })),
);

type ChangesChunk = typeof import("./word/changes-chunk.ts");

/** The tracked changes' chunk and its sheet, loaded once; a load that failed is tried again at the next press. */
let changesChunk: Promise<ChangesChunk> | null = null;
const loadChanges = (): Promise<ChangesChunk> => {
  changesChunk ??= import("./word/changes-chunk.ts").catch((error: unknown) => {
    changesChunk = null;
    throw error;
  });
  return late(
    changesChunk.then(async (m) => {
      await m.loadSheet();
      return m;
    }),
  );
};

/** The list and its line, or one .docx's tracked changes in its place. Not memoised ("use no memo"): the room
 * memoises the wall's element on its papers and its opener, so it renders again only for those and its own state, and
 * the compiler's caches would cost the first load. `matter` keys the folders kept open. */
export function PaperWall({
  papers,
  word,
  matter,
  review,
}: {
  papers: Papers;
  word: WordOpen;
  matter: string;
  /** A document tab's ask to show its file's tracked changes here, and the way back to that tab (room-docs.ts). */
  review?: RoomDocPane["review"];
}) {
  "use no memo";
  const { id } = useRoom();
  const { lang, platform } = useDisplay();
  const nodes = useMemo(() => paperTree(wallItems(papers)), [papers]);
  // the folders the lawyer opened and folded, kept for the matter; until they touch one, those that open of themselves
  const [chosen, setChosen] = useState(() => keptOpenFolders(matter));
  const folders = useMemo(() => chosen ?? new Set(openOfItself(nodes)), [chosen, nodes]);
  const toggle = (path: string, to?: boolean) => {
    const next = new Set(folders);
    if (to ?? !next.has(path)) next.add(path);
    else next.delete(path);
    keepOpenFolders(matter, next);
    setChosen(next);
  };
  // the last tile's open, and of which paper
  const [said, setSaid] = useState<{ path: string; opened: WordOpened } | null>(null);
  // the .docx whose tracked changes stand in the tiles' place, with their panel once its chunk is in
  const [changes, setChanges] = useState<{
    path: string;
    file: string;
    Pane: ChangesChunk["ChangesPane"];
    /** Where the list reads and decides, as the file's line gave it when the list opened: kept while it stands, so a
     * re-listing of the papers after a decision (the file's line without its changes for a moment, or for good once
     * the last is decided) never takes the list down and its Undo with it. */
    at: { transport: TrackedChanges["transport"]; matter: TrackedChanges["matter"] };
    /** Asked from the file's document tab: the list offers the way back to it. */
    fromDocument?: boolean;
  } | null>(null);
  // a document tab asked for its file's tracked changes: they stand in the tiles' place, as the tile's press puts them
  const asked = review?.asked ?? null;
  // each ask once, by its count: the effect runs again as the papers' openers change, and asks nothing new then
  const answered = useRef(0);
  useEffect(() => {
    // an ask of another matter's file is not this wall's: its path may name another file here
    if (asked === null || asked.matter !== matter || asked.n === answered.current) return;
    answered.current = asked.n;
    void loadChanges().then(
      (m) => {
        setSaid(null);
        const at = word.openerFor(asked.path)?.changes;
        if (at === undefined) return;
        setChanges({
          path: asked.path,
          file: asked.file,
          Pane: m.ChangesPane,
          at: { transport: at.transport, matter: at.matter },
          fromDocument: true,
        });
      },
      (error: unknown) => console.warn(`the tracked changes did not load: ${String(error)}`),
    );
  }, [asked, word, matter]);
  // Back gives the focus to the Tracked changes press it came from, once the tiles are back
  const back = useRef<string | null>(null);
  const saidBy = said && word.wallOpenerFor(said.path);
  const open = changes?.at;
  if (changes !== null && open !== undefined) {
    const { Pane } = changes;
    return (
      // one list per file: another file's list is made anew, with nothing of this one's (its decisions, Undo, lock)
      <Pane
        key={changes.path}
        transport={open.transport}
        matter={open.matter}
        path={changes.path}
        onBack={() => {
          back.current = changes.file;
          setChanges(null);
        }}
        {...(changes.fromDocument === true && review !== undefined
          ? { onDocument: () => review.toDocument(changes.file, changes.path) }
          : {})}
      />
    );
  }
  return (
    // a Word tile's tooltip mounts at the end of the wall, inside its landmark, not at the end of the body
    <LayerProvider>
      {/* Back from tracked changes gives the focus to the Tracked changes press it came from, once the list is back */}
      <div
        className="paper-wall"
        ref={(node) => {
          const from = back.current;
          if (node === null || from === null) return;
          back.current = null;
          document
            .getElementById(id(`paper-${from}`))
            ?.querySelector<HTMLElement>(".paper-act")
            ?.focus();
        }}
      >
        <PaperTree
          nodes={nodes}
          open={folders}
          onToggle={toggle}
          label={t(lang, "Documents")}
          awayFolder={() => awayWords(lang, platform, papers.place, true)}
          file={({ item, name }) => {
            if (item.kind === "away") {
              const words = awayWords(lang, platform, papers.place, item.folder);
              return (
                <PaperRow
                  key={`file:${item.path}`}
                  id={item.id}
                  name={name}
                  tip={words.tip}
                  label={words.tip}
                  icon={fileTypeIcon(item.path)}
                  tone={fileToneOf(item.path)}
                  away={words.line}
                />
              );
            }
            const { file, path } = item.paper;
            const opener = word.wallOpenerFor(path);
            const tracked = opener?.changes;
            const revealPaper = word.revealPaper;
            return (
              <PaperRow
                key={file}
                id={file}
                name={name}
                tip={name}
                {...(revealPaper === null
                  ? {}
                  : {
                      // refused (moved, gone): said under the tiles, as a refused open is
                      onReveal: () => {
                        setSaid(null);
                        void revealPaper(file).then((refused) => {
                          if (refused !== null)
                            setSaid({ path, opened: { refused, protectedView: false } });
                        });
                      },
                    })}
                icon={fileTypeIcon(path)}
                tone={fileToneOf(path)}
                {...(opener === null
                  ? {}
                  : {
                      onOpen: () => {
                        setSaid(null);
                        void opener.onOpen().then((opened) => setSaid({ path, opened }));
                      },
                      cue: opener.label,
                      testId: word.openerFor(path) === null ? "open-file" : "open-in-word",
                    })}
                {...(tracked === undefined
                  ? {}
                  : {
                      action: {
                        label: tracked.label,
                        testId: "tracked-changes",
                        onPress: () =>
                          // the preview at its first change; without one, the panel in the tiles' place
                          tracked.review() ||
                          void loadChanges().then(
                            (m) => {
                              setSaid(null);
                              setChanges({
                                path,
                                file,
                                Pane: m.ChangesPane,
                                at: { transport: tracked.transport, matter: tracked.matter },
                              });
                            },
                            (error: unknown) =>
                              console.warn(`the tracked changes did not load: ${String(error)}`),
                          ),
                      },
                    })}
              />
            );
          }}
        />
      </div>
      {said && (saidBy !== null || said.opened.refused !== null) && (
        <Suspense fallback={null}>
          <WallSaid
            opener={saidBy}
            opened={said.opened}
            onRefused={(refused) =>
              setSaid({ path: said.path, opened: { refused, protectedView: false } })
            }
          />
        </Suspense>
      )}
    </LayerProvider>
  );
}
