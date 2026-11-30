# 0063: Suggested tools and the tools' browser sign-in

## Context

A lawyer who has just signed in to Claude or ChatGPT has no tools beyond the agent's own: web search,
the browser and the matter's files. Case law, legislation and court data come from MCP servers the
lawyer would have to find and set up. Rohan decided on 2026-11-29 that Clauseo suggests a few such
tools, on first start and in Settings › Tools, and that adding one works the way Claude Code and the
Claude desktop app add a tool: a name and an address, then a browser sign-in when the tool asks for
one (OAuth, as the MCP authorization specification describes it). Clauseo's own case-law connector
stays and is offered among the suggestions as "Indian case law, by Clauseo"; Settings › Connectors
folds into Tools.

Research on 2026-11-29 (makers' own pages, their servers' public sign-in metadata, the MCP
directories and Anthropic's `claude-for-legal` plugins) found that almost every legal tool lawyers
pay for asks for a browser sign-in, and that most let a new app register itself (RFC 7591). Before
this record Clauseo sent only fixed headers to a remote server, so none of those could be added.

## Decision

- **One built-in list.** The host holds the suggested tools (`actor/mcp/suggested.rs`): each one's
  name, `https` address, access (none, a key in a named header, or a browser sign-in), cost, region
  and whether first start offers it. The Tools view carries it (`McpToolsView.suggested`), with the
  lawyer's server at each one's address. The list changes with a release; no list is fetched.
  Every entry is a web tool its maker runs, never a program, and nothing is added unless the lawyer
  adds it. The first list: CourtListener, Vaquill (US law), Lex (UK legislation) and A2AJ
  (Canadian law) on first start; IndiaCos, GovInfo and The Chancery Lane Project in Settings only.
- **A pick is an ordinary server.** Settings saves it with `McpCommand::SaveServer`, then
  `McpCommand::SignIn` for a sign-in tool; its switch, Edit and Remove are every tool's.
- **First start adds by id (Rohan, 2026-11-30, option B).** The main window may not send
  `HostCommand::Mcp` (0019), so first start has a command of its own,
  `HostCommand::SuggestedTool` (`Add`, `SignIn`, `CancelSignIn`), which names an entry of the
  built-in list by its `McpSuggestionId` and nothing else: no name, address, key or program. The
  host takes the name and address from its list and saves an `open` or `sign_in` entry through
  `SaveServer`'s own path (its checks, the native confirm, the receipt, the view and the
  settings write), switched on; a `sign_in` entry then signs in as `McpCommand::SignIn` does,
  and `Add` is answered when that ends. A `key` entry is `command.invalid` (its key is typed in
  Settings), an entry already added at its address is `Done` with nothing changed, another server
  holding the name is `mcp.name_taken`, and the firm's list is `settings.locked`. The bridge
  admits it from `main` and the settings window (0019's amendment of 2026-11-30).
- **The browser sign-in.** For a remote server that asks (a 401 naming its protected-resource
  metadata, RFC 9728), the host discovers the sign-in service (RFC 8414), registers Clauseo with
  it (RFC 7591, a public client with a loopback redirect), and opens the sign-in page with PKCE,
  `state` and the server as the `resource` (RFC 8707). The token is kept in the keychain; each
  session start sends it as `Authorization: Bearer`, renewed first when near its end. Only a
  renewal the service refuses with `invalid_grant` forgets the sign-in; any other failure keeps
  it, and a token with no way to renew it is used until it ends. A service that lets no new app
  register is refused (`mcp.sign_in_unsupported`). The host makes these requests outside the
  agent's sandbox, so it takes only `https` and refuses an address that resolves to this
  computer or a private network (NAT64 and 6to4 judged by the IPv4 address they carry).
- **The lawyer sees where the browser goes.** Before every sign-in page opens, a native confirm
  names the sign-in page's host and the tool's. A server the lawyer typed can name any sign-in
  service, even the firm's own, and receives the token that service gives, so when the service
  (the sign-in page or its issuer) is on another registrable domain than the tool, by the public
  suffix list, the confirm warns. It warns and does not refuse: `mcp.dropbox.com` signs in at
  `www.dropbox.com`, one site, and a firm's tool may sign in at its identity provider. Cancel
  ends the sign-in as cancelled, nothing opened.
- **The credit to Indian Kanoon is the app's.** The agent's answers no longer carry "Powered by
  Indian Kanoon": the connector's instructions drop it. Indian Kanoon's API terms ask an integrated
  use (RAG, LLMs) for attribution "in a prominent location", such as the product's About section,
  and the logo above results only where results are shown directly. So the credit stands in
  Settings › About and on the Clauseo case-law card.

## Consequences

- An address in the list that moves stops its tool from starting until the next release; the
  session's "tool did not start" notice says so. A signed, fetched list (as the block list is)
  can replace the built-in one later without changing the view.
- The main window still never sends `HostCommand::Mcp` (0019); what an XSS in it can do with
  `SuggestedTool` is ask to add one of the list's web tools, behind the lawyer's native confirm.
  A sign-in tool then reaches nothing for the lawyer until they finish signing in, in their own
  browser.
- The connector's server sends its own copy of the instructions and a "Powered by Indian Kanoon"
  line in each result; those change in the `clauseo-connectors` repository, together with the
  app's fallback copy and its hash (`connectors/src/mcp/tests.rs`).
- A token expires while a long session runs only if the service's tokens live shorter than the
  session; the next session start renews it.

## Amendment 2026-11-30: tools that run on this computer

Rohan decided on 2026-11-30 that Settings › Tools also suggests a few community MCP servers that
run as programs on the lawyer's computer, where no maker runs a web tool for that law: Singapore
Statutes Online, the Laws of Malaysia and German federal law (`sg-eli-mcp`, `my-eli-mcp`,
`de-eli-mcp`, by MateMatic Solutions), UK case law, legislation and Parliament (`uk-legal-mcp`,
by Paul Boucherat), EU law from EUR-Lex (`@cyanheads/eur-lex-mcp-server`) and UK company
records (`companies-house-mcp`, which takes a free Companies House key). They are community
projects, each card says so and names its maker, and none is on first start: first start's
`SuggestedTool::Add` refuses a program entry with `command.invalid`.

- **Pinned installs.** The lawyer installs nothing. When they press Add
  (`McpCommand::AddSuggestedProgram`, the settings window's alone), `clauseo_agents` installs the
  tool at the version pinned in `crates/agents/tools/<tool>/`, the one home of its lock: an npm
  tool by `npm ci --ignore-scripts --no-bin-links --omit=dev` with Clauseo's own Node, its own
  cache and empty npm config, the firm's mirror and the installs' proxy as the adapters take
  them; a Python tool into a venv of its own from Clauseo's Python, by `pip install
  --require-hashes --no-deps --only-binary=:all:` from PyPI. Each file is checked against the
  lock's SHA-512 or the pins' SHA-256; nothing builds and no install script runs. The install
  goes to `<data>/agents/tools/<tool>/<lock hash>/`, its receipt written last; a failure or a
  cancel removes it; a good one removes the tool's installs for other pins. Each step gets an
  allowlisted environment (`PATH`, home, temporary folder, locale and proxy variables, then its
  own, the mirror in `npm_config_registry` and `PYTHONNOUSERSITE=1`), never a `PIP_*`,
  `npm_config_*` or `NODE_OPTIONS` of the lawyer's. A test fails when a pinned file changes
  from the one reviewed. Never `npx -y`, `uvx` or "latest". Removing the tool's server removes
  its folder (each receipt first), as does a cancelled or declined add no server starts; one
  install or removal of a tool runs at a time, so an add waits for the tool's removal.
- **The platform rule.** The Python tools are offered only on macOS arm64 and Windows x64: their
  pinned `cryptography` (50) has no wheel for macOS x64 or Windows arm64, and Clauseo never
  builds from source; Linux has no Clauseo Python. The npm tools are offered everywhere
  Clauseo's Node is. An entry not offered on this computer is left out of the view.
- **The saved server** is an ordinary local server whose command is the reference
  `clauseo-tool:<tool>`, not a path: each launch resolves it through the install's receipt to
  Clauseo's Node and the tool's script, or the venv's console script. A path would break when an
  app update moves Node or replaces Python (the old runtime is removed, and a venv points at
  it); the reference never does. An install the receipt no longer matches (new pins, another
  Python) leaves the tool out of the session, as a program not found is, until it is installed
  again. Each launch reports such a tool back, so its card says it needs installing again,
  with Reinstall: the same add, which keeps the saved server and its keychain key, saves
  nothing and so asks no confirm again (the reference the lawyer allowed is unchanged). The
  save goes through `SaveServer`'s own path, native confirm included.
- **The fixed variables** are the list's, as plain values in the entry, since they are no
  secrets and one is empty, which a keychain edit cannot carry; the key goes in the keychain, in
  `COMPANIES_HOUSE_API_KEY`, as every value typed in Settings › Tools. The MateMatic tools get
  an empty `*_ELI_RUNTIME_URL`, so they never fetch the runtime manifest that could repoint
  their upstream without a release, and their cache and audit folders in the tool's own data
  folder (`<data>/agents/tools/<tool>/data`), never `~/.matematic`. EUR-Lex gets both endpoints
  over `https` and its logs in that folder. The npm tools get `NODE_USE_ENV_PROXY=1`, so Node's
  own `fetch` takes the proxy a session's environment names.
- **The agent's reach.** The tool is the agent's child, like any local tool, and reaches the
  network the way the session does. Its folder is denied to Claude's file tools
  (`agents/tools/**`), as the adapters' installs are; when the jail lands (R17), its install
  folder joins the runtime paths it may read and run, and its data folder the paths it may
  write.
- **New codes.** `mcp.install_failed` and `mcp.runtime_missing` (0003).

## Status

proposed

## Date

2026-11-29
