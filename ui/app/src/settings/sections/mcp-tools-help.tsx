// Settings › Tools' help (UC-1581 to UC-1583, UC-1585 to UC-1598): the form's fold "How do I add a tool?". Adding a
// tool follows Claude's own way (Rohan, 2026-11-29), so a provider's steps for Claude work here: Address takes what
// Claude's custom connector takes, a name then the URL, and a key as a header; Command takes Claude Desktop's
// mcpServers block; and each side reads Claude Code's `claude mcp add` line. One line says a tool that signs in, as
// in Claude, takes no key: after Save its row offers Sign in. Then where keys go and Import; the plain line (UC-170) stands over the form already. Under the switch,
// one line for the side chosen. The examples are code as a provider prints it, never translated; the address is the
// Address line's own example (URL_EXAMPLE), and every example names the same two tools.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { mw, type McpToolsKey } from "@clauseo/components/lib/words-mcp-tools.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { Heading } from "@clauseo/components/clauseo/heading.tsx";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@clauseo/components/ui/collapsible.tsx";
import { fieldNote } from "@clauseo/components/ui/recipes-controls.ts";
import { URL_EXAMPLE } from "./mcp-tools-refusal.ts";

/** A provider's set-up for a program, as instructions for Claude Desktop print it (claude_desktop_config.json). */
const BLOCK = `{
  "mcpServers": {
    "court-diary": {
      "command": "npx",
      "args": ["-y", "court-diary-mcp"],
      "env": { "DIARY_TOKEN": "YOUR_KEY" }
    }
  }
}`;

/** The same program's set-up as one line. */
const LINE = "npx -y court-diary-mcp";

/** A header as a provider prints it. */
const HEADER = "Authorization: Bearer YOUR_KEY";

/** The tool at an address, as instructions for Claude Code print it. */
const CLAUDE_HTTP = `claude mcp add --transport http case-research ${URL_EXAMPLE} --header "${HEADER}"`;

/** The program, as instructions for Claude Code print it. */
const CLAUDE_STDIO = `claude mcp add --transport stdio --env DIARY_TOKEN=YOUR_KEY court-diary -- ${LINE}`;

/** One field of a worked example: its label in the form's words, and what goes in it: one value a line, or a pair (a
 * value's name beside the value, as a row of Headers or Environment values). */
type Filled = { field: McpToolsKey; lines: string[]; pair?: true };

const ADDRESS_FILLED: Filled[] = [
  { field: "Name", lines: ["case-research"] },
  { field: "Address", lines: [URL_EXAMPLE] },
  { field: "Headers", lines: ["Authorization", "Bearer YOUR_KEY"], pair: true },
];

const COMMAND_FILLED: Filled[] = [
  { field: "Name", lines: ["court-diary"] },
  { field: "Command", lines: ["npx"] },
  { field: "Arguments, one per line", lines: ["-y", "court-diary-mcp"] },
  { field: "Environment values", lines: ["DIARY_TOKEN", "YOUR_KEY"], pair: true },
];

/** A worked example: "In the form:", then each field's label and what goes in it. */
function Example({ fields, testid }: { fields: Filled[]; testid: string }) {
  const { lang } = useDisplay();
  return (
    <div className="set-tools-help-example" data-testid={testid}>
      <p className={fieldNote}>{say(mw(lang, "In the form:"))}</p>
      <dl>
        {fields.map(({ field, lines, pair }) => (
          <div key={field}>
            <dt>{say(mw(lang, field))}</dt>
            <dd lang="en" data-pair={pair}>
              {lines.map((line) => (
                <code key={line}>{line}</code>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** A provider's set-up as they print it: code, in English, kept whole (a long line wraps). */
function Code({ text, testid }: { text: string; testid: string }) {
  return (
    <pre className="set-tools-help-code" lang="en" data-testid={testid}>
      {text}
    </pre>
  );
}

/** The form's fold. `remote`: whether the form offers Address (REMOTE_TOOLS); without it the help names only
 * Command. */
export function ToolHelp({ remote }: { remote: boolean }) {
  const { lang } = useDisplay();
  const m = (key: McpToolsKey, slots?: Record<string, string>) => say(mw(lang, key, slots));
  return (
    <Collapsible className="set-tools-help" data-testid="tools-help">
      {/* in the words' own weight, not the fold's quiet tone: the help is there to be found */}
      <CollapsibleTrigger className="justify-self-start text-primary" data-testid="tools-help-open">
        {m("How do I add a tool?")}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="set-tools-help-body" data-testid="tools-help-body">
          <p>
            {m(
              "Add a tool here as you would add it to Claude. Most providers give set-up steps for Claude, Claude Desktop or Claude Code, with either a web address or a command.",
            )}
          </p>
          {remote && (
            <section className="set-tools-help-part" data-testid="tools-help-address">
              <Heading level={4} className="set-tools-help-head">
                {m("If they give a web address")}
              </Heading>
              <p>
                {m(
                  "Choose Address. In Name, type a short name of your own. In Address, copy the whole address, starting https://: the URL Claude asks for when you add a custom connector. If they give two, use the one ending in /mcp, not /sse.",
                )}
              </p>
              <p>
                {m(
                  "If they give a key in a header such as {example}, choose Add under Headers: the part before the colon is its name, and everything after the colon its value.",
                  { example: HEADER },
                )}
              </p>
              <p>
                {m(
                  "Instructions for Claude Code give the same in one line: the name, the address, then each header after --header.",
                )}
              </p>
              <Code text={CLAUDE_HTTP} testid="tools-help-claude-http" />
              <p>
                {m(
                  "If the tool asks you to sign in, as it does in Claude, leave Headers empty. After Save, its row under Your tools offers Sign in, which opens your browser. Add a key only if the provider gives you one.",
                )}
              </p>
              <Example fields={ADDRESS_FILLED} testid="tools-help-address-example" />
            </section>
          )}
          <section className="set-tools-help-part" data-testid="tools-help-command">
            <Heading level={4} className="set-tools-help-head">
              {m("If they give a command")}
            </Heading>
            <p>
              {m(
                'Choose Command. Instructions for Claude Desktop show a block like this one: the name in quotes at its top goes in Name, and "command" in Command.',
              )}
            </p>
            <Code text={BLOCK} testid="tools-help-block" />
            <p>
              {m(
                'Each item of "args" goes on its own line in Arguments, without its quotes and commas. For each item of "env", choose Add under Environment values and copy its name and its value.',
              )}
            </p>
            <p>
              {m(
                "Instructions for Claude Code give one line instead. The name comes just before --, and each --env value goes in Environment values, its name before the = and its value after. After --, the first word goes in Command and each word after it on its own line in Arguments.",
              )}
            </p>
            <Code text={CLAUDE_STDIO} testid="tools-help-claude-stdio" />
            <p>
              {m(
                "If they give only a command, such as {example}, its first word goes in Command and each word after it on its own line in Arguments.",
                { example: LINE },
              )}
            </p>
            <Example fields={COMMAND_FILLED} testid="tools-help-command-example" />
          </section>
          <p>
            {m(
              "Put keys and passwords only in Environment values or Headers. Clauseo saves them on this computer and never shows them again. Never paste a key into a question: it would go to the agent with your words.",
            )}
          </p>
          <p>
            {m(
              "If you already use the tool in Claude Desktop, Claude Code or Codex, choose Cancel and look for its Import button instead.",
            )}
          </p>
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** Under the switch, one plain line for the side chosen. */
export function KindHint({ kind, id }: { kind: "local" | "remote"; id: string }) {
  const { lang } = useDisplay();
  return (
    <p id={id} className={fieldNote} data-testid="tools-kind-hint">
      {say(
        mw(
          lang,
          kind === "remote"
            ? "Use Address when the tool's provider gives you a web address (URL)."
            : "Use Command when the provider gives you a program to run on this computer.",
        ),
      )}
    </p>
  );
}
