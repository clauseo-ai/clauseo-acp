<p align="center">
  <img src="crates/desktop/icons/128x128@2x.png" width="96" height="96" alt="The Clauseo icon, a comma">
</p>

<h1 align="center">Clauseo</h1>

<p align="center">
  <a href="https://clauseo.chat">Download</a> ·
  <a href="https://clauseo.chat">Website</a> ·
  <a href="https://github.com/clauseo-ai/clauseo-acp/releases">All releases</a>
</p>

Clauseo is a desktop app for lawyers. You open a matter, describe the job, and an AI agent does it
on the documents in that matter's folder. It reads the file, builds the chronology, drafts the
notice or marks up the contract, and the changes land in your Word files.

The agent is one you already have. Sign in with ChatGPT and Clauseo runs Codex, or sign in with
Claude and it runs Claude Code. Clauseo itself is free and open source.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/clauseo-night.png">
  <img src="docs/images/clauseo-day.png" alt="Clauseo with a sample matter open. The agent has built a chronology of an insurance claim, each event cited to its page in the matter's documents, which are listed on the right.">
</picture>

## What you need

- A Mac with macOS 13 or later. Apple silicon is always built. Intel Macs get a build in a release
  when it passes, so check the release's files.
- A Windows 10 or 11 PC, Intel, AMD or ARM.
- A ChatGPT or Claude account. Any ChatGPT plan works, the free one included. Claude needs Pro or
  higher, and Max is the better fit for long jobs.

You don't need a terminal. On first start Clauseo downloads the agent, sets it up and signs you in
through ChatGPT's or Claude's own sign-in page.

## Install

### Mac

Download Clauseo for Mac from [clauseo.chat](https://clauseo.chat), open the `.dmg` and drag
Clauseo into Applications. Apple has checked and notarised the app, so the first time you open it
your Mac asks once whether you want to, and you click **Open**.

### Windows

Download Clauseo for Windows from [clauseo.chat](https://clauseo.chat). The installer isn't
code-signed, so Windows asks you to confirm it twice.

1. In Edge, if the download "isn't commonly downloaded", open the **…** menu on it and choose
   **Keep**. Then open **Show more** and choose **Keep anyway**. The same menu has **Report this app
   as safe**, and each report helps the next lawyer get fewer warnings.
2. When you run the installer and see "Windows protected your PC", choose **More info**, then
   **Run anyway**.

The installer sets Clauseo up for your Windows account and asks for no administrator password.
[Installing on Windows](docs/install/windows.md) has the same steps with more detail, and
[Windows in S mode](docs/install/windows-s-mode.md) covers the PCs that only run Store apps.

Clauseo updates itself. When a new version is out, the app downloads it and installs it on the
next restart.

## Where your work goes

Your matters are folders on your computer. The agent changes files in the matter's folder without
asking each time, which is what lets it finish a whole job while you do something else.

Clauseo saves a version of the matter before and after every turn, on your computer. You can see
exactly what each turn changed and undo any of them.

Here is what leaves your computer, and where it goes:

- What you and your documents tell the agent goes to OpenAI or Anthropic, under your own account
  with them, as it would if you used Codex or Claude Code directly.
- The agent can search the web and open web pages while it works.
- Clauseo sends anonymous usage counts and crash reports to Clauseo. They contain no document
  text. You can turn them off in **Settings › Privacy**.
- Clauseo checks GitHub for updates, and on first start downloads Node.js and the agent.
- Any tool or connector you add talks to its own service. Clauseo Case Law, for example, sends
  your case-law searches through Clauseo's server.

A firm's IT team will want [Clauseo for firm IT](docs/firm-it.md). It lists every host Clauseo
reaches, the installers for managed machines and the policy keys that lock settings. The
[threat model](docs/threat-model.md) says what Clauseo protects and how.

## Help

[Open an issue](https://github.com/clauseo-ai/clauseo-acp/issues) if something breaks. If an AI
tool's setup stops partway, [this page](docs/install/security-software.md) usually fixes it.
Found a security hole? Don't file an issue. The
[security policy](https://github.com/clauseo-ai/clauseo-acp/security/policy) says how to report
it privately.

---

## For developers

Clauseo is an [ACP](https://agentclientprotocol.com) client. A Rust session host does the work, a
thin Tauri 2 shell holds the window, and the UI is React. The agent runs in its own process behind
its ACP adapter and talks to the host over stdio. The core crates run without a window, and the host
logs every event to one SQLite file in the app's data folder.

- [`ARCHITECTURE.md`](ARCHITECTURE.md) has the crate map, the dependency rules and how events flow.
- [`GLOSSARY.md`](GLOSSARY.md) gives each thing one name.
- [`docs/decisions/`](docs/decisions/) records why each part is built the way it is.
- [`AGENTS.md`](AGENTS.md) is the rulebook for coding agents, with the everyday commands.

### Build and run

You need rustup, Node 24.11 or later and pnpm. Rustup installs the pinned Rust from
`rust-toolchain.toml` by itself.

```sh
cargo xtask setup                          # the pinned cargo tools; checks gitleaks and lefthook
pnpm -C ui install --frozen-lockfile       # frontend dependencies
CLAUSEO_DATA_DIR=/tmp/clauseo-dev pnpm -C ui tauri dev
cargo xtask check                          # what CI runs, plus this OS's tests
```

Set `CLAUSEO_DATA_DIR` for dev runs. Without it the app uses the real data folder, the one that
holds your own matters and settings.

The default test suite needs no real agent and no network. The scripted agent in
`crates/fake_agent` plays the agent's part.

### Contributing

For now, Clauseo takes issues, not code. Please
[open an issue](https://github.com/clauseo-ai/clauseo-acp/issues/new/choose) for a bug, an idea or a
problem in the docs. Code pull requests from outside the team will open later.
[`CONTRIBUTING.md`](CONTRIBUTING.md) says how the team works today: one worktree per task,
`git commit -s` on every commit, the CLA ([`cla/README.md`](cla/README.md)) and a passing
`cargo xtask check`.

## Licence

Clauseo is licensed under the [GNU General Public License v3.0 or later](LICENSE). Code taken from
other projects keeps its own licence, listed in [`LICENSES/`](LICENSES/).
