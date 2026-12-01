// More suggested skills (UC-2000 on, UC-more-suggested-skills.json): each new skill's name and its line on what it does,
// the kinds of work their cards' tags say, and the Kind of work select above the cards, which shows All kinds of work.
// The cards are drawn over a fake host that answers the skills' queries (library/suggested-skills-fake.ts), every
// suggestion shown, India's first. Hindi later.
import { sk, type SkillsKey } from "@clauseo/components/lib/words-skills.ts";
import { useState } from "react";
import { SuggestedSkillCards } from "../../library/suggested-skill-cards.tsx";
import { SUGGESTED, suggestedAnswer } from "../../library/suggested-skills-fake.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { Entry } from "../entry.ts";

/** The cards over a fake host that adds nothing. */
function Cards() {
  const [transport] = useState(
    () =>
      new FakeTransport({
        query: async (query) => {
          const answer = suggestedAnswer(query);
          if (answer !== null) return answer;
          throw { code: "internal", message: "not answered", retryable: false };
        },
      }),
  );
  return (
    <div style={{ padding: 24, maxWidth: 720 }}>
      <SuggestedSkillCards
        transport={transport}
        list={SUGGESTED}
        added={new Map()}
        region="india"
        onChanged={() => {}}
      />
    </div>
  );
}

/** Each id and its words, written as they are: an id never moves when an entry is added or taken out. */
const WORDS: readonly (readonly [string, SkillsKey])[] = [
  ["UC-2000", "Writs"],
  ["UC-2001", "Arbitration"],
  ["UC-2002", "Company law"],
  ["UC-2003", "Insolvency and recovery"],
  ["UC-2004", "Consumer"],
  ["UC-2005", "Property"],
  ["UC-2006", "Family"],
  ["UC-2007", "Tax"],
  ["UC-2008", "Intellectual property"],
  ["UC-2009", "Privacy"],
  ["UC-2010", "Compliance"],
  ["UC-2011", "Research and advice"],
  ["UC-2012", "Kind of work"],
  ["UC-2013", "All kinds of work"],
  ["UC-2014", "Synopsis"],
  [
    "UC-2015",
    "Drafts the synopsis that opens an SLP, writ or appeal: who is before the court, what is wrong and what is sought.",
  ],
  ["UC-2016", "Plaint"],
  [
    "UC-2017",
    "Drafts a plaint under Order VII, with jurisdiction, limitation, valuation and court fee worked out and shown.",
  ],
  ["UC-2018", "Replication"],
  [
    "UC-2019",
    "Drafts the plaintiff's replication to a written statement, answering each objection and each paragraph.",
  ],
  ["UC-2020", "Interim injunction"],
  [
    "UC-2021",
    "Drafts an application for a temporary injunction or attachment before judgment, on the three-part test.",
  ],
  ["UC-2022", "Application in a suit"],
  [
    "UC-2023",
    "Drafts an application in a pending suit: rejection of plaint, amendment, impleadment, delay, restoration and others.",
  ],
  ["UC-2024", "Civil appeal or revision"],
  [
    "UC-2025",
    "Chooses between appeal, second appeal, revision and review, then drafts the grounds and a stay application.",
  ],
  ["UC-2026", "Execution petition"],
  [
    "UC-2027",
    "Drafts an execution petition for a decree or an award, or a contempt petition, with the time limits checked.",
  ],
  ["UC-2028", "Quashing petition"],
  [
    "UC-2029",
    "Drafts a petition under section 528 of the BNSS to quash an FIR or proceedings, on the settled grounds.",
  ],
  ["UC-2030", "Criminal complaint"],
  [
    "UC-2031",
    "Drafts a complaint to the police or a private complaint to the Magistrate under the BNSS.",
  ],
  ["UC-2032", "Old or new criminal laws"],
  [
    "UC-2033",
    "Works out, stage by stage, whether the old codes or the BNS, BNSS and BSA apply to a case.",
  ],
  ["UC-2034", "Writ petition"],
  [
    "UC-2035",
    "Drafts a writ petition under Article 226 or 32, checking first that a writ lies and is in time.",
  ],
  ["UC-2036", "Special leave petition"],
  [
    "UC-2037",
    "Drafts a special leave petition to the Supreme Court under Article 136, with the questions of law and grounds.",
  ],
  ["UC-2038", "Notice invoking arbitration"],
  [
    "UC-2039",
    "Drafts a section 21 notice or a request for institutional arbitration, with the clause and time limits checked.",
  ],
  ["UC-2040", "Interim relief in arbitration"],
  [
    "UC-2041",
    "Drafts a section 9 petition to the court, or a section 17 application to the tribunal, for interim measures.",
  ],
  ["UC-2042", "Appointing an arbitrator"],
  [
    "UC-2043",
    "Drafts a section 11 petition asking the court to appoint an arbitrator when a party will not.",
  ],
  ["UC-2044", "Challenging an award"],
  [
    "UC-2045",
    "Drafts a section 34 challenge to an arbitral award, or a section 37 appeal, inside the strict time limit.",
  ],
  ["UC-2046", "Services agreement"],
  [
    "UC-2047",
    "Drafts a master services agreement with its statement of work, service levels and change control.",
  ],
  ["UC-2048", "SaaS agreement review"],
  [
    "UC-2049",
    "Reviews a vendor's SaaS or cloud terms from the Indian customer's side, with a fix for each risk.",
  ],
  ["UC-2050", "Shareholders' agreement"],
  [
    "UC-2051",
    "Drafts a share subscription, shareholders' or joint venture agreement and the matching changes to the articles.",
  ],
  ["UC-2052", "Board meeting papers"],
  [
    "UC-2053",
    "Drafts the notice, agenda, resolutions and minutes of a board or general meeting under the Companies Act.",
  ],
  ["UC-2054", "Company filings check"],
  [
    "UC-2055",
    "Lists what a company or LLP must file with the Registrar, what is overdue, and the exposure for each gap.",
  ],
  ["UC-2056", "Due diligence"],
  [
    "UC-2057",
    "Runs a legal due diligence: the request list, a review of each document, an issue log and a red-flag report.",
  ],
  ["UC-2058", "Insolvency application"],
  [
    "UC-2059",
    "Drafts the demand notice and a section 7 or 9 application to the NCLT under the Insolvency Code.",
  ],
  ["UC-2060", "SARFAESI action"],
  [
    "UC-2061",
    "Maps each SARFAESI stage for a lender or a borrower, with the time limits and the options at each.",
  ],
  ["UC-2062", "Consumer complaint"],
  [
    "UC-2063",
    "Drafts a consumer complaint for the right Commission, with the limitation and the reliefs worked out.",
  ],
  ["UC-2064", "Lease or leave and licence"],
  [
    "UC-2065",
    "Drafts or reviews a lease or a leave and licence agreement, with stamp duty and registration checked.",
  ],
  ["UC-2066", "Title report"],
  [
    "UC-2067",
    "Traces a property's title back 30 years from the documents, and reports every gap and encumbrance.",
  ],
  ["UC-2068", "RERA complaint"],
  [
    "UC-2069",
    "Drafts a complaint to the RERA Authority against a builder, for a refund, interest or possession.",
  ],
  ["UC-2070", "Maintenance petition"],
  [
    "UC-2071",
    "Drafts a maintenance claim under the BNSS or a personal law, with the affidavit of assets and a worked amount.",
  ],
  ["UC-2072", "Divorce by mutual consent"],
  [
    "UC-2073",
    "Drafts a joint petition for divorce by mutual consent, and the settlement terms that go with it.",
  ],
  ["UC-2074", "Domestic violence application"],
  [
    "UC-2075",
    "Drafts an application under the Domestic Violence Act for protection, residence and money relief, safety first.",
  ],
  ["UC-2076", "Employment contract"],
  [
    "UC-2077",
    "Drafts an offer letter, an employment agreement or a consultant agreement under the labour codes.",
  ],
  ["UC-2078", "Labour codes check"],
  [
    "UC-2079",
    "Checks a business against the four labour codes and the State rules, site by site, and lists each gap.",
  ],
  ["UC-2080", "Ending employment"],
  [
    "UC-2081",
    "Plans a lawful termination, layoff or retrenchment under the labour codes, and drafts the letters.",
  ],
  ["UC-2082", "GST notice reply"],
  [
    "UC-2083",
    "Drafts a reply to a GST show cause notice, checking first that it was issued in time and under the right section.",
  ],
  ["UC-2084", "Income-tax notice reply"],
  [
    "UC-2085",
    "Drafts a reply to an income-tax notice under the 1961 or the 2025 Act, whichever governs the year.",
  ],
  ["UC-2086", "Trade mark objection reply"],
  [
    "UC-2087",
    "Drafts a reply to the Registry's examination report on a trade mark application, objection by objection.",
  ],
  ["UC-2088", "IP infringement"],
  [
    "UC-2089",
    "Assesses an infringement of a trade mark, copyright, patent or design, and the remedies, before any letter goes out.",
  ],
  ["UC-2090", "Compliance calendar"],
  [
    "UC-2091",
    "Builds a calendar of every filing and renewal a business owes, State by State, each with its due date.",
  ],
  ["UC-2092", "Research memo"],
  [
    "UC-2093",
    "Writes a legal research memo on a question of Indian law, with every authority marked for checking.",
  ],
  ["UC-2094", "Legal opinion"],
  [
    "UC-2095",
    "Drafts a formal legal opinion for a client, with the assumptions, the reasoning and the limits stated.",
  ],
  ["UC-2096", "Chronology"],
  [
    "UC-2097",
    "Builds a sourced chronology from the documents, with a quote and a confidence for each event, and conflicts kept.",
  ],
  ["UC-2098", "Particulars of claim review"],
  [
    "UC-2099",
    "Checks draft particulars of claim against the elements of each claim, and flags missing facts, limitation and remedies.",
  ],
  ["UC-2100", "Witness statement review"],
  [
    "UC-2101",
    "Checks a draft witness statement against the documents, paragraph by paragraph, and flags hearsay, argument and gaps.",
  ],
  ["UC-2102", "Disclosure list review"],
  [
    "UC-2103",
    "Checks a disclosure list for missing custodians and documents, weak privilege descriptions and adverse documents.",
  ],
  ["UC-2104", "Dismissal check"],
  [
    "UC-2105",
    "Checks a planned dismissal before it happens: the risky grounds, the process, notice and pay, with a go or no-go memo.",
  ],
  ["UC-2106", "Contract amendments"],
  [
    "UC-2107",
    "Shows how a contract changed across its amendments, or traces one clause to its wording today.",
  ],
  ["UC-2108", "NDA triage"],
  [
    "UC-2109",
    "Sorts an incoming NDA into sign, check a point or two, or stop, against positions you set once and can save.",
  ],
  ["UC-2110", "SaaS contract review"],
  [
    "UC-2111",
    "Reviews a SaaS or subscription contract: renewal, price rises, data exit, service levels and AI training.",
  ],
  ["UC-2112", "Copyright takedown"],
  [
    "UC-2113",
    "Drafts a DMCA takedown notice, triages one you received, or drafts a counter-notice.",
  ],
  ["UC-2114", "Subject access request"],
  [
    "UC-2115",
    "Takes a subject access or erasure request under the GDPR or UK GDPR through to an acknowledgment and a full response.",
  ],
  ["UC-2116", "Privacy impact assessment"],
  [
    "UC-2117",
    "Writes a privacy impact assessment for a new feature or system, with the risks, their owners and the conditions.",
  ],
];

const UC_SKILLS_MORE: Entry[] = WORDS.map(([id, key]) => ({
  id,
  words: {
    file: "lib/words-skills.ts",
    key,
    text: (lang) => sk(lang, key),
    later: sk.hi[key] === null,
  },
  screen: "skills/suggested-cards",
  render: () => <Cards />,
}));

export default UC_SKILLS_MORE;
