// A page's address as the browser panel's address bar shows it (address.tsx): whether it is secure, the site, and
// the rest. The site is the host without a leading "www."; the rest is the path, query and fragment, "/" alone
// dropped. An address that will not parse is shown whole, as the rest.

export type SplitAddress = {
  readonly secure: boolean;
  readonly site: string;
  readonly rest: string;
};

export function splitAddress(url: string): SplitAddress {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { secure: false, site: "", rest: url };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
    return { secure: false, site: "", rest: url };
  const site = parsed.host.replace(/^www\./, "");
  const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  return { secure: parsed.protocol === "https:", site, rest: path === "/" ? "" : path };
}
