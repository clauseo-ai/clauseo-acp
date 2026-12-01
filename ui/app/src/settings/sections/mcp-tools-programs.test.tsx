// @vitest-environment happy-dom
// Settings › Tools' Suggested, its tools that run on this computer (UC-1639 on), over the fake host (tools-fake.ts): the
// cards in their countries' groups, saying they run here and who made them; Add installing with Cancel, then Added (the
// card stays), or the failure's line; a cancel saying nothing; Companies House's key field; a failure the host
// remembers shown on a card the window opened after.
import { afterEach, expect, test, vi } from "vitest";
import { act } from "react";
import { settled } from "@clauseo/components/lib/late.ts";
import { stubFonts } from "../../room/thread/testing.ts";
import { mount, type Rig } from "./mcp-tools-rig.tsx";
import { FakeTools, local, PROGRAMS, SUGGESTED } from "./tools-fake.ts";
import type { McpSuggestion } from "./tools-model.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
stubFonts();
vi.mock("../../transport/window-title.ts", () => ({ setWindowTitle: () => {} }));

let rig: Rig | null = null;

afterEach(async () => {
  await rig?.unmount();
  rig = null;
  vi.restoreAllMocks();
});

function zone(timeZone: string) {
  const real = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...real, timeZone });
}

const fakeWith = (
  suggested: McpSuggestion[] = [...SUGGESTED, ...PROGRAMS],
  servers = [] as FakeTools["view"]["servers"],
) => new FakeTools({ control: "lawyer", servers, suggested });

const card = (r: Rig, id: string) =>
  r.pane().querySelector<HTMLElement>(`[data-testid="suggested-card"][data-suggested="${id}"]`);
const inCard = (r: Rig, id: string, testid: string) =>
  card(r, id)?.querySelector<HTMLElement>(`[data-testid="${testid}"]`) ?? null;
const regions = (r: Rig) =>
  [...r.pane().querySelectorAll<HTMLElement>(".sg-region")].map((g) => g.dataset["region"]);
const inRegion = (r: Rig, region: string) =>
  [
    ...(r
      .pane()
      .querySelector(`.sg-region[data-region="${region}"]`)
      ?.querySelectorAll<HTMLElement>('[data-testid="suggested-card"]') ?? []),
  ].map((c) => c.dataset["suggested"]);

test("the programs sit in their countries' groups and say they run here, made by a community project", async () => {
  zone("Europe/London");
  rig = await mount(fakeWith());
  expect(regions(rig)).toEqual([
    "united_kingdom",
    "united_states",
    "canada",
    "india",
    "singapore",
    "malaysia",
    "germany",
    "european_union",
    "any",
  ]);
  expect(inRegion(rig, "united_kingdom")).toEqual(["lex_uk", "uk_legal", "companies_house"]);
  expect(inRegion(rig, "european_union")).toEqual(["eur_lex"]);
  const head = (region: string) =>
    rig!.pane().querySelector(`.sg-region[data-region="${region}"] .sg-region-title`)?.textContent;
  expect(head("singapore")).toBe("Singapore");
  expect(head("european_union")).toBe("European Union");
  expect(card(rig, "sg_eli")?.textContent).toContain(
    "Runs on this computer. Made by MateMatic Solutions, a community project.",
  );
  expect(card(rig, "sg_eli")?.textContent).not.toContain("goes to");
  // a web tool still says where its questions go
  expect(card(rig, "lex_uk")?.textContent).toContain("goes to i.AI");
  expect(rig.q('[data-testid="tools-suggested"]')?.textContent).toContain(
    "Tools for legal work. Most run online by their makers; some run on this computer.",
  );
});

test("Add installs: Installing… with Cancel, then Added, and the card stays", async () => {
  zone("Europe/London");
  const fake = fakeWith();
  fake.holdInstall = true;
  rig = await mount(fake);
  await rig.click(inCard(rig, "eur_lex", "suggested-add"));
  expect(fake.programsSent).toEqual([
    { command: "add_suggested_program", id: "eur_lex", key: false },
  ]);
  expect(inCard(rig, "eur_lex", "suggested-status")?.textContent).toBe("Installing…");
  expect(inCard(rig, "eur_lex", "suggested-add")).toBeNull();
  expect(inCard(rig, "eur_lex", "suggested-cancel-install")?.textContent).toBe("Cancel");
  await act(async () => fake.releaseInstall());
  await act(async () => settled());
  expect(inCard(rig, "eur_lex", "suggested-status")).toBeNull();
  expect(inCard(rig, "eur_lex", "suggested-added")?.textContent).toBe("Added");
  expect(inCard(rig, "eur_lex", "suggested-refused")).toBeNull();
  // the host saved it by the tool's reference, never by a path
  expect(fake.view.servers.map((v) => [v.name, v.command])).toEqual([
    ["eur-lex", "clauseo-tool:eur-lex-mcp-server"],
  ]);
  expect(rig.rows()[0]).toMatch(/^eur-lex/);
});

test("Cancel stops the install: it sends the cancel, says no failure, and the card offers Add again", async () => {
  zone("Europe/London");
  const fake = fakeWith();
  fake.holdInstall = true;
  rig = await mount(fake);
  await rig.click(inCard(rig, "uk_legal", "suggested-add"));
  await rig.click(inCard(rig, "uk_legal", "suggested-cancel-install"));
  await act(async () => settled());
  expect(fake.programsSent.map((s) => s.command)).toEqual([
    "add_suggested_program",
    "cancel_suggested_program",
  ]);
  expect(inCard(rig, "uk_legal", "suggested-refused")).toBeNull();
  expect(inCard(rig, "uk_legal", "suggested-status")).toBeNull();
  expect(inCard(rig, "uk_legal", "suggested-add")).not.toBeNull();
  expect(fake.view.servers).toEqual([]);
});

test("a failed install says its line and offers Add again; a missing runtime says its own", async () => {
  zone("Europe/London");
  const fake = fakeWith();
  fake.holdInstall = true;
  rig = await mount(fake);
  await rig.click(inCard(rig, "eur_lex", "suggested-add"));
  await act(async () => fake.releaseInstall("mcp.install_failed"));
  await act(async () => settled());
  expect(inCard(rig, "eur_lex", "suggested-refused")?.textContent).toBe(
    "This tool didn't install. Try again.",
  );
  expect(inCard(rig, "eur_lex", "suggested-add")).not.toBeNull();
  expect(fake.view.servers).toEqual([]);
  fake.refuseNext = "mcp.runtime_missing";
  await rig.click(inCard(rig, "eur_lex", "suggested-add"));
  expect(inCard(rig, "eur_lex", "suggested-refused")?.textContent).toBe(
    "This tool needs a part of Clauseo that isn't set up on this computer yet. Try again once Clauseo finishes setting up.",
  );
});

test("a failure the host remembers shows on a card this window never pressed; one added shows Added", async () => {
  zone("Europe/London");
  const suggested = [
    ...SUGGESTED,
    ...PROGRAMS.map((p) =>
      p.id === "de_eli"
        ? { ...p, install: { failed: { code: "mcp.install_failed" as const } } }
        : p,
    ),
  ];
  rig = await mount(fakeWith(suggested, [local("eur-lex", "clauseo-tool:eur-lex-mcp-server")]));
  expect(inCard(rig, "de_eli", "suggested-refused")?.textContent).toBe(
    "This tool didn't install. Try again.",
  );
  expect(inCard(rig, "eur_lex", "suggested-added")?.textContent).toBe("Added");
  expect(inCard(rig, "eur_lex", "suggested-add")).toBeNull();
  // the host says installing (another window's add): this card shows it too
  await rig.unmount();
  rig = await mount(
    fakeWith([...SUGGESTED, ...PROGRAMS.map((p) => ({ ...p, install: "installing" as const }))]),
  );
  expect(inCard(rig, "sg_eli", "suggested-status")?.textContent).toBe("Installing…");
});

test("Companies House opens its key field naming Companies House; an empty key sends nothing; the key goes in its add", async () => {
  zone("Europe/London");
  const fake = fakeWith();
  rig = await mount(fake);
  await rig.click(inCard(rig, "companies_house", "suggested-add"));
  const form = inCard(rig, "companies_house", "suggested-key-form") as HTMLFormElement | null;
  expect(form).not.toBeNull();
  expect(form!.textContent).toContain("Get a key from Companies House");
  // the field names who gives the key, in plain words, never "API key"
  expect(form!.textContent).toContain("Key from Companies House");
  expect(form!.textContent).not.toContain("API key");
  expect(form!.textContent).toContain("Kept on this computer and sent only to Companies House.");
  await rig.click(inCard(rig, "companies_house", "suggested-key-page"));
  expect(rig.transport.knownPages()).toEqual([{ tool_key_page: { tool: "companies_house" } }]);
  expect(rig.transport.only("open_external")).toEqual([]);
  const field = form!.querySelector<HTMLInputElement>('input[name="key"]')!;
  await rig.type(field, "  ");
  await act(async () => form!.requestSubmit());
  expect(fake.programsSent).toEqual([]);
  expect(card(rig, "companies_house")?.textContent).toContain(
    "Paste the key from Companies House first.",
  );
  await rig.type(field, " ch-key ");
  await act(async () => form!.requestSubmit());
  await act(async () => settled());
  expect(fake.programsSent).toEqual([
    { command: "add_suggested_program", id: "companies_house", key: true },
  ]);
  expect(fake.view.servers.map((v) => v.env)).toEqual([
    [{ name: "COMPANIES_HOUSE_API_KEY", saved: true }],
  ]);
  expect(fake.holds("companies-house", "env", "COMPANIES_HOUSE_API_KEY")).toBe(true);
  expect(inCard(rig, "companies_house", "suggested-key-form")).toBeNull();
  expect(inCard(rig, "companies_house", "suggested-added")?.textContent).toBe("Added");
});

test("an added program a launch found no install of says so with Reinstall, which installs it again keeping its key", async () => {
  zone("Europe/London");
  const suggested = [
    ...SUGGESTED,
    ...PROGRAMS.map((p) =>
      p.id === "companies_house" ? { ...p, install: "missing" as const } : p,
    ),
  ];
  const fake = fakeWith(suggested, [local("companies-house", "clauseo-tool:companies-house-mcp")]);
  fake.holdInstall = true;
  rig = await mount(fake);
  expect(inCard(rig, "companies_house", "suggested-status")?.textContent).toBe(
    "Needs installing again before your agent can use it.",
  );
  expect(inCard(rig, "companies_house", "suggested-added")).toBeNull();
  expect(inCard(rig, "companies_house", "suggested-add")).toBeNull();
  const reinstall = inCard(rig, "companies_house", "suggested-reinstall");
  expect(reinstall?.textContent).toBe("Reinstall");
  expect(reinstall?.getAttribute("aria-label")).toBe("Reinstall Companies House");
  await rig.click(reinstall);
  // no key field: the saved key stays
  expect(inCard(rig, "companies_house", "suggested-key-form")).toBeNull();
  expect(fake.programsSent).toEqual([
    { command: "add_suggested_program", id: "companies_house", key: false },
  ]);
  expect(inCard(rig, "companies_house", "suggested-status")?.textContent).toBe("Installing…");
  await act(async () => fake.releaseInstall("mcp.install_failed"));
  await act(async () => settled());
  // a failed reinstall offers Reinstall again, never a second Add
  expect(inCard(rig, "companies_house", "suggested-refused")).not.toBeNull();
  expect(inCard(rig, "companies_house", "suggested-add")).toBeNull();
  fake.holdInstall = false;
  await rig.click(inCard(rig, "companies_house", "suggested-reinstall"));
  await act(async () => settled());
  expect(inCard(rig, "companies_house", "suggested-added")?.textContent).toBe("Added");
  expect(inCard(rig, "companies_house", "suggested-status")).toBeNull();
  expect(fake.view.servers.map((v) => [v.name, v.command])).toEqual([
    ["companies-house", "clauseo-tool:companies-house-mcp"],
  ]);
});
