// @vitest-environment happy-dom
// The documents' tabs as a matter holds them (doc-tabs.ts's useRoomDocs): the tab a close brings to the front, as
// a press in the row does, counts as the most recent, so the three drawn are the three last in front.
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import type { PaneTab } from "../thread/helper-pane.ts";
import { useRoomDocs, type RoomDocs } from "./doc-tabs.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => document.body.replaceChildren());

test("the tab a close brings to the front is drawn as the most recent", async () => {
  const got: { docs: RoomDocs | null } = { docs: null };
  function Probe() {
    const [tab, setTab] = useState<PaneTab>("papers");
    const docs = useRoomDocs("m1", { tab, setTab }, () => {});
    useEffect(() => {
      got.docs = docs;
    });
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<Probe />));
  for (const f of ["a", "b", "c", "d", "e"])
    await act(async () => void got.docs!.preview(f, `${f}.pdf`));
  // a brought back by its press in the row: a, e, d are drawn
  await act(async () => got.docs!.show("doc:a"));
  expect([...got.docs!.live].sort()).toEqual(["a", "d", "e"]);
  // closing a brings b, beside it, to the front: b is drawn, d goes out
  await act(async () => got.docs!.close("a"));
  expect(got.docs!.front).toBe("b");
  expect([...got.docs!.live].sort()).toEqual(["b", "d", "e"]);
  await act(async () => root.unmount());
});
