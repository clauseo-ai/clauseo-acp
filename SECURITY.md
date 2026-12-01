# Security policy

Clauseo holds lawyers' matter files and runs an AI agent beside them, so we treat security reports
as urgent.

## Reporting a vulnerability

Report it privately through GitHub: open
https://github.com/clauseo-ai/clauseo-acp/security/advisories/new (the repository's **Security**
tab, then **Report a vulnerability**). Only the maintainers can see the report.

Please do not open a public issue, pull request or discussion about it, and do not include real
client documents or personal data in the report.

Include what you can of:

- the Clauseo version (Settings, About) and the operating system;
- the agent in use (Claude Code or Codex) and its version, if the agent is involved;
- the steps to reproduce, and what an attacker gains;
- a proof of concept, if you have one.

## What happens next

We confirm that we received the report, work with you on the details, and tell you when a fix
ships. We credit you in the advisory unless you ask us not to. Please give us a reasonable time to
release a fix before you disclose the problem.

## Scope

In scope: this repository, meaning the desktop app (`crates/`, `ui/`), the agent sandbox, the
`clauseo-mcp` sidecar, the installers and updates built from it, and the counts service in
`services/counts-worker/`. [docs/threat-model.md](docs/threat-model.md) says what Clauseo protects
and which protections are built today.

Out of scope: bugs in the agents themselves (Claude Code, Codex) or in other upstream projects;
report those to their owners. Tell us too if a bug there puts Clauseo's users at risk.

## Supported versions

Fixes go into the newest release. Clauseo updates itself, so please check that the problem is
still there in the newest version before you report it.
