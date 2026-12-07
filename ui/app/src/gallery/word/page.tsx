// The Word preview's dev page: a sample or a chosen file in the preview, at the width asked for. Decisions are logged
// and make the file's version change after a short while, as the host's write would.
import { MORE } from "@clauseo/components/docx/samples-more.ts";
import { THIRD } from "@clauseo/components/docx/samples-third.ts";
import { SAMPLES as FIRST } from "@clauseo/components/docx/samples.ts";

const SAMPLES = { ...FIRST, ...MORE, ...THIRD };
import { useEffect, useState } from "react";
import { loadSheet, WordView } from "../../room/preview/word/word-chunk.ts";

const q = new URLSearchParams(globalThis.location.search);

/** A comment write as the host would make it: a short while, then done (or refused with ?refuse=1). */
const writeComment = (what: string) =>
  new Promise<"done">((done, refused) => {
    console.info(what);
    setTimeout(() => (q.get("refuse") === "1" ? refused(new Error("refused")) : done("done")), 300);
  });

export function WordPage() {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [name, setName] = useState(q.get("sample") ?? "notice");
  const [version, setVersion] = useState(0);
  const [width, setWidth] = useState(Number(q.get("width") ?? "760"));
  const [expanded, setExpanded] = useState(q.get("expanded") === "1");
  const [held, setHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  const [decided, setDecided] = useState<"accept" | "reject" | null>(null);
  const [ready, setReady] = useState(false);
  const [asked, setAsked] = useState("");
  // ?mark=words, as many as wanted: numbered marks, the pressed one in hand
  const [marks] = useState(() => q.getAll("mark").map((words, i) => ({ n: i + 1, words })));
  const [markNow, setMarkNow] = useState<number | null>(null);
  // open and close the preview: by hand, or ?cycle=N times on its own (8 s open, 4 s closed), for memory checks
  const [shown, setShown] = useState(true);
  // the place the view reports, kept while it is closed as a tab keeps it; closing hides it a moment first, as a tab
  // put away is hidden before it goes
  const [kept, setKept] = useState<unknown>(null);
  const [hiding, setHiding] = useState(false);
  const toggle = () => {
    if (!shown) setShown(true);
    else {
      setHiding(true);
      setTimeout(() => {
        setHiding(false);
        setShown(false);
      }, 300);
    }
  };
  const [cycles, setCycles] = useState(0);
  useEffect(() => {
    const n = Number(q.get("cycle") ?? "0");
    if (n <= 0 || cycles >= n * 2) return;
    const t = setTimeout(
      () => {
        setShown((s) => !s);
        setCycles((c) => c + 1);
      },
      shown ? 8000 : 4000,
    );
    return () => clearTimeout(t);
  }, [cycles, shown]);
  useEffect(() => {
    void loadSheet().then(() => setReady(true));
  }, []);
  useEffect(() => {
    const make = SAMPLES[name];
    if (make !== undefined)
      void make().then(setBytes, (e: unknown) => console.error(`sample ${name}`, e));
  }, [name]);
  const decide =
    (what: "accept" | "reject") => (shown: readonly { ids: number[] }[], drawn: string) => {
      console.info(`${what} ${shown.flatMap((s) => s.ids).join(",")} on ${drawn}`);
      setBusy(true);
      return new Promise<"done">((done) =>
        setTimeout(() => {
          setBusy(false);
          setDecided(what);
          done("done");
        }, 300),
      );
    };
  const at = q.get("at");
  return (
    <div
      className="grid gap-s3 p-s4 min-h-screen bg-ground text-primary content-start"
      data-testid="word-page"
    >
      <div className="flex flex-wrap gap-s3 items-center text-small">
        <select value={name} onChange={(e) => setName(e.target.value)} data-testid="sample">
          {Object.keys(SAMPLES).map((k) => (
            <option key={k}>{k}</option>
          ))}
          {SAMPLES[name] === undefined && <option>{name}</option>}
        </select>
        <input
          type="file"
          accept=".docx"
          data-testid="file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f === undefined) return;
            setName(f.name);
            void f.arrayBuffer().then((b) => setBytes(new Uint8Array(b)));
          }}
        />
        <select
          value={width}
          onChange={(e) => setWidth(Number(e.target.value))}
          data-testid="width"
        >
          {[420, 560, 640, 760, 1000, 1280].map((w) => (
            <option key={w} value={w}>
              {w} px
            </option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={held} onChange={(e) => setHeld(e.target.checked)} /> Word
          holds it
        </label>
        <button type="button" onClick={() => setVersion((v) => v + 1)} data-testid="bump">
          Changed on disk
        </button>
        <span data-testid="asked">{asked}</span>
      </div>
      <button type="button" data-testid="toggle" onClick={toggle}>
        {shown ? "Close" : "Open"} ({cycles})
      </button>
      {ready && bytes !== null && shown && (
        <div
          className="relative"
          style={{
            width: expanded ? "100%" : width,
            height: expanded ? "calc(100vh - 80px)" : 720,
            ...(hiding && { display: "none" }),
          }}
        >
          <WordView
            key={name}
            name={name}
            version={`${name}:${version}:${bytes.length}`}
            load={() => Promise.resolve(bytes.slice().buffer)}
            expanded={expanded}
            onExpand={() => setExpanded(true)}
            onCollapse={() => setExpanded(false)}
            onOpenInWord={() => console.info("open in Word")}
            openAt={at === "first" ? { change: "first" } : at !== null ? { words: at } : null}
            review={{
              accept: decide("accept"),
              reject: decide("reject"),
              acceptAll: (shown, _only, drawn) => decide("accept")(shown, drawn),
              undo: () => setDecided(null),
              decided,
              busy,
              held,
            }}
            clauseoAuthor="Clauseo"
            kept={kept}
            onKeep={setKept}
            onAsk={setAsked}
            onOpenLink={(u) => console.info(`link ${u}`)}
            comments={{
              // ?refuse=1: every write fails, as when the host can't save the file
              reply: (id: string, text: string) => writeComment(`reply ${id} ${text}`),
              resolve: (id: string) => writeComment(`resolve ${id}`),
              reopen: (id: string) => writeComment(`reopen ${id}`),
              busy,
              held,
            }}
            marks={marks}
            hand={markNow}
            onMark={setMarkNow}
          />
        </div>
      )}
    </div>
  );
}
