import { expect, test } from "vitest";
import { FakeTransport } from "./transport/fake-transport.ts";
import { NullTransport, internalError, type HostTransport } from "./transport/host-transport.ts";
import tauriConf from "../../../crates/desktop/tauri.conf.json" with { type: "json" };
import { guessPlatform, hostDisplayInfo, pageOrigin } from "./platform.ts";

test("the host's report decides the platform; only a transport with no host guesses", async () => {
  expect((await hostDisplayInfo(new FakeTransport({ platform: "windows" }))).platform).toBe(
    "windows",
  );
  expect(await hostDisplayInfo(new NullTransport())).toEqual({
    platform: guessPlatform(),
    release_date: null,
    test_build: false,
    release_mode: "release",
    smart_app_control: null,
  });
});

test("the host's release date comes with its report; a transport with no host has none", async () => {
  expect(
    await hostDisplayInfo(new FakeTransport({ platform: "mac", releaseDate: "2026-11-03" })),
  ).toEqual({
    platform: "mac",
    release_date: "2026-11-03",
    test_build: false,
    release_mode: "release",
    smart_app_control: null,
  });
});

test("the host's Smart App Control state comes with its report; unknown when it says none", async () => {
  expect(
    (await hostDisplayInfo(new FakeTransport({ smartAppControl: "evaluation" }))).smart_app_control,
  ).toBe("evaluation");
  expect((await hostDisplayInfo(new FakeTransport({}))).smart_app_control).toBeNull();
});

test("the host's test-build word comes with its report", async () => {
  expect(await hostDisplayInfo(new FakeTransport({ testBuild: true }))).toMatchObject({
    test_build: true,
  });
});

test("the host's release mode comes with its report, and a test build reports test", async () => {
  expect(await hostDisplayInfo(new FakeTransport({ releaseMode: "dry" }))).toMatchObject({
    release_mode: "dry",
  });
  expect(await hostDisplayInfo(new FakeTransport({ testBuild: true }))).toMatchObject({
    release_mode: "test",
  });
});

test("a desktop transport whose display_info fails rejects instead of guessing", async () => {
  const failing = {
    kind: "tauri",
    displayInfo: () => Promise.reject(internalError("down")),
  } as unknown as HostTransport;
  await expect(hostDisplayInfo(failing)).rejects.toMatchObject({ code: "internal" });
});

test("a view's frame comes from an origin the app's CSP lets it frame, on every platform", () => {
  const frames =
    /(?:^|;)\s*frame-src ([^;]*)/.exec(tauriConf.app.security.csp)?.[1]?.split(/\s+/) ?? [];
  expect(pageOrigin("windows")).toBe("https://clauseo-page.localhost");
  expect(frames).toContain(pageOrigin("windows"));
  // the scheme itself, as the CSP names it
  expect(frames).toContain(`${new URL(pageOrigin("mac")).protocol}`);
  expect(frames.some((source) => source.startsWith("http://"))).toBe(false);
});
