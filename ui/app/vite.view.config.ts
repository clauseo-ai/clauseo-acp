// The sealed frame's own assets, built after the app's pages by `vite build` (vite.config.ts's buildApp calls
// buildViewAssets) into dist/view/, where the desktop serves them at
// `<page-origin>/view/*` (crates/desktop, the `clauseo-page` address): frame.js (the starter), tokens.css (the design
// tokens' own :root rules, tokensSheet below), kit.js and kit.css (window.clauseo and the look), d3.js (window.d3). Each is one classic script with a fixed name and no hash, as the
// frame's page names them (view-frame/compose.ts); each is its own build (an environment), as a script that
// imports nothing must be. No public files: the faces are the app's own, at /fonts.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createBuilder, defineConfig, type Plugin, type UserConfig, type ViteBuilder } from "vite";

/** Each asset by its name, from its entry. */
export const VIEW_ENTRIES = {
  frame: "src/view-frame/frame.ts",
  kit: "src/view-frame/kit.ts",
  d3: "src/view-frame/d3.ts",
} as const;

/** The design tokens' files whose rules are plain CSS (:root and its night, lite, Hindi, text size and motion rules):
 * their one home. tokens-theme.css is Tailwind's @theme, which the frame has no use for. */
export const TOKEN_SHEETS = ["tokens-colour.css", "tokens-type.css", "tokens-parts.css"] as const;

/** tokens.css: the token files' rules as they are, their comments left out. */
export const tokensCss = (): string =>
  TOKEN_SHEETS.map((name) =>
    readFileSync(new URL(`../components/src/styles/${name}`, import.meta.url), "utf8"),
  )
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\n\s*\n+/g, "\n");

/** Emits tokens.css with the frame's build, so the frame's page has Clauseo's own values under the lent ones and in
 * check mode, which lends none. */
function tokensSheet(): Plugin {
  return {
    name: "clauseo-view-tokens",
    applyToEnvironment: (environment) => environment.name === "frame",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "tokens.css", source: tokensCss() });
    },
  };
}

const environments: NonNullable<UserConfig["environments"]> = {};
for (const [name, entry] of Object.entries(VIEW_ENTRIES))
  environments[name] = {
    consumer: "client",
    build: {
      // the first build empties dist/view; the rest add to it
      emptyOutDir: name === "frame",
      lib: {
        entry,
        formats: ["iife"],
        name: `clauseo_${name}`,
        fileName: () => `${name}.js`,
        cssFileName: name,
      },
    },
  };

export default defineConfig({
  plugins: [tokensSheet()],
  publicDir: false,
  build: { target: "es2022", outDir: "dist/view", assetsInlineLimit: 0, minify: true },
  environments,
  builder: {
    async buildApp(builder: ViteBuilder) {
      for (const name of Object.keys(VIEW_ENTRIES))
        await builder.build(builder.environments[name]!);
    },
  },
});

/** Builds the frame's assets into dist/view/: the app's `vite build` runs it after its pages, which empty dist/. */
export async function buildViewAssets(): Promise<void> {
  const builder = await createBuilder({
    configFile: fileURLToPath(new URL("./vite.view.config.ts", import.meta.url)),
  });
  await builder.buildApp();
}
