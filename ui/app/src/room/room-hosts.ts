// The room's hosts made once per transport: the answers' MarkdownHost, the papers' openers (word/open-in-word.ts) and
// the press that opens a paper with a preview as a tab (preview/room-docs.ts), and, in the desktop app, what Versions
// opens and shows files with. Apart from room.tsx to keep that file under the size limit.
import { useEffect, useMemo } from "react";
import type { MarkdownHost } from "@clauseo/components/markdown/host.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import type { MatterId } from "../transport/protocol.ts";
import type { ActRefusals } from "./act-refusals.ts";
import type { PapersHost } from "./host-next.ts";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { AnswerHost, type ListedPapers, type PreviewPress } from "./open.ts";
import { usePreviewPress, type PreviewPressOf } from "./preview/room-docs.ts";
import { useWordOpeners, type WordOpen } from "./word/open-in-word.ts";
import type { StandIns } from "./versions/stand-ins.ts";

/** The answers' MarkdownHost (open.ts): one object per transport and matter, so a new papers list or a streaming row
 * never makes a new one; the wall's papers reach it as they arrive. */
export function useAnswerHost(
  transport: HostTransport,
  matter: MatterId | null,
  listed: ListedPapers,
  refusals: ActRefusals,
  papers: PapersHost | null,
  preview: PreviewPress | null = null,
): MarkdownHost {
  const host = useMemo(
    () => new AnswerHost(transport, matter, refusals, papers, preview),
    [transport, matter, refusals, papers, preview],
  );
  useEffect(() => host.show(listed), [host, listed]);
  return host;
}

/** The open matter's hosts: the answers' host and the papers' openers, each opening a paper with a preview as a tab
 * through the one press (bound to the pane's tabs once they exist, `bind`), and what the tabs need of them. */
export type RoomHosts = PreviewPressOf & {
  readonly transport: HostTransport;
  readonly matter: MatterId | null;
  readonly listed: ListedPapers;
  readonly refusals: ActRefusals;
  readonly answers: MarkdownHost;
  readonly word: WordOpen;
};

export function useRoomHosts(
  transport: HostTransport,
  matter: MatterId | null,
  listed: ListedPapers,
  hosts: { readonly refusals: ActRefusals; readonly next: { readonly papers: PapersHost | null } },
  lang: Lang,
): RoomHosts {
  const { press, bind } = usePreviewPress();
  const { refusals } = hosts;
  const answers = useAnswerHost(transport, matter, listed, refusals, hosts.next.papers, press);
  const word = useWordOpeners(transport, listed, lang, press);
  return { press, bind, transport, matter, listed, refusals, answers, word };
}

/** What Versions opens and shows files with in the desktop app: the transport's own (H11). */
export function useTransportStandIns(transport: HostTransport): StandIns {
  return useMemo(
    () => ({
      openFile: (file) => transport.openFile(file),
      reveal: (target) => transport.reveal(target),
    }),
    [transport],
  );
}
