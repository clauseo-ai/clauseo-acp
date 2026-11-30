// The frame's tokens.css, as the view build emits it (in memory): the design tokens' own rules, the day values and the
// night rule among them, made from the token files with no copy kept by hand, and never Tailwind's @theme.
import { createBuilder, type Rolldown } from "vite";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
});

test(
  "the view build emits tokens.css with --ground and the night rule, from the token files",
  { timeout: 60_000 },
  async () => {
    vi.stubEnv("NODE_ENV", "production");
    const builder = await createBuilder({
      configFile: "vite.view.config.ts",
      logLevel: "silent",
      build: { write: false },
    });
    const out = (await builder.build(builder.environments["frame"]!)) as
      | Rolldown.RolldownOutput
      | Rolldown.RolldownOutput[];
    const files = (Array.isArray(out) ? out : [out]).flatMap((o) => o.output);
    const sheet = files.find((f) => f.fileName === "tokens.css");
    expect(sheet?.type).toBe("asset");
    const css = String((sheet as Rolldown.OutputAsset).source);
    expect(css).toMatch(/:root\s*\{[^}]*--ground:/);
    expect(css).toMatch(/:root\[data-theme="night"\]\s*\{[^}]*--ground:/);
    // the Hindi and text size rules come with it; Tailwind's @theme and the files' comments do not
    expect(css).toContain(':root[data-text-size="18"]');
    expect(css).toContain(":lang(hi)");
    expect(css).not.toContain("@theme");
    expect(css).not.toContain("/*");
  },
);
