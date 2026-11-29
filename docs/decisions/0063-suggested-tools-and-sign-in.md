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
  session start sends it as `Authorization: Bearer`, renewed first when near its end. A service
  that lets no new app register is refused (`mcp.sign_in_unsupported`). The host makes these
  requests outside the agent's sandbox, so it takes only `https` and refuses an address that
  resolves to this computer or a private network.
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

## Status

proposed

## Date

2026-11-29
