// The probe's helpers and folders (probe-main.tsx), for the 29 Nov design pass's checks by hand: ?thread=helpers, a
// running turn working with two helpers, one still working (its newest step a browser tool titled by server and name,
// two reads of one site waiting), the other done with its finding; ?papers=folders, a transfer pricing matter's 22
// papers in seven folders, up to three deep, as the 29 Nov test's matter files them. Not shipped.
import type { ViewEntry } from "../transport/protocol.ts";
import { agentCall, callId, helper, helperStep, helperText } from "../testing/helper-script.ts";
import { userMessage } from "../testing/stream-script.ts";

/** The matter's papers, by path from its folder. */
export const FOLDER_PAPERS = [
  "01 Group Structure/Freshworks Legal Structure.pdf",
  "01 Group Structure/Freshworks Organisational Charts.pdf",
  "02 Financial Statements/Annual Reports/Freshworks FY2022.pdf",
  "02 Financial Statements/Annual Reports/Freshworks FY2023.pdf",
  "02 Financial Statements/Entity Financials/Freshworks GmbH FY2023.pdf",
  "02 Financial Statements/Entity Financials/Freshworks SAS FY2023.pdf",
  "02 Financial Statements/Entity Financials/Freshworks Technologies BV FY2023.pdf",
  "02 Financial Statements/Entity Financials/Freshworks Technologies India FY2022-23/Board Report 2022 23 Signed.pdf",
  "02 Financial Statements/Entity Financials/Freshworks Technologies India FY2022-23/Form AOC 1 FTPL Signed.pdf",
  "02 Financial Statements/Entity Financials/Freshworks Technologies India FY2023-24/FINANCIAL STATEMENTS 2024.pdf",
  "02 Financial Statements/Entity Financials/Freshworks Technologies UK Limited FY2023.pdf",
  "02 Financial Statements/Entity Financials/Natero Ireland Limited FY2023.pdf",
  "03 Intercompany Transactions/Freshworks IC Transaction Ledger FY2021-2023.xlsx",
  "04 Functional Analysis/Freshworks Functional Analysis QA FY2024.docx",
  "05 Benchmark Studies/Benchmark Contract R&D Services (Europe).xlsx",
  "05 Benchmark Studies/Benchmark Sales & Marketing Services (Europe).xlsx",
  "05 Benchmark Studies/Freshworks Benchmark Report Contract R&D Services (Europe).docx",
  "05 Benchmark Studies/Freshworks Benchmark Report Sales & Marketing Services (Europe).docx",
  "06 IP Register/Freshworks IP Register FY2024.docx",
  "07 Templates/Legora Master File Template.docx",
  "Engagement letter.pdf",
  "Instructions from the client.docx",
];

/** A fetch step of helper `of`, reading `site`, `status`. */
const fetchStep = (order: number, n: number, of: number, site: string, pending: boolean) =>
  helperStep(order, n, of, pending ? "pending" : "completed", `Fetch https://${site}/`, "fetch");

/** The question and the two helpers, the turn running, their clocks against `now`. */
export function helpersThread(now: number): ViewEntry[] {
  const started = now - 70_000;
  return [
    userMessage(2, 1, "Which forum: District Consumer Commission, Insurance Ombudsman, or both?"),
    agentCall(10, 50, "in_progress", "CPA 2019 forum and limitation"),
    agentCall(11, 51, "completed", "Ombudsman Rules and IRDAI health rules"),
    helper(12, 1, {
      call: callId(50),
      name: "researcher",
      model: "claude-haiku-5-5",
      label: "CPA 2019 forum and limitation",
      task: {
        inline:
          "Find the forum and limitation under the Consumer Protection Act 2019 for a repudiated claim.",
      },
      started_at: started,
    }),
    helper(13, 2, {
      call: callId(51),
      name: "researcher",
      model: "claude-haiku-5-5",
      label: "Ombudsman Rules and IRDAI health rules",
      task: {
        inline:
          "Read the Insurance Ombudsman Rules 2017 and the IRDAI health rules on repudiation.",
      },
      started_at: started,
      outcome: "done",
      finished_at: now - 20_000,
      summary: {
        inline:
          "The Insurance Ombudsman hears a repudiated claim up to ₹50 lakh, within a year of the insurer's final " +
          "reply, and only after a grievance to the insurer.\n\nRule 14 sets out the grounds.",
      },
    }),
    helperStep(14, 60, 1, "completed", "/matter/Policy wording.pdf"),
    helperText(15, 1, 1, "The policy's forum clause names the District Commission. "),
    fetchStep(16, 61, 1, "indiacode.nic.in", false),
    fetchStep(17, 63, 1, "cioins.co.in", true),
    fetchStep(18, 64, 1, "cioins.co.in", true),
    helperStep(19, 62, 1, "in_progress", "browser: agent_browser_tools_profiles", "other"),
    fetchStep(20, 65, 2, "policyholder.gov.in", false),
    helperText(21, 2, 2, "Rule 14 of the Ombudsman Rules sets out the grounds."),
  ];
}
