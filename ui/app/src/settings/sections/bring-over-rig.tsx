// The settings window over FakeTransport for Settings › Bring over from other apps' tests and shots: open at
// #bring-over over a FakeBringOver host (bring-over-fake.ts) with both pickers, Tools' fake commands, and helpers to
// press and read. Not a test itself.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { settled } from "@clauseo/components/lib/late.ts";
import { connectDisplay } from "../../display/connect.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { PickedFolder } from "../../transport/protocol.ts";
import { SettingsApp } from "../settings-app.tsx";
import { FakeBringOver } from "./bring-over-fake.ts";
import { SETTINGS } from "./skills-rig.tsx";
import { FakeTools, type FakeImports } from "./tools-fake.ts";
import { provideTools } from "./tools-model.ts";

export type Rig = Awaited<ReturnType<typeof mount>>;

export async function mount(
  host = new FakeBringOver(),
  {
    exportPath = "/Users/r/Downloads/chatgpt-export.zip" as string | null | (() => string | null),
    folder = null as PickedFolder | null | (() => PickedFolder | null),
    imports = {} as FakeImports,
  } = {},
) {
  history.replaceState(null, "", "/settings.html#bring-over");
  const transport = new FakeTransport({
    next: {
      query: (query) => {
        if (query === "get_settings") return { settings: SETTINGS };
        throw new Error("not scripted");
      },
    },
    query: async (query) => {
      const answer = await host.query(query);
      if (answer === null) throw new Error("not scripted");
      return answer;
    },
    dispatch: async (envelope) => (await host.dispatch(envelope)) ?? "done",
    pickSkill: () => "/Users/r/Downloads/lease-review.zip",
    pickExport: () => (typeof exportPath === "function" ? exportPath() : exportPath),
    pickChatsFolder: () => (typeof folder === "function" ? folder() : folder),
  });
  provideTools(
    transport,
    new FakeTools({ control: "lawyer", servers: [], suggested: [] }, { imports }),
  );
  const store = connectDisplay(transport).store;
  const el = document.createElement("div");
  document.body.append(el);
  const root: Root = createRoot(el);
  const settle = async () => {
    for (let i = 0; i < 4; i += 1) await act(async () => settled());
  };
  await act(async () =>
    root.render(<SettingsApp store={store} transport={transport} windowControls={null} />),
  );
  await settle();
  const pane = () => el.querySelector("main.set-pane") as HTMLElement;
  const q = (sel: string) => pane().querySelector<HTMLElement>(sel);
  const click = async (target: HTMLElement | null | undefined) => {
    if (target === null || target === undefined) throw new Error("nothing to click");
    await act(async () => target.click());
    await settle();
  };
  return {
    el,
    host,
    transport,
    pane,
    q,
    settle,
    click,
    press: (testid: string) => click(q(`[data-testid="${testid}"]`)),
    text: (testid: string) => q(`[data-testid="${testid}"]`)?.textContent ?? null,
    titles: () => [...pane().querySelectorAll(".bo-chat-title")].map((n) => n.textContent ?? ""),
    unmount: async () => {
      await act(async () => root.unmount());
      el.remove();
      store.dispose();
    },
  };
}
