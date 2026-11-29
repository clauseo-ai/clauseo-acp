// Settings › Tools' help (UC-1585 to UC-1598): the form's fold "How do I add a tool?", which tells a lawyer how to read
// a provider's set-up, written for developers, into the form's fields: Address for a web address, Command for a
// program on this computer, a worked example for each, where keys go and Import; the plain line (UC-170) stands over
// the form already. Under the
// switch, one line for the side chosen. The examples are code as a provider prints it, never translated; the address is
// the Address line's own example (URL_EXAMPLE).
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

/** A provider's set-up for a program, as Claude Desktop's and Cursor's instructions print it. */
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
              "Look in the provider's set-up instructions. They are often written for another app, such as Claude Desktop or Cursor, and give either a web address or a command.",
            )}
          </p>
          {remote && (
            <section className="set-tools-help-part" data-testid="tools-help-address">
              <Heading level={4} className="set-tools-help-head">
                {m("If they give a web address")}
              </Heading>
              <p>
                {m(
                  'Choose Address and copy the whole address, starting https://, often shown after "url". If they give two, use the one ending in /mcp. In Name, type a short name of your own, such as the provider\'s.',
                )}
              </p>
              <p>
                {m(
                  "If they show a header such as {example}, choose Add under Headers: the part before the colon is its name, and everything after the colon its value.",
                  { example: HEADER },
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
                'Choose Command. If they show a block like this one, the name in quotes at its top goes in Name, and "command" in Command.',
              )}
            </p>
            <pre className="set-tools-help-code" lang="en" data-testid="tools-help-block">
              {BLOCK}
            </pre>
            <p>
              {m(
                'Each item of "args" goes on its own line in Arguments, without its quotes and commas. For each item of "env", choose Add under Environment values and copy its name and its value.',
              )}
            </p>
            <p>
              {m(
                "If they give one line instead, such as {example}, its first word goes in Command and each word after it on its own line in Arguments.",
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
            ? "Use Address when the tool's provider gives you a web address."
            : "Use Command when the provider gives you a program to run on this computer.",
        ),
      )}
    </p>
  );
}
