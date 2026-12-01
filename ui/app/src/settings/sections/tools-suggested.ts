// Settings › Tools' Suggested (UC-1600 on): what each suggested tool is called, who makes it and what it covers, by the
// host's id (McpSuggestion, whose address, access and cost are the host's: crates/host/src/actor/mcp/suggested.rs and
// suggested_programs.rs); the save each web tool's access sends (a program is added by id: addProgram); and the list
// as the section orders it, the lawyer's country first, with Clauseo's own case-law card leading India's tools, a
// program's card staying once added; first start's cards (`firstStartGroups`), in the same order, never a program's;
// and Skills and connectors' (`placeGroups`), every one, added ones too, and folded never an installing or failed one.
// Pure.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { sg, type SuggestedToolsKey } from "@clauseo/components/lib/words-suggested-tools.ts";
import {
  byRegion,
  type Region,
  type RegionGroup,
} from "@clauseo/components/clauseo/suggested-order.ts";
import { refusalOf } from "./mcp-tools-refusal.ts";
import { MCP_ERROR_CODES } from "./tools-model.ts";
import type {
  McpErrorCode,
  McpServerEdit,
  McpServerView,
  McpSignIn,
  McpSuggestion,
  McpSuggestionId,
  McpSuggestionRegion,
  ToolsAnswer,
} from "./tools-model.ts";

/** A tool's name and maker as they write them, and its one line on what it covers; for a program that takes a key, who
 * gives the key and gets it (`keyFrom`), which is not its maker. */
export type Facts = { name: string; maker: string; covers: SuggestedToolsKey; keyFrom?: string };

/** Each suggested tool's words, by the host's id. */
export const FACTS: Record<McpSuggestionId, Facts> = {
  courtlistener_us: {
    name: "CourtListener",
    maker: "Free Law Project",
    covers: "US case law, court dockets and citation checks.",
  },
  lex_uk: {
    name: "Lex",
    maker: "i.AI",
    covers: "UK legislation, from the UK government's AI incubator.",
  },
  vaquill_us: {
    name: "Vaquill",
    maker: "Vaquill",
    covers: "US federal and state statutes, regulations and case law.",
  },
  a2aj_canada: {
    name: "A2AJ",
    maker: "A2AJ",
    covers:
      "Canadian case law and statutes, from York University and Toronto Metropolitan University.",
  },
  india_cos: {
    name: "IndiaCos",
    maker: "IndiaCos",
    covers: "Indian company and LLP records from the MCA, and GST registrations.",
  },
  govinfo_us: {
    name: "GovInfo",
    maker: "US Government Publishing Office",
    covers: "US federal laws, regulations and other official publications.",
  },
  chancery_lane: {
    name: "The Chancery Lane Project",
    maker: "The Chancery Lane Project",
    covers: "Climate-aligned contract clauses.",
  },
  sg_eli: {
    name: "Singapore statutes",
    maker: "MateMatic Solutions",
    covers: "Singapore's Acts and subsidiary legislation, from Singapore Statutes Online.",
  },
  my_eli: {
    name: "Malaysian statutes",
    maker: "MateMatic Solutions",
    covers: "Malaysia's federal Acts, from the Laws of Malaysia.",
  },
  de_eli: {
    name: "German federal law",
    maker: "MateMatic Solutions",
    covers: "German federal law, court decisions and Bundestag papers.",
  },
  uk_legal: {
    name: "UK Legal",
    maker: "Paul Boucherat",
    covers: "UK case law from Find Case Law, legislation and Parliament's records.",
  },
  eur_lex: {
    name: "EUR-Lex",
    maker: "cyanheads",
    covers: "EU treaties, regulations, directives and case law, from EUR-Lex.",
  },
  companies_house: {
    name: "Companies House",
    maker: "aicayzer",
    covers: "UK company records from Companies House: officers, filings and charges.",
    keyFrom: "Companies House",
  },
};

/** Each country's name, as a group's head says it; "Any country" for the tools of no one country. */
const REGION_NAME: Record<McpSuggestionRegion, SuggestedToolsKey> = {
  india: "India",
  united_kingdom: "United Kingdom",
  united_states: "United States",
  canada: "Canada",
  singapore: "Singapore",
  malaysia: "Malaysia",
  germany: "Germany",
  european_union: "European Union",
};

/** A group's head. */
export const regionName = (lang: Lang, region: Region | null): string =>
  sg(lang, region === null ? "Any country" : REGION_NAME[region]);

/** The cost tag's words. */
export const costWords = (lang: Lang, s: McpSuggestion): string =>
  sg(lang, s.cost === "free" ? "Free" : "Free to start, then paid");

/** A key the lawyer pasted as the header takes it: the key alone, or `Bearer <key>` when the header is a bearer one,
 * a "Bearer " the lawyer pasted with the key taken off first, so it is never sent twice. */
export function headerValue(pasted: string, bearer: boolean): string {
  const key = pasted.trim().replace(/^bearer\s+/i, "");
  return bearer ? `Bearer ${key}` : key;
}

/** Whether a suggestion is a program, which runs on this computer: added by id (`addProgram`), never saved by address. */
export const isProgram = (s: McpSuggestion): boolean =>
  typeof s.access === "object" && "program" in s.access;

/** The variable a program's key goes in; null for a web tool, or a program that takes none. */
export const programKeyEnv = (s: McpSuggestion): string | null =>
  typeof s.access === "object" && "program" in s.access ? (s.access.program.key_env ?? null) : null;

/** Whether a suggestion's Add first asks for a key: a key tool's, or a program's that takes one. */
export const takesKey = (s: McpSuggestion): boolean =>
  typeof s.access === "object" && ("key" in s.access || programKeyEnv(s) !== null);

/** The save that adds a suggested web tool: at its address, turned on, with the key's header for a key tool (`key`
 * already pasted and checked by the card); an open or sign-in tool sends no header. */
export function suggestionEdit(s: McpSuggestion, key: string | null = null): McpServerEdit {
  const access = s.access;
  const headers =
    typeof access === "object" && "key" in access && key !== null
      ? [{ name: access.key.header, value: { set: headerValue(key, access.key.bearer) } }]
      : [];
  return { name: s.name, kind: "remote", url: s.url ?? "", headers, enabled: true };
}

/** A program's key as the host is sent it: trimmed. */
export const programKey = (pasted: string): string => pasted.trim();

/** Where a program's install stands on its card: installing (the host's word, or this window's add or reinstall not
 * yet answered), its last failure's code, missing (added, but a launch found no install: Reinstall), added, or ready to
 * add. */
export type ProgramState =
  | { kind: "added" }
  | { kind: "installing" }
  | { kind: "failed"; code: McpErrorCode }
  | { kind: "missing" }
  | { kind: "idle" };

export function programState(s: McpSuggestion, adding: boolean): ProgramState {
  if (adding || s.install === "installing") return { kind: "installing" };
  const install = s.install;
  if (typeof install === "object") {
    const code = install.failed.code;
    return (MCP_ERROR_CODES as readonly string[]).includes(code)
      ? { kind: "failed", code: code as McpErrorCode }
      : { kind: "failed", code: "mcp.install_failed" };
  }
  if (s.added !== undefined) return install === "missing" ? { kind: "missing" } : { kind: "added" };
  return { kind: "idle" };
}

/** Clauseo's own case-law card's id among the cards. */
export const CLAUSEO_CARD = "clauseo_case_law";

/** One card of the list: a suggestion the host sent, or Clauseo's own case-law card. */
export type Card = { kind: "tool"; tool: McpSuggestion } | { kind: "clauseo" };

const regionOfCard = (card: Card): Region | null =>
  card.kind === "clauseo" ? "india" : (card.tool.region ?? null);

/** The cards in their groups: the suggestions not yet added (a program's stays, saying Added), in the host's order, with Clauseo's card, where `clauseo` says the connector is listed, before the first of India's;
 * then grouped with the lawyer's country first (suggested-order.ts). */
export function cardGroups(
  suggested: readonly McpSuggestion[],
  clauseo: boolean,
  first: Region | null,
): RegionGroup<Card>[] {
  return grouped(
    suggested.filter((s) => s.added === undefined || isProgram(s)),
    clauseo,
    first,
  );
}

/** First start's cards, in Settings' order: the suggestions marked for first start, added ones too (the step says
 * Added where Settings takes the card away), never one that takes a key nor a program (Settings only), with Clauseo's
 * card where it is listed. */
export function firstStartGroups(
  suggested: readonly McpSuggestion[],
  clauseo: boolean,
  first: Region | null,
): RegionGroup<Card>[] {
  return grouped(
    suggested.filter((s) => s.first_start && typeof s.access !== "object" && !isProgram(s)),
    clauseo,
    first,
  );
}

/** Skills and connectors' cards, in Settings' order: every suggestion, added ones too (each says where it stands);
 * with `few`, only first start's, the lawyer's country's and the added ones. Never Clauseo's card: the place's own
 * case-law card heads its list. */
export function placeGroups(
  suggested: readonly McpSuggestion[],
  first: Region | null,
  few: boolean,
): RegionGroup<Card>[] {
  return grouped(few ? suggested.filter((s) => inFew(s, first)) : suggested, false, first);
}

/** Whether a suggestion is among Skills and connectors' first few: first start's, the lawyer's country's, added, or
 * installing or failed, so Show fewer never hides an install under way or its failure. */
export const inFew = (s: McpSuggestion, first: Region | null): boolean =>
  s.first_start ||
  s.added !== undefined ||
  s.install === "installing" ||
  typeof s.install === "object" ||
  (first !== null && s.region === first);

function grouped(
  suggested: readonly McpSuggestion[],
  clauseo: boolean,
  first: Region | null,
): RegionGroup<Card>[] {
  const tools: Card[] = suggested.map((tool) => ({ kind: "tool", tool }));
  if (clauseo) {
    const india = tools.findIndex((c) => regionOfCard(c) === "india");
    tools.splice(india === -1 ? tools.length : india, 0, { kind: "clauseo" });
  }
  return byRegion(tools, regionOfCard, first);
}

/** Where a row's sign-in stands: the host's, or waiting while this window's own sign-in is out. */
export const signInOf = (server: McpServerView, signing: boolean): McpSignIn =>
  signing ? "waiting" : (server.sign_in ?? "not_used");

/** A refusal's line on a card; none for Cancel in the host's own confirm. A name the lawyer already gave another tool
 * says so, since the card has no name to change. */
export function cardLine(lang: Lang, tool: McpSuggestion, answer: ToolsAnswer): string | null {
  if (answer === null || answer === "mcp.save_declined") return null;
  if (answer === "mcp.name_taken")
    return sg(lang, "You already have a tool named {name}. Rename or remove it to add this one.", {
      name: tool.name,
    });
  return refusalOf(lang, answer).words;
}
