// @vitest-environment happy-dom
// Settings › Tools' help (UC-1585 to UC-1598) in the real settings window over the fake host: the fold under Add a
// tool, which opens on Address, closed until pressed, the plain line (UC-170) over it once, not again inside it; the line under the switch for the side chosen; nothing of either while editing; and each
// worked example, typed into the form as the help says, saves as the provider's set-up says.
import { afterEach, expect, test, vi } from "vitest";
import { stubFonts } from "../../room/thread/testing.ts";
import { mount, PLAIN, THREE, type Rig } from "./mcp-tools-rig.tsx";
import { FakeTools, SUGGESTED, type FakeView } from "./tools-fake.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();
vi.mock("../../transport/window-title.ts", () => ({ setWindowTitle: () => {} }));

let rig: Rig | null = null;

afterEach(async () => {
  await rig?.unmount();
  rig = null;
});

/** A fresh empty list for each test: the fake changes the view it is given. */
const empty = (): FakeView => ({ control: "lawyer", servers: [] });
const COMMAND_LINE = "Use Command when the provider gives you a program to run on this computer.";
const ADDRESS_LINE = "Use Address when the tool's provider gives you a web address (URL).";

/** A worked example's fields: each label and the values under it. */
const filled = (r: Rig, testid: string) =>
  Object.fromEntries(
    [...r.pane().querySelectorAll(`[data-testid="${testid}"] dl > div`)].map((row) => [
      row.querySelector("dt")?.textContent ?? "",
      [...row.querySelectorAll("dd code")].map((c) => c.textContent ?? ""),
    ]),
  );

async function openHelp(fake: FakeTools) {
  rig = await mount(fake);
  await rig.press("Add a tool");
  expect(rig.q('[data-testid="tools-help-body"]')).toBeNull();
  await rig.press("How do I add a tool?");
  return rig;
}

test("adding: the fold is closed until pressed, then says which side to choose and where keys go; the plain line stays over it", async () => {
  const r = await openHelp(new FakeTools(empty()));
  const body = r.q('[data-testid="tools-help-body"]');
  expect(body).not.toBeNull();
  expect(r.q('[data-testid="tools-help-open"]')?.getAttribute("aria-expanded")).toBe("true");
  expect([...body!.querySelectorAll("h4")].map((h) => h.textContent)).toEqual([
    "If they give a web address",
    "If they give a command",
  ]);
  const text = body!.textContent ?? "";
  expect(text).toContain("Authorization: Bearer YOUR_KEY");
  expect(text).toContain("npx -y court-diary-mcp");
  expect(text).toContain("Put keys and passwords only in Environment values or Headers.");
  // the plain line stands over the form, once: the help doesn't repeat it
  expect(text).not.toContain(PLAIN);
  expect(r.text().split(PLAIN).length).toBe(2);
  // pressed again, it folds away
  await r.press("How do I add a tool?");
  expect(r.q('[data-testid="tools-help-body"]')).toBeNull();
});

test("the Command example is the provider's block read as the help says, field for field", async () => {
  const r = await openHelp(new FakeTools(empty()));
  const block = JSON.parse(r.q('[data-testid="tools-help-block"]')?.textContent ?? "") as {
    mcpServers: Record<string, { command: string; args: string[]; env: Record<string, string> }>;
  };
  const [[name, server]] = Object.entries(block.mcpServers) as [
    [string, (typeof block.mcpServers)[string]],
  ];
  expect(filled(r, "tools-help-command-example")).toEqual({
    Name: [name],
    Command: [server.command],
    "Arguments, one per line": server.args,
    "Environment values": Object.entries(server.env).flat(),
  });
  // the one-line form of the same set-up: its first word the command, the rest the arguments
  expect(r.text()).toContain([server.command, ...server.args].join(" "));
});

test("the Address example uses the Address line's own example and the header the help shows", async () => {
  const r = await openHelp(new FakeTools(empty()));
  const example = filled(r, "tools-help-address-example");
  expect(r.text()).toContain(`Use a full address, such as ${example["Address"]![0]}.`);
  expect(r.text()).toContain(
    `If they give a key in a header such as ${example["Headers"]!.join(": ")},`,
  );
});

test("adding opens on Address: its line under the switch, and the help right under that, before any field", async () => {
  rig = await mount(new FakeTools(empty()));
  await rig.press("Add a tool");
  const hint = () => rig!.q('[data-testid="tools-kind-hint"]');
  expect(hint()?.textContent).toBe(ADDRESS_LINE);
  const described = rig.q(`[aria-describedby="${hint()?.id}"]`);
  expect(described?.textContent).toBe("AddressCommand");
  // in the order a lawyer meets them: the switch, its line, the help, then Name
  const order = ["tools-kind-hint", "tools-help-open", "tools-name"].map((id) =>
    rig!.q(`[data-testid="${id}"]`),
  );
  expect(described?.compareDocumentPosition(order[0]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  for (let i = 1; i < order.length; i += 1)
    expect(order[i - 1]!.compareDocumentPosition(order[i]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  await rig.press("Command");
  expect(hint()?.textContent).toBe(COMMAND_LINE);
  expect(rig.q('[data-testid="tools-form"]')?.getAttribute("data-kind")).toBe("local");
  await rig.press("Address");
  expect(hint()?.textContent).toBe(ADDRESS_LINE);
});

test("editing a tool shows neither the fold nor the switch's line", async () => {
  rig = await mount(new FakeTools(THREE));
  await rig.click(rig.q('[data-tool-edit="court-diary"]'));
  expect(rig.q('[data-testid="tools-form"]')).not.toBeNull();
  expect(rig.q('[data-testid="tools-help"]')).toBeNull();
  expect(rig.q('[data-testid="tools-kind-hint"]')).toBeNull();
});

test("typed as the help says, the Command example saves as the provider's block; the whole line in Command is refused", async () => {
  const fake = new FakeTools(empty());
  rig = await mount(fake);
  await rig.press("Add a tool");
  await rig.press("Command");
  await rig.type(rig.field("tools-name"), "court-diary");
  // the mistake the help warns against: the one line, whole, in Command
  await rig.type(rig.field("tools-command"), "npx -y court-diary-mcp");
  await rig.save();
  expect(fake.view.servers).toEqual([]);
  expect(rig.errors()).toEqual(["Clauseo couldn't find npx -y court-diary-mcp on this computer."]);
  await rig.type(rig.field("tools-command"), "npx");
  await rig.type(rig.field("tools-args"), "-y\ncourt-diary-mcp");
  await rig.click(rig.q('[data-testid="tools-add-env"]'));
  await rig.type(rig.field("tools-secret-name"), "DIARY_TOKEN");
  await rig.type(rig.field("tools-secret-value"), "fake-key");
  await rig.save();
  expect(fake.saves.at(-1)?.server).toMatchObject({
    name: "court-diary",
    kind: "local",
    command: "npx",
    args: ["-y", "court-diary-mcp"],
    env: [{ name: "DIARY_TOKEN", value: { set: "(set)" } }],
  });
});

test("typed as the help says, the Address example saves with its header", async () => {
  const fake = new FakeTools(empty());
  rig = await mount(fake);
  // the side the form opens on
  await rig.press("Add a tool");
  await rig.type(rig.field("tools-name"), "case-research");
  await rig.type(rig.field("tools-url"), "https://tools.example.com/mcp");
  await rig.click(rig.q('[data-testid="tools-add-header"]'));
  await rig.type(rig.field("tools-secret-name"), "Authorization");
  await rig.type(rig.field("tools-secret-value"), "Bearer fake-key");
  await rig.save();
  expect(fake.saves.at(-1)?.server).toMatchObject({
    name: "case-research",
    kind: "remote",
    url: "https://tools.example.com/mcp",
    headers: [{ name: "Authorization", value: { set: "(set)" } }],
  });
});

/** A `claude mcp add` line's words, a quoted part kept whole, as a shell reads them. */
const words = (line: string) =>
  [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((w) => w[1] ?? w[2] ?? "");

test("Claude Code's line for a tool at an address, read as the help says, is the Address example", async () => {
  const r = await openHelp(new FakeTools(empty()));
  const line = words(r.q('[data-testid="tools-help-claude-http"]')?.textContent ?? "");
  expect(line.slice(0, 5)).toEqual(["claude", "mcp", "add", "--transport", "http"]);
  // the name, the address, then each header after --header
  const [name, url, ...rest] = line.slice(5);
  const headers = rest.flatMap((w, i) => (rest[i - 1] === "--header" ? [w] : []));
  const example = filled(r, "tools-help-address-example");
  expect({ Name: [name], Address: [url], Headers: headers[0]!.split(": ") }).toEqual(example);
});

const SIGN_IN_LINE =
  "If the tool asks you to sign in, as it does in Claude, leave Headers empty. After Save, its row under Your tools offers Sign in, which opens your browser. Add a key only if the provider gives you one.";

test("the help says a tool that signs in takes no key, and a tool saved so offers Sign in on its row", async () => {
  const fake = new FakeTools({ control: "lawyer", servers: [], suggested: SUGGESTED });
  const r = await openHelp(fake);
  const help = r.q('[data-testid="tools-help-address"]')?.textContent ?? "";
  expect(help).toContain(SIGN_IN_LINE);
  // the line it replaced told the lawyer Clauseo can't sign in
  expect(help).not.toContain("no sign-in step");
  // done as it says: a name, the address, no header, Save
  await r.type(r.field("tools-name"), "courts");
  await r.type(r.field("tools-url"), "https://mcp.courtlistener.com/");
  await r.save();
  const saved = fake.saves.at(-1)?.server;
  expect(saved).toMatchObject({ kind: "remote", url: "https://mcp.courtlistener.com/" });
  expect(saved && "headers" in saved ? saved.headers : []).toEqual([]);
  const row = r.pane().querySelector('[data-testid="tools-sign-in"]');
  expect(row?.textContent).toBe("Sign in");
  expect(row?.getAttribute("aria-label")).toBe("Sign in courts");
});

test("Claude Code's line for a program, read as the help says, is the Command example", async () => {
  const r = await openHelp(new FakeTools(empty()));
  const line = words(r.q('[data-testid="tools-help-claude-stdio"]')?.textContent ?? "");
  const dashes = line.indexOf("--");
  const before = line.slice(3, dashes);
  // the name just before --, each --env value split at its =; after --, the command and its arguments
  const env = before.flatMap((w, i) => (before[i - 1] === "--env" ? w.split("=") : []));
  const [command, ...args] = line.slice(dashes + 1);
  expect({
    Name: [before.at(-1)],
    Command: [command],
    "Arguments, one per line": args,
    "Environment values": env,
  }).toEqual(filled(r, "tools-help-command-example"));
});
