# Licences of copied code

Clauseo is GPL-3.0-or-later. Code copied from another project keeps that project's licence text in
this folder, one file per project, named after the licence and the project.

Each copied file starts with two lines (with the comment syntax of its language):

```
// SPDX-License-Identifier: MIT
// Copied from <repo> <path> at <commit>
```

| File | Project |
|---|---|
| [MIT-t3code.txt](MIT-t3code.txt) | T3 Code, https://github.com/pingdotgg/t3code |
| [ISC-lucide.txt](ISC-lucide.txt) | Lucide icons, https://github.com/lucide-icons/lucide: the shapes in `ui/components/src/icons/icons.tsx` |
| [OFL-1.1-anek.txt](OFL-1.1-anek.txt) | Anek fonts, https://github.com/EkType/Anek: the font files in `ui/app/public/fonts/`, which carry no header; a copy there, `OFL.txt`, ships with them in the built app |
| [OFL-1.1-carlito.txt](OFL-1.1-carlito.txt) | Carlito, https://github.com/googlefonts/carlito: Google Fonts' latin and latin-ext files in `ui/app/public/fonts/` (`Carlito-*.woff2`), the Word preview's face for Calibri; a copy, `OFL-carlito.txt`, ships with them |
| [Apache-2.0-caladea.txt](Apache-2.0-caladea.txt) | Caladea 1.002 (Huerta Tipografia), from the Chrome OS core fonts (crosextrafonts-20130214): its latin and latin-ext ranges in `ui/app/public/fonts/` (`Caladea-*.woff2`), the Word preview's face for Cambria, drawn to Cambria's metrics; a copy, `LICENSE-caladea.txt`, ships with them |
| [OFL-1.1-ptsans.txt](OFL-1.1-ptsans.txt) | PT Sans (ParaType), https://github.com/google/fonts/tree/main/ofl/ptsans: Google Fonts' latin and latin-ext files in `ui/app/public/fonts/` (`PTSans-*.woff2`), the Word preview's face for Aptos; a copy, `OFL-ptsans.txt`, ships with them |
| [CC-BY-SA-4.0-gfm-spec.txt](CC-BY-SA-4.0-gfm-spec.txt) | GitHub Flavored Markdown Spec, https://github.com/github/cmark-gfm `test/spec.txt` at 27d942c8b0a62d192f616e5bf3578f4b6a89e180: its 24 extension examples, test data only, in `ui/components/src/markdown/gfm-spec.json`, which carries no header (JSON has no comments); its `source` field names the file and commit |
| [MIT-micromark-extension-gfm-strikethrough.txt](MIT-micromark-extension-gfm-strikethrough.txt) | micromark-extension-gfm-strikethrough, https://github.com/micromark/micromark-extension-gfm-strikethrough `dev/lib/syntax.js` at a3a75cc000d5cb607ebef07ad76ff4dc2e0b3794: adapted for `==highlight==` in `ui/components/src/markdown/mark-syntax.ts` |
| [Apache-2.0-codex.txt](Apache-2.0-codex.txt) | OpenAI Codex, https://github.com/openai/codex `codex-rs/windows-sandbox-rs/src/acl.rs` at `rust-v0.162.1` (092d3acd6bec3e3a14bdc7e7a2810ab628ab759d): adapted, not copied, in `crates/sandbox/src/windows/acl.rs` (with `acl/object.rs` and `acl/walk.rs`) and `acl_bytes.rs`; `codex-rs/windows-sandbox-rs/src/no_reparse_dir.rs` at e7f32cf1928a35a9232a633a51c2a03b5a7e2c72 for `OBJ_DONT_REPARSE` in `acl/object.rs`; the upstream NOTICE heads the file; details in `crates/sandbox/src/windows/PROVENANCE.md` |
| [Apache-2.0-agent-browser.txt](Apache-2.0-agent-browser.txt) | agent-browser, https://github.com/vercel-labs/agent-browser at v0.41.1 (no NOTICE file upstream): the sidecar binary the desktop bundles, pinned in `crates/desktop/agent-browser.toml`; not copied code, so it carries no header. Also `crates/profile/assets/skills/agent-browser/SKILL.md`, adapted from its `skill-data/core/SKILL.md` at v0.41.1 and modified by Clauseo, which says so in its first lines |
