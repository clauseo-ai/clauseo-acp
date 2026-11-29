// @vitest-environment happy-dom
// Settings › Tools' Suggested (UC-1600 on) over the fake host (tools-fake.ts): what each access kind's Add sends, an
// empty key refused in the card, a host's refusal said in the card, which stays, an added tool leaving Suggested for
// the lawyer's list, the order by country, each sign-in state on a row, and Clauseo's own card and its panel.
import { afterEach, expect, test, vi } from "vitest";
import { act } from "react";
import { settled } from "@clauseo/components/lib/late.ts";
import { stubFonts } from "../../room/thread/testing.ts";
import type { ConnectorsState } from "../../transport/protocol.ts";
import { mount, type Rig } from "./mcp-tools-rig.tsx";
import { FakeTools, remote, SUGGESTED } from "./tools-fake.ts";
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

/** This computer's time zone, as Intl reads it. */
function zone(timeZone: string) {
  const real = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...real, timeZone });
}

const CASE_LAW: ConnectorsState = {
  available: true,
  locked: false,
  connectors: [
    {
      id: "case-law",
      name: "Indian Kanoon",
      packs: [],
      status: { signed_in: { balance: { credits: 10_000 }, low: false } },
    },
  ],
};

const fakeWith = (
  suggested: McpSuggestion[] = SUGGESTED,
  servers = [] as FakeTools["view"]["servers"],
) => new FakeTools({ control: "lawyer", servers, suggested });

const card = (r: Rig, id: string) =>
  r.pane().querySelector<HTMLElement>(`[data-testid="suggested-card"][data-suggested="${id}"]`);
const cards = (r: Rig) =>
  [...r.pane().querySelectorAll<HTMLElement>('[data-testid="suggested-card"]')].map(
    (c) => c.dataset["suggested"],
  );
const regions = (r: Rig) =>
  [...r.pane().querySelectorAll<HTMLElement>(".sg-region")].map((g) => g.dataset["region"]);
const inCard = (r: Rig, id: string, testid: string) =>
  card(r, id)?.querySelector<HTMLElement>(`[data-testid="${testid}"]`) ?? null;
const row = (r: Rig, name: string) =>
  [...r.pane().querySelectorAll<HTMLElement>(".set-tools-row")].find((el) =>
    el.querySelector('[data-testid="tools-row"]')?.textContent?.startsWith(name),
  ) ?? null;
const inRow = (r: Rig, name: string, testid: string) =>
  row(r, name)?.querySelector<HTMLElement>(`[data-testid="${testid}"]`) ?? null;

test("an open tool's Add saves it at its address, on, with no header, and sends no sign-in", async () => {
  zone("Europe/London");
  const fake = fakeWith();
  rig = await mount(fake);
  await rig.click(inCard(rig, "lex_uk", "suggested-add"));
  expect(fake.saves).toEqual([
    {
      previousName: null,
      server: {
        name: "lex-uk",
        kind: "remote",
        url: "https://lex.lab.i.ai.gov.uk/mcp",
        headers: [],
        enabled: true,
      },
    },
  ]);
  expect(fake.signs).toEqual([]);
  // it leaves Suggested and shows in the lawyer's list, focus on its Edit
  expect(card(rig, "lex_uk")).toBeNull();
  expect(rig.rows()).toEqual(["lex-uklex.lab.i.ai.gov.uk"]);
  expect(document.activeElement?.getAttribute("data-tool-edit")).toBe("lex-uk");
});

test("a sign-in tool's Add saves it, then signs in; its row waits with Cancel, then says Signed in", async () => {
  zone("America/New_York");
  const fake = fakeWith();
  fake.holdSignIn = true;
  rig = await mount(fake);
  await rig.click(inCard(rig, "courtlistener_us", "suggested-add"));
  expect(fake.saves.map((s) => s.server)).toEqual([
    {
      name: "courtlistener",
      kind: "remote",
      url: "https://mcp.courtlistener.com/",
      headers: [],
      enabled: true,
    },
  ]);
  expect(fake.signs).toEqual([{ command: "sign_in", name: "courtlistener" }]);
  expect(card(rig, "courtlistener_us")).toBeNull();
  expect(inRow(rig, "courtlistener", "tools-signing-in")?.textContent).toBe(
    "Finish signing in in your browser.",
  );
  expect(inRow(rig, "courtlistener", "tools-cancel-sign-in")?.textContent).toBe("Cancel");
  await act(async () => fake.releaseSignIn());
  await act(async () => settled());
  expect(inRow(rig, "courtlistener", "tools-signing-in")).toBeNull();
  expect(inRow(rig, "courtlistener", "tools-signed-in")?.textContent).toBe("Signed in");
  expect(inRow(rig, "courtlistener", "tools-sign-out")?.textContent).toBe("Sign out");
});

test("a key tool's Add opens the key field; an empty key is refused in the card and sends nothing", async () => {
  zone("America/Chicago");
  const fake = fakeWith();
  rig = await mount(fake);
  await rig.click(inCard(rig, "govinfo_us", "suggested-add"));
  const form = inCard(rig, "govinfo_us", "suggested-key-form") as HTMLFormElement | null;
  expect(form).not.toBeNull();
  const field = form!.querySelector<HTMLInputElement>('input[name="key"]')!;
  expect(field.type).toBe("password");
  expect(document.activeElement).toBe(field);
  await rig.type(field, "   ");
  await act(async () => form!.requestSubmit());
  expect(fake.saves).toEqual([]);
  expect(card(rig, "govinfo_us")?.textContent).toContain(
    "Paste the key from US Government Publishing Office first.",
  );
  expect(field.getAttribute("aria-invalid")).toBe("true");
});

test("a key tool's Save sends the key in its header, as the key alone, and Get a key opens the maker's page", async () => {
  zone("America/Chicago");
  const fake = fakeWith();
  rig = await mount(fake);
  await rig.click(inCard(rig, "govinfo_us", "suggested-add"));
  await rig.click(inCard(rig, "govinfo_us", "suggested-key-page"));
  expect(rig.transport.only("open_external").map((c) => c.url)).toEqual([
    "https://api.data.gov/signup/",
  ]);
  const form = inCard(rig, "govinfo_us", "suggested-key-form") as HTMLFormElement;
  await rig.type(form.querySelector<HTMLInputElement>('input[name="key"]')!, " fake-key ");
  await act(async () => form.requestSubmit());
  await act(async () => settled());
  // the fake hides the value it was sent; the header's name and the save's shape are what reach the test
  expect(fake.saves.map((s) => s.server)).toEqual([
    {
      name: "govinfo",
      kind: "remote",
      url: "https://api.govinfo.gov/mcp",
      headers: [{ name: "x-api-key", value: { set: "(set)" } }],
      enabled: true,
    },
  ]);
  expect(fake.holds("govinfo", "header", "x-api-key")).toBe(true);
  expect(card(rig, "govinfo_us")).toBeNull();
});

test("a bearer key goes as Bearer <key>, a Bearer the lawyer pasted taken off first", async () => {
  zone("America/Chicago");
  const bearer: McpSuggestion = {
    ...SUGGESTED.find((s) => s.id === "govinfo_us")!,
    access: { key: { header: "Authorization", bearer: true } },
  };
  // the values the host is sent, which the fake keeps out of `saves`
  const sent: string[] = [];
  const fake = fakeWith([bearer]);
  const save = fake.save.bind(fake);
  fake.save = (previous, server) => {
    for (const h of server.headers ?? []) if ("set" in h.value) sent.push(h.value.set);
    return save(previous, server);
  };
  rig = await mount(fake);
  await rig.click(inCard(rig, "govinfo_us", "suggested-add"));
  const form = inCard(rig, "govinfo_us", "suggested-key-form") as HTMLFormElement;
  await rig.type(form.querySelector<HTMLInputElement>('input[name="key"]')!, "bearer fake-key");
  await act(async () => form.requestSubmit());
  await act(async () => settled());
  expect(sent).toEqual(["Bearer fake-key"]);
  expect(fake.saves[0]?.server.headers?.[0]?.name).toBe("Authorization");
});

test("a host's refusal says its line in the card, which stays; a taken name says which; Cancel in the confirm says nothing", async () => {
  zone("Europe/London");
  const fake = fakeWith();
  rig = await mount(fake);
  fake.refuseNext = "mcp.secret_store_failed";
  await rig.click(inCard(rig, "lex_uk", "suggested-add"));
  expect(inCard(rig, "lex_uk", "suggested-refused")?.textContent).toBe(
    "Clauseo couldn't save that setting. Your settings are as they were.",
  );
  expect(rig.rows()).toEqual([]);
  fake.refuseNext = "mcp.name_taken";
  await rig.click(inCard(rig, "lex_uk", "suggested-add"));
  expect(inCard(rig, "lex_uk", "suggested-refused")?.textContent).toBe(
    "You already have a tool named lex-uk. Rename or remove it to add this one.",
  );
  fake.refuseNext = "mcp.save_declined";
  await rig.click(inCard(rig, "lex_uk", "suggested-add"));
  expect(inCard(rig, "lex_uk", "suggested-refused")).toBeNull();
  expect(card(rig, "lex_uk")).not.toBeNull();
  expect(fake.signs).toEqual([]);
});

test("a sign-in tool whose save is refused sends no sign-in, and its card stays", async () => {
  zone("America/New_York");
  const fake = fakeWith();
  rig = await mount(fake);
  fake.refuseNext = "settings.locked";
  await rig.click(inCard(rig, "courtlistener_us", "suggested-add"));
  expect(fake.signs).toEqual([]);
  expect(inCard(rig, "courtlistener_us", "suggested-refused")?.textContent).toBe(
    "Your firm manages tools on this computer.",
  );
});

test("a tool the lawyer already has at its address isn't suggested; Suggested comes before the list, Import and Add a tool after", async () => {
  zone("Europe/London");
  const fake = fakeWith(SUGGESTED, [remote("my-lex", "https://lex.lab.i.ai.gov.uk/mcp/")]);
  rig = await mount(fake);
  expect(cards(rig)).not.toContain("lex_uk");
  expect(rig.rows()).toEqual(["my-lexlex.lab.i.ai.gov.uk"]);
  const order = [
    rig.q('[data-testid="tools-suggested"]'),
    rig.q('[data-testid="tools-row"]'),
    rig.q('[data-testid="tools-add"]'),
  ];
  expect(order.every((el) => el !== null)).toBe(true);
  const follows = (a: Node, b: Node) =>
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  expect(follows(order[0]!, order[1]!)).toBe(true);
  expect(follows(order[1]!, order[2]!)).toBe(true);
});

test("the order: the lawyer's country first, then the others as the host lists them, the tools of no one country last", async () => {
  zone("Asia/Kolkata");
  rig = await mount(fakeWith(), { first: [{ connectors_changed: CASE_LAW }] });
  expect(regions(rig)).toEqual(["india", "united_states", "united_kingdom", "canada", "any"]);
  // Clauseo's own card leads India's
  expect(cards(rig)).toEqual([
    "clauseo_case_law",
    "india_cos",
    "courtlistener_us",
    "vaquill_us",
    "govinfo_us",
    "lex_uk",
    "a2aj_canada",
    "chancery_lane",
  ]);
  expect(rig.pane().querySelector(".sg-region-title")?.textContent).toBe("India");
});

test("the order from Toronto: Canada's first, and Clauseo's card still leads India's", async () => {
  zone("America/Toronto");
  rig = await mount(fakeWith(), { first: [{ connectors_changed: CASE_LAW }] });
  expect(regions(rig)).toEqual(["canada", "united_states", "united_kingdom", "india", "any"]);
  expect(cards(rig).slice(-3)).toEqual(["clauseo_case_law", "india_cos", "chancery_lane"]);
});

test("each card says its maker, what it covers, its cost and where its questions go", async () => {
  zone("Europe/London");
  rig = await mount(fakeWith());
  const lex = card(rig, "lex_uk")!;
  expect(lex.querySelector(".sg-card-name")?.textContent).toBe("Lex");
  expect(lex.querySelector(".sg-card-maker")?.textContent).toBe("i.AI");
  expect(lex.querySelector(".sg-card-covers")?.textContent).toBe(
    "UK legislation, from the UK government's AI incubator.",
  );
  expect(inCard(rig, "lex_uk", "suggested-cost")?.textContent).toBe("Free");
  expect(inCard(rig, "vaquill_us", "suggested-cost")?.textContent).toBe("Free to start, then paid");
  expect(lex.querySelector(".sg-card-sends")?.textContent).toBe(
    "What your agent asks it, such as searches, goes to i.AI.",
  );
});

test("rows' sign-in: needed says Sign in, which signs in; a refusal says its line; signed in offers Sign out", async () => {
  zone("Europe/London");
  const fake = fakeWith(SUGGESTED, [
    remote("courtlistener", "https://mcp.courtlistener.com/", { sign_in: "needed" }),
    remote("lex-uk", "https://lex.lab.i.ai.gov.uk/mcp"),
    remote("vaquill-us", "https://mcp.vaquill.ai/mcp", { sign_in: "signed_in" }),
  ]);
  rig = await mount(fake);
  // a tool with no sign-in shows none
  expect(inRow(rig, "lex-uk", "tools-sign")).toBeNull();
  expect(inRow(rig, "courtlistener", "tools-sign-in")?.textContent).toBe("Sign in");
  fake.refuseNext = "mcp.sign_in_unsupported";
  await rig.click(inRow(rig, "courtlistener", "tools-sign-in"));
  expect(inRow(rig, "courtlistener", "tools-sign-in-failed")?.textContent).toBe(
    "This tool's sign-in takes only apps it already knows, so Clauseo can't sign in to it.",
  );
  fake.refuseNext = "mcp.sign_in_failed";
  await rig.click(inRow(rig, "courtlistener", "tools-sign-in"));
  expect(inRow(rig, "courtlistener", "tools-sign-in-failed")?.textContent).toBe(
    "The sign-in didn't finish. Try again.",
  );
  // the next sign-in clears the line, and works
  await rig.click(inRow(rig, "courtlistener", "tools-sign-in"));
  expect(inRow(rig, "courtlistener", "tools-sign-in-failed")).toBeNull();
  expect(inRow(rig, "courtlistener", "tools-signed-in")?.textContent).toBe("Signed in");
  expect(inRow(rig, "vaquill-us", "tools-signed-in")?.textContent).toBe("Signed in");
  await rig.click(inRow(rig, "vaquill-us", "tools-sign-out"));
  expect(fake.signs.at(-1)).toEqual({ command: "sign_out", name: "vaquill-us" });
  expect(inRow(rig, "vaquill-us", "tools-sign-in")?.textContent).toBe("Sign in");
});

test("waiting on the host's own word, Cancel sends cancel_sign_in, and a cancelled sign-in says no failure", async () => {
  zone("Europe/London");
  const fake = fakeWith(SUGGESTED, [
    remote("courtlistener", "https://mcp.courtlistener.com/", { sign_in: "needed" }),
  ]);
  fake.holdSignIn = true;
  rig = await mount(fake);
  await rig.click(inRow(rig, "courtlistener", "tools-sign-in"));
  expect(inRow(rig, "courtlistener", "tools-sign")?.dataset["signIn"]).toBe("waiting");
  await rig.click(inRow(rig, "courtlistener", "tools-cancel-sign-in"));
  expect(fake.signs).toEqual([
    { command: "sign_in", name: "courtlistener" },
    { command: "cancel_sign_in", name: "courtlistener" },
  ]);
  expect(inRow(rig, "courtlistener", "tools-sign-in-failed")).toBeNull();
  expect(inRow(rig, "courtlistener", "tools-sign-in")?.textContent).toBe("Sign in");
  // a view that says waiting, from a sign-in another window started, shows the wait too
  fake.view.servers = [
    remote("courtlistener", "https://mcp.courtlistener.com/", { sign_in: "waiting" }),
  ];
  await act(async () => fake.sendView());
  expect(inRow(rig, "courtlistener", "tools-signing-in")).not.toBeNull();
});

test("Clauseo's card: its status, cost, where searches go and the credit; Manage opens its panel in place, Back returns", async () => {
  zone("Asia/Kolkata");
  rig = await mount(fakeWith(), { first: [{ connectors_changed: CASE_LAW }] });
  const clauseo = card(rig, "clauseo_case_law")!;
  expect(clauseo.querySelector(".sg-card-name")?.textContent).toBe("Indian case law, by Clauseo");
  expect(inCard(rig, "clauseo_case_law", "suggested-status")?.textContent).toBe(
    "10,000 credits left",
  );
  expect(inCard(rig, "clauseo_case_law", "suggested-cost")?.textContent).toBe("Clauseo credits");
  expect(inCard(rig, "clauseo_case_law", "suggested-credit")?.textContent).toBe(
    "Powered by Indian Kanoon",
  );
  expect(clauseo.querySelector(".sg-card-sends")?.textContent).toBe(
    "What your agent asks it, such as searches, goes to Clauseo.",
  );
  await rig.click(inCard(rig, "clauseo_case_law", "tools-clauseo-open"));
  const panel = rig.q('[data-testid="tools-clauseo-panel"]');
  expect(panel).not.toBeNull();
  expect(rig.q('[data-testid="tools-suggested"]')).toBeNull();
  expect(document.activeElement).toBe(rig.q('[data-testid="tools-clauseo-back"]'));
  // the connector's whole block, its own chunk, in the panel
  for (let i = 0; i < 5 && rig.q('[data-testid="connectors-section"]') === null; i += 1)
    await act(async () => settled());
  expect(rig.q('[data-testid="connectors-section"]')).not.toBeNull();
  await rig.click(rig.q('[data-testid="tools-clauseo-back"]'));
  expect(rig.q('[data-testid="tools-clauseo-panel"]')).toBeNull();
  expect(document.activeElement).toBe(rig.q('[data-testid="tools-clauseo-open"]'));
});

test("under the firm's list, Suggested holds only Clauseo's card; under the firm's own MCP too", async () => {
  zone("Asia/Kolkata");
  rig = await mount(new FakeTools({ control: "firm_list", servers: [], suggested: [] }), {
    first: [{ connectors_changed: CASE_LAW }],
  });
  expect(cards(rig)).toEqual(["clauseo_case_law"]);
  await rig.unmount();
  rig = await mount(new FakeTools({ control: "firm_managed", servers: [] }), {
    first: [{ connectors_changed: CASE_LAW }],
  });
  expect(rig.text()).toContain("Your firm manages tools on this computer.");
  expect(cards(rig)).toEqual(["clauseo_case_law"]);
});

test("About credits Indian Kanoon once, and Clauseo's card is the only other place that does", async () => {
  zone("Asia/Kolkata");
  rig = await mount(fakeWith(), { first: [{ connectors_changed: CASE_LAW }] });
  const credits = () => rig!.pane().textContent?.split("Indian Kanoon").length ?? 0;
  // on Tools' list: the card's credit, and nothing else names Indian Kanoon
  expect(credits()).toBe(2);
  const about = [...rig.el.querySelectorAll<HTMLButtonElement>(".set-nav-row")].find(
    (b) => b.querySelector(".set-nav-name")?.textContent === "About",
  );
  await rig.click(about ?? null);
  expect(rig.q('[data-testid="settings-credit"]')?.textContent).toBe(
    "Indian case law, by Clauseo, is powered by Indian Kanoon.",
  );
});
