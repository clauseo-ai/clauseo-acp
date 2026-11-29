// The sealed frame on Windows. wry (0.57, `with_initialization_script_for_main_only`) adds every
// initialization script to subframes there whatever `for_main_frame_only` says, since WebView2's
// AddScriptToExecuteOnDocumentCreated runs in child frames too: Tauri's IPC script, with its
// invoke key, would run inside an interactive view's frame. The frame's starter takes it away
// before the page's own script runs. This drives the real app: from the main page it makes the
// sealed frame the room makes (`sandbox="allow-scripts"` on clauseo-page's https form), loads a
// probe page into it through the bridge's `load` message, and reads what the probe saw. It also
// checks the browser process got the switch that stops WebRTC over UDP
// (crates/desktop/src/navigation/browser_args.rs, NO_WEBRTC_UDP).

import { expect } from "@playwright/test";
import { test } from "./fixture.ts";
import { argumentsOf, browserProcesses, processTree } from "./memory.ts";

/** The sealed frame's starter page on Windows (every window uses the https scheme). */
const FRAME = "https://clauseo-page.localhost/frame";

/** The switch every window's WebView2 starts with: a copy of NO_WEBRTC_UDP in browser_args.rs. */
const NO_WEBRTC_UDP = "--force-webrtc-ip-handling-policy=disable_non_proxied_udp";

/** What the probe page saw inside the frame. */
interface Probe {
  /** `typeof window.__TAURI_INTERNALS__`. */
  internals: string;
  /** `typeof window.ipc`, wry's own postMessage wrapper. */
  ipc: string;
  /** An invoke through Tauri's internals: "answered", or why it failed. */
  invoke: string;
  /** A request to Tauri's IPC protocol: "answered", or "failed". */
  fetchIpc: string;
}

/** The probe: the page an agent could write, asking for a command every way it can. */
const PROBE = `<p>probe</p><script>
(async () => {
  const out = { internals: typeof window.__TAURI_INTERNALS__, ipc: typeof window.ipc };
  try {
    await window.__TAURI_INTERNALS__.invoke("display_info");
    out.invoke = "answered";
  } catch (error) {
    out.invoke = "failed: " + String(error && error.name ? error.name : error);
  }
  try {
    await fetch("https://ipc.localhost/display_info", { method: "POST", body: "{}" });
    out.fetchIpc = "answered";
  } catch {
    out.fetchIpc = "failed";
  }
  parent.postMessage({ clauseo_probe: out }, "*");
})();
</script>`;

test("the sealed frame holds no Tauri IPC, and WebView2 starts with WebRTC's UDP off", async ({
  app,
}) => {
  await test.step("the browser process got the WebRTC switch", async () => {
    const browsers = browserProcesses(await processTree(app.pid));
    expect(browsers).toHaveLength(1);
    expect(argumentsOf(browsers[0]?.commandLine ?? "")).toContain(NO_WEBRTC_UDP);
  });

  await test.step("a page in the sealed frame finds no IPC and cannot invoke", async () => {
    const probe = await app.page.evaluate(
      ({ src, html }) =>
        new Promise<Probe>((resolve, reject) => {
          const frame = document.createElement("iframe");
          frame.setAttribute("sandbox", "allow-scripts");
          const timer = window.setTimeout(
            () => reject(new Error("the probe never answered")),
            30_000,
          );
          window.addEventListener("message", (event) => {
            if (event.source !== frame.contentWindow) return;
            const data: unknown = event.data;
            if (typeof data !== "object" || data === null) return;
            if ("type" in data && data.type === "hello") {
              frame.contentWindow?.postMessage(
                {
                  clauseo_view: 1,
                  type: "load",
                  html,
                  theme: "light",
                  lang: "en",
                  tokens: {},
                  mode: "live",
                },
                "*",
              );
            } else if ("clauseo_probe" in data) {
              window.clearTimeout(timer);
              frame.remove();
              resolve(data.clauseo_probe as Probe);
            }
          });
          frame.src = src;
          document.body.append(frame);
        }),
      { src: FRAME, html: PROBE },
    );
    expect(probe.internals).toBe("undefined");
    expect(probe.invoke).toMatch(/^failed/);
    expect(probe.fetchIpc).toBe("failed");
  });
});
