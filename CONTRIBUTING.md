# Contributing

Clauseo is GPL-3.0-or-later. Most code here is written by coding agents and checked by people.

Please follow the [code of conduct](CODE_OF_CONDUCT.md). Report a security problem privately, as
[SECURITY.md](SECURITY.md) says, never in an issue.

## How to help now

Thank you for wanting to help. For now, Clauseo takes issues, not code: please
[open an issue](https://github.com/clauseo-ai/clauseo-acp/issues/new/choose) for a bug, an idea or a
problem in the docs. We read every one. We don't take code pull requests from outside the team yet:
we close one with a note and keep its issue open. We will open code contributions later, and this
page will say so when we do.

The rest of this page is how the team works today, and how code contributions will work once they
open. The maintainers run the checks below and post their results on each pull request.

## Set up

You need:

- [rustup](https://rustup.rs). The toolchain in `rust-toolchain.toml` installs itself on the first
  `cargo` command.
- Node 24.11 or later, and pnpm at the version in `ui/package.json`'s `packageManager` field
  (`corepack enable` gives you that one).
- On Linux, WebKitGTK 4.1 (`libwebkit2gtk-4.1-dev` on Debian and Ubuntu) and the other packages
  [Tauri's prerequisites](https://v2.tauri.app/start/prerequisites/) list.

Then, from the repo root:

```sh
cargo xtask setup --binaries
lefthook install
pnpm -C ui install --frozen-lockfile
cargo xtask check --quick
```

`setup --binaries` installs the pinned cargo tools, gitleaks and lefthook; `lefthook install` turns
on the pre-commit and pre-push hooks.

The first check builds the whole workspace: allow about ten minutes and several GB in `target/`.
Later runs check only the crates you changed.

## Steps

1. **Pick an issue.** For anything bigger than a small fix, open an issue first, or comment on one,
   so we agree on the approach before you write it. Maintainers write a brief for each task (goal,
   files, checks); an issue that says the same is enough.
2. **Give the brief to your agent, if you use one.** One agent per task.
3. **Work in a worktree.** `git worktree add ../clauseo-<task> -b <task>`. Never share a worktree or
   a `target/` folder between agents.
4. **Commit with sign-off.** `git commit -s` on every commit (the DCO,
   https://developercertificate.org). The `Signed-off-by` email must match the author email.
   A pull request with a commit that lacks it fails the DCO check.
5. **Sign the CLA** (outside contributors, on your first pull request). Add your signature file as
   described in `cla/README.md`. The founders are covered by their agreement with the company.
6. **Run the check.** `cargo xtask check` must pass.
7. **Open a pull request** with the template filled in, including the brief's checks and their output.
8. **Get one approval.** Someone other than the author approves. Reviews follow the bar below.
   A change to a path in `.github/CODEOWNERS` also needs that path's code owner.
9. **Merge** once the checks pass.

## Reviewing

A review comment is one of three kinds, and says which:

- **blocking**: only for wrong behaviour on a path that can run, data loss or corruption (stored
  formats included), a security or privacy hole, a public interface or stored format that is costly
  to change later, or a failing check.
- **suggestion**: worth doing; the author decides whether now or as a follow-up issue.
- **nit**: wording, naming, style. Never blocks.

At most two rounds of blocking comments. After the second, what is left becomes follow-up issues and
the pull request merges once the checks pass. A later round adds no new blocking comment on lines that
have not changed since the previous round, unless it is a real bug. Tooling, CI and docs pull
requests need passing checks and a read, not an edge-case hunt. Core crates (`protocol`,
`reducer`, `store`, `matters`, `host`, `acp`, `sandbox`) and the other paths in `.github/CODEOWNERS` need the
code owner's approval; everything else needs one approval from anyone other than the author.

## If a check fails

- Every `cargo xtask check` failure prints `file:line: what` and a `fix:` line. Do what it says.
- A test named in the quarantine list of `.config/nextest.toml` is a known flake: the maintainers'
  checks leave it out, but a local check still runs it. If it fails, run it again, and say so in the pull request.
- Missing sign-off: `git rebase --signoff origin/main && git push --force-with-lease`.
- A change to `Cargo.lock` or `ui/pnpm-lock.yaml` (Dependabot's included) needs
  `cargo xtask notices write`, as the notices check's `fix:` line says; commit the file it rewrites.

## Licence

Contributions are licensed under the GPL-3.0-or-later, as in `LICENSE`. Code copied from another project keeps
its licence text in `LICENSES/` and an SPDX header in each copied file.
