// The order of the suggested tools (suggested-tools.tsx): the lawyer's own country first, guessed from this computer's
// time zone, then the others in the order they came, and the tools that cover no one country's law last. A guess only
// orders the list; nothing is hidden by it. Pure: the time zone is read once by the caller (guessRegion).

/** Whose law a suggested tool covers: the protocol's McpSuggestionRegion, copied, since the parts can't import the
 * app (ui/app/src/settings/sections/tools-suggested.test.ts fails when the two differ). */
export type Region =
  | "india"
  | "united_kingdom"
  | "united_states"
  | "canada"
  | "singapore"
  | "malaysia"
  | "germany"
  | "european_union";

/** Canada's IANA zones, with the old `Canada/*` names: every other `America/*` zone is the United States'. */
const CANADA = new Set([
  "America/Atikokan",
  "America/Blanc-Sablon",
  "America/Cambridge_Bay",
  "America/Coral_Harbour",
  "America/Creston",
  "America/Dawson",
  "America/Dawson_Creek",
  "America/Edmonton",
  "America/Fort_Nelson",
  "America/Glace_Bay",
  "America/Goose_Bay",
  "America/Halifax",
  "America/Inuvik",
  "America/Iqaluit",
  "America/Moncton",
  "America/Montreal",
  "America/Nipigon",
  "America/Pangnirtung",
  "America/Rainy_River",
  "America/Rankin_Inlet",
  "America/Regina",
  "America/Resolute",
  "America/St_Johns",
  "America/Swift_Current",
  "America/Thunder_Bay",
  "America/Toronto",
  "America/Vancouver",
  "America/Whitehorse",
  "America/Winnipeg",
  "America/Yellowknife",
]);

/** The country a time zone guesses: Asia/Kolkata India, Europe/London the United Kingdom, Canada's zones Canada, any
 * other `America/*` (and the old `US/*` names) the United States, Singapore's, Malaysia's and Germany's own zones
 * theirs; null for any other zone, or none. No zone guesses the European Union: its law is every member's. */
export function regionOfTimeZone(zone: string | undefined): Region | null {
  if (zone === undefined) return null;
  if (zone === "Asia/Kolkata" || zone === "Asia/Calcutta") return "india";
  if (zone === "Asia/Singapore" || zone === "Singapore") return "singapore";
  if (zone === "Asia/Kuala_Lumpur" || zone === "Asia/Kuching") return "malaysia";
  if (zone === "Europe/Berlin" || zone === "Europe/Busingen") return "germany";
  if (zone === "Europe/London" || zone === "Europe/Belfast" || zone === "GB")
    return "united_kingdom";
  if (CANADA.has(zone) || zone.startsWith("Canada/")) return "canada";
  if (zone.startsWith("America/") || zone.startsWith("US/")) return "united_states";
  return null;
}

/** This computer's country, guessed from its time zone; null where the zone guesses none or can't be read. */
export function guessRegion(): Region | null {
  try {
    return regionOfTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return null;
  }
}

/** One group of the list: a country's tools, or (region null) those that cover no one country's law. */
export type RegionGroup<T> = { region: Region | null; items: T[] };

/** The tools in groups: `first`'s group leads, then each other country's in the order its first tool came, then the
 * tools of no one country. Within a group the tools keep the order they came in. */
export function byRegion<T>(
  items: readonly T[],
  regionOf: (item: T) => Region | null,
  first: Region | null,
): RegionGroup<T>[] {
  const groups: RegionGroup<T>[] = [];
  for (const item of items) {
    const region = regionOf(item);
    const group = groups.find((g) => g.region === region);
    if (group === undefined) groups.push({ region, items: [item] });
    else group.items.push(item);
  }
  const rank = (g: RegionGroup<T>) =>
    g.region === first && first !== null ? 0 : g.region === null ? 2 : 1;
  // a stable sort: the groups of one rank keep the order their first tools came in
  return groups.sort((a, b) => rank(a) - rank(b));
}
