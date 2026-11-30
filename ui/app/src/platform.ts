// The computer's OS, as the app shows it, and the release date the host reports. Inside the desktop app the host says
// which OS it runs on and what date this release has (`display_info`); that report is the only source there. A page
// outside Tauri (the dev-only gallery, the dev server in a browser, tests) has no host to ask, and falls back to the
// webview's own navigator, with no release date.
import type { Platform } from "@clauseo/components/lib/display.ts";
import { osOf } from "@clauseo/components/lib/words-ui.ts";
import type { DisplayInfo, HostTransport } from "./transport/host-transport.ts";

/** The OS from the webview's navigator: userAgentData.platform where there is one, else navigator.platform or the
 * user agent. The Mac where there is no navigator. For pages without a host only. */
export function guessPlatform(): Platform {
  const nav = globalThis.navigator as
    | (Navigator & { userAgentData?: { platform?: string } })
    | undefined;
  if (nav === undefined) return "mac";
  return osOf(nav.userAgentData?.platform || nav.platform || nav.userAgent);
}

/** The host's `display_info`: the OS the host runs on and its release date. Only a transport that reaches no host
 * (`"null"`) falls back, to `guessPlatform` and no date; a desktop transport whose call fails rejects, so a wrong guess
 * never stands in for the host's answer. */
export async function hostDisplayInfo(transport: HostTransport): Promise<DisplayInfo> {
  if (transport.kind === "null")
    return {
      platform: guessPlatform(),
      release_date: null,
      test_build: false,
      release_mode: "release",
      smart_app_control: null,
    };
  return transport.displayInfo();
}

/** The origin of Clauseo's private address for an interactive view's sealed frame (the desktop's `clauseo-page` scheme):
 * WebView2 reaches a custom scheme only as a host under localhost on Windows, and every window there uses the https form
 * (`use_https_scheme`), the only one the app's CSP and the navigation guard allow; WKWebView and WebKitGTK take the
 * scheme itself. Never `http://clauseo-page.localhost`: nothing serves it, and any `*.localhost` resolves to this computer. */
export const pageOrigin = (platform: Platform): string =>
  platform === "windows" ? "https://clauseo-page.localhost" : "clauseo-page://localhost";
