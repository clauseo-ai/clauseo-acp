// Settings › Tools' Suggested (UC-1600 on): what each suggested tool is called, who makes it and what it covers, by the
// host's id (McpSuggestion, whose address, access and cost are the host's: crates/host/src/actor/mcp/suggested.rs);
// the save each access kind sends; and the list as the section orders it, the lawyer's country first, with Clauseo's
// own case-law card leading India's tools; first start's cards (`firstStartGroups`), in the same order. Pure.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { sg, type SuggestedToolsKey } from "@clauseo/components/lib/words-suggested-tools.ts";
import {
  byRegion,
  type Region,
  type RegionGroup,
} from "@clauseo/components/clauseo/suggested-order.ts";
import { refusalOf } from "./mcp-tools-refusal.ts";
import type {
  McpServerEdit,
  McpServerView,
  McpSignIn,
  McpSuggestion,
  McpSuggestionId,
  McpSuggestionRegion,
  ToolsAnswer,
} from "./tools-model.ts";

/** A tool's name and maker as they write them, and its one line on what it covers. */
export type Facts = { name: string; maker: string; covers: SuggestedToolsKey };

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
};

/** Each country's name, as a group's head says it; "Any country" for the tools of no one country. */
const REGION_NAME: Record<McpSuggestionRegion, SuggestedToolsKey> = {
  india: "India",
  united_kingdom: "United Kingdom",
  united_states: "United States",
  canada: "Canada",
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

/** The save that adds a suggested tool: at its address, turned on, with the key's header for a key tool (`key`
 * already pasted and checked by the card); an open or sign-in tool sends no header. */
export function suggestionEdit(s: McpSuggestion, key: string | null = null): McpServerEdit {
  const access = s.access;
  const headers =
    typeof access === "object" && key !== null
      ? [{ name: access.key.header, value: { set: headerValue(key, access.key.bearer) } }]
      : [];
  return { name: s.name, kind: "remote", url: s.url, headers, enabled: true };
}

/** Clauseo's own case-law card's id among the cards. */
export const CLAUSEO_CARD = "clauseo_case_law";

/** One card of the list: a suggestion the host sent, or Clauseo's own case-law card. */
export type Card = { kind: "tool"; tool: McpSuggestion } | { kind: "clauseo" };

const regionOfCard = (card: Card): Region | null =>
  card.kind === "clauseo" ? "india" : (card.tool.region ?? null);

/** The cards in their groups: the suggestions not yet added, in the host's order, with Clauseo's card, where `clauseo` says the connector is listed, before the first of India's;
 * then grouped with the lawyer's country first (suggested-order.ts). */
export function cardGroups(
  suggested: readonly McpSuggestion[],
  clauseo: boolean,
  first: Region | null,
): RegionGroup<Card>[] {
  return grouped(
    suggested.filter((s) => s.added === undefined),
    clauseo,
    first,
  );
}

/** First start's cards, in Settings' order: the suggestions marked for first start, added ones too (the step says
 * Added where Settings takes the card away), never one that takes a key, with Clauseo's card where it is listed. */
export function firstStartGroups(
  suggested: readonly McpSuggestion[],
  clauseo: boolean,
  first: Region | null,
): RegionGroup<Card>[] {
  return grouped(
    suggested.filter((s) => s.first_start && typeof s.access !== "object"),
    clauseo,
    first,
  );
}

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
