// Suggested skills and the skills a lawyer writes (UC-1900 to UC-1973, UC-skills-suggested-and-written.json; the
// draft card's one-press save, UC-1974 to UC-1976, UC-skill-writer.json; its fold and the way to it saved, UC-1890 and
// UC-1891, UC-skill-card-polish.json): the suggested skills' cards and their
// question, the write-a-skill form, a draft the agent showed in a conversation, first start's Skills and tools step and
// Skills and connectors' Add a skill. The parts are drawn over a fake host that answers the skills' queries
// (library/suggested-skills-fake.ts) and keeps what was added, each state reached by the presses a lawyer would make.
// Hindi later, but for UC-1974 and UC-1975's provisional Hindi.
import { FirstExtrasStep } from "@clauseo/components/clauseo/first-launch/first-extras.tsx";
import { fl, type FirstLaunchKey } from "@clauseo/components/lib/words-first-launch.ts";
import { sk, type SkillsKey } from "@clauseo/components/lib/words-skills.ts";
import { th, type ThreadKey } from "@clauseo/components/lib/words-thread.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OpenLibraryContext } from "../../library/open-library.ts";
import { SkillDraft } from "../../library/skill-draft.tsx";
import { SuggestedSkillCards } from "../../library/suggested-skill-cards.tsx";
import { SUGGESTED, suggestedAnswer, WRITTEN } from "../../library/suggested-skills-fake.ts";
import { WriteSkill, type WriteStart } from "../../library/write-skill.tsx";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { WrittenSkill } from "../../transport/bindings.ts";
import type { CommandOutcome } from "../../transport/protocol.ts";
import type { Entry } from "../entry.ts";
import { libraryHost } from "../library-host.ts";
import { RoomClicking } from "../states.tsx";
import { SkillsOver } from "../../settings/sections/skills-probe.tsx";
import { WELCOME } from "../registry-ud1.tsx";
import { render as scene } from "../registry-ud1-scene.tsx";
import type { WordsRef } from "../words.ts";

const words = <K extends string>(
  file: string,
  of: ((lang: "en" | "hi", key: K) => string) & { hi: Readonly<Record<K, string | null>> },
  key: K,
): WordsRef => ({ file, key, text: (lang) => of(lang, key), later: of.hi[key] === null });

const skillsWords = (key: SkillsKey) => words("lib/words-skills.ts", sk, key);
const threadW = (key: ThreadKey) => words("lib/words-thread.ts", th, key);
const firstW = (key: FirstLaunchKey) => words("lib/words-first-launch.ts", fl, key);

/** A fake host for the skills' parts: their queries answered, an add or a removal kept; with `refuse`, the preview
 * or the add refused. */
function skillsHost(refuse?: "preview" | "add"): FakeTransport {
  let added = false;
  return new FakeTransport({
    query: async (query) => {
      if (refuse === "preview" && typeof query === "object" && "preview_skill" in query)
        throw { code: "skill.invalid", message: "refused", retryable: false };
      const answer = suggestedAnswer(query);
      if (answer !== null) return answer;
      if (typeof query === "object" && "list_addons" in query)
        return {
          addons: {
            items: added
              ? [
                  {
                    kind: "skill",
                    id: "bail-application",
                    name: "bail-application",
                    description: "",
                    source: "added",
                    from: { kind: "suggested", text: "bail_application_in" },
                    scope: "all",
                    on: true,
                    status: "ready",
                    can_remove: true,
                    locked: false,
                  },
                ]
              : [],
          },
        };
      throw { code: "internal", message: "not answered", retryable: false };
    },
    dispatch: async (envelope): Promise<CommandOutcome> => {
      const c = envelope.command;
      if (c.add_skills !== undefined && refuse === "add")
        throw { code: "skill.invalid", message: "refused", retryable: false };
      if (c.add_skills !== undefined) added = true;
      if (c.remove_addon !== undefined) added = false;
      if (c.save_skill !== undefined && c.save_skill.skill.steps.includes("refuse"))
        throw { code: "skill.invalid", message: "refused", retryable: false };
      return "done";
    },
  });
}

/** `children`, then `clicks` (CSS selectors, in order) pressed once each shows, as RoomClicking presses the room's. */
function Clicking({ clicks, children }: { clicks: readonly string[]; children: ReactNode }) {
  const done = useRef(0);
  useEffect(() => {
    const tap = () => {
      const selector = clicks[done.current];
      if (selector === undefined) return;
      const target = document.querySelector<HTMLElement>(selector);
      if (target === null || (target as HTMLButtonElement).disabled) return;
      done.current += 1;
      target.click();
    };
    const tick = setInterval(tap, 100);
    tap();
    return () => clearInterval(tick);
  }, [clicks]);
  return children;
}

/** The suggested skills' cards, India's first, over the skills' host, its list read again after a change. */
function Cards({
  firstStart = false,
  refuse,
  bare = false,
}: {
  firstStart?: boolean;
  refuse?: "preview" | "add";
  /** In a screen of its own (first start's step): no frame of the review's own around it. */
  bare?: boolean;
}) {
  const [transport] = useState(() => skillsHost(refuse));
  const [added, setAdded] = useState<ReadonlyMap<"bail_application_in", string>>(new Map());
  const read = () =>
    void transport
      .query({ list_addons: {} })
      .then((a) =>
        setAdded(
          (a.addons?.items.length ?? 0) > 0
            ? new Map([["bail_application_in", "bail-application"]])
            : new Map(),
        ),
      );
  const cards = (
    <SuggestedSkillCards
      transport={transport}
      list={SUGGESTED}
      added={added}
      region="india"
      firstStart={firstStart}
      onChanged={read}
    />
  );
  return bare ? cards : <div style={{ padding: 24, maxWidth: 720 }}>{cards}</div>;
}

const BAIL_ADD =
  '[data-suggested-skill="bail_application_in"] [data-testid="suggested-skill-add-open"]';
const CONFIRM = '[data-testid="suggested-skill-confirm"]';
const READ = '[data-testid="suggested-skill-read"]';

const cards = () => <Cards />;
const asking = () => (
  <Clicking clicks={[BAIL_ADD]}>
    <Cards />
  </Clicking>
);
const reading = () => (
  <Clicking clicks={[BAIL_ADD, READ]}>
    <Cards />
  </Clicking>
);
const previewRefused = () => (
  <Clicking clicks={[BAIL_ADD]}>
    <Cards refuse="preview" />
  </Clicking>
);
const addRefused = () => (
  <Clicking clicks={[BAIL_ADD, CONFIRM]}>
    <Cards refuse="add" />
  </Clicking>
);
const added = () => (
  <Clicking clicks={[BAIL_ADD, CONFIRM]}>
    <Cards />
  </Clicking>
);

/** The write-a-skill form from `start`, over the skills' host, Save pressed `save` times. */
function Form({ start, steps }: { start: WriteStart; steps?: string }) {
  const [transport] = useState(() => skillsHost());
  return (
    <WriteSkill
      transport={transport}
      start={
        steps === undefined || start.k !== "draft"
          ? start
          : { k: "draft", draft: { ...start.draft, steps } }
      }
      matter={null}
      onClose={() => {}}
      onSaved={() => {}}
    />
  );
}

const SAVE = '[data-testid="write-skill-save"]';
const writing = () => <Form start={{ k: "new" }} />;
const blank = () => (
  <Clicking clicks={[SAVE]}>
    <Form start={{ k: "new" }} />
  </Clicking>
);
const marker = () => (
  <Clicking clicks={[SAVE]}>
    <Form start={{ k: "draft", draft: { ...WRITTEN, steps: "Run !`date` first." } }} />
  </Clicking>
);
const refused = () => (
  <Clicking clicks={[SAVE]}>
    <Form start={{ k: "draft", draft: { ...WRITTEN, steps: "refuse" } }} />
  </Clicking>
);
const fromDraft = () => <Form start={{ k: "draft", draft: WRITTEN }} />;
const editing = () => (
  <Form start={{ k: "edit", id: "reply-to-a-cheque-bounce", name: WRITTEN.name }} />
);

/** A long draft, as the skill writer answers a Section 138 notice: ten steps, the card folds after six. */
const LONG: WrittenSkill = {
  name: "Draft a Section 138 cheque dishonour notice",
  when: "When a payee or holder in due course asks for a statutory demand notice after a cheque is returned unpaid under the Negotiable Instruments Act, 1881.",
  steps: [
    "1. Read the cheque, the return memo and the instructions, and list each cheque with its number, date, amount and bank.",
    "2. Check the cheque was presented within its validity and returned for a reason Section 138 covers.",
    "3. Calculate the 30-day window from the date the client learnt of the return, and note the last day to issue.",
    "4. Identify the drawer and every person responsible for a company drawer under Section 141.",
    "5. Record the legally enforceable debt the cheque was given for, with the documents that show it.",
    "6. Draft the notice on the firm's template: the facts, the dishonour, and the demand for the cheque amount alone.",
    "7. Give 15 days from receipt to pay, and say the complaint follows if the amount is not paid.",
    "8. Keep any other sum, interest or cost out of the demand, and note it separately for the advocate.",
    "9. Plan service by registered post with acknowledgement and by speed post, with any email or courier as well.\nNote each address from the cheque, the agreement and the records.",
    "10. Hand over a clean draft for the advocate's signature and a note of the date calculations.",
  ].join("\n"),
};

/** The card of a skill the agent drafted, in an answer's column: ready, or `long` (folded, then `unfolded`), or
 * `streaming` (the long draft's first steps come), or `saved`, inside a room that can open Skills and connectors. */
function Draft({
  saved = false,
  long = false,
  unfolded = false,
  streaming = false,
}: {
  saved?: boolean;
  long?: boolean;
  unfolded?: boolean;
  streaming?: boolean;
}) {
  const [transport] = useState(() => skillsHost());
  const draft = long || streaming ? LONG : WRITTEN;
  const clicks = [
    ...(unfolded ? ['[data-testid="skill-draft-fold"]'] : []),
    ...(saved ? ['[data-testid="skill-draft-save"]'] : []),
  ];
  return (
    <div style={{ padding: 24, maxWidth: 640 }}>
      <OpenLibraryContext value={() => {}}>
        <Clicking clicks={clicks}>
          {streaming ? (
            <SkillDraft
              transport={transport}
              draft={null}
              name={draft.name}
              soFar={{ when: draft.when, steps: draft.steps.split("\n").slice(0, 3).join("\n") }}
            />
          ) : (
            <SkillDraft transport={transport} draft={draft} name={draft.name} />
          )}
        </Clicking>
      </OpenLibraryContext>
    </div>
  );
}

/** First start's Skills and tools step, its skills' cards over the skills' host. */
function Extras() {
  return (
    <div className="fl-screen fs-shell">
      <FirstExtrasStep
        skills={<Cards firstStart />}
        tools={null}
        onContinue={() => {}}
        onBack={() => {}}
      />
    </div>
  );
}

/** Skills and connectors' Add a skill, Sharma opened first, then `clicks`. */
const library =
  (...clicks: string[]) =>
  () => (
    <RoomClicking
      host={() => libraryHost({})}
      clicks={[
        ".room-matters .room-matter-row",
        '[data-testid="library-entry"]',
        '[data-testid="library-add-skill"]',
        ...clicks,
      ]}
    />
  );
const addPanel = library();
/** Settings › Skills with a skill the lawyer wrote and a suggested one added. */
const settingsOwn = (lang: "en" | "hi") => <SkillsOver page="own" lang={lang} />;

const e = (id: string, ref: WordsRef, screen: string, render: Entry["render"]): Entry => ({
  id,
  words: ref,
  screen,
  render,
});
const card = (id: string, key: SkillsKey) =>
  e(id, skillsWords(key), "skills/suggested-cards", cards);
const ask = (id: string, key: SkillsKey) => e(id, skillsWords(key), "skills/suggested-ask", asking);
const form = (id: string, key: SkillsKey, render: Entry["render"] = writing) =>
  e(id, skillsWords(key), "skills/write", render);

const UC_SKILLS_SUGGESTED: Entry[] = [
  e("UC-1900", skillsWords("Suggested skills"), "room/library", addPanel),
  e(
    "UC-1901",
    skillsWords(
      "Skills Clauseo suggests for your practice, each written by a lawyer or a legal team and shared for anyone to use.",
    ),
    "settings/skills",
    settingsOwn,
  ),
  e(
    "UC-1902",
    skillsWords(
      "A skill is a saved way of doing a task. Clauseo follows it every time that task comes up.",
    ),
    "room/library",
    addPanel,
  ),
  card("UC-1903", "By {author}"),
  card("UC-1904", "Legal notice"),
  card(
    "UC-1905",
    "Drafts a legal notice, or a reply to one, with the facts, the demand and what not to admit.",
  ),
  card("UC-1906", "Bail application"),
  card(
    "UC-1907",
    "Drafts a bail or anticipatory bail application under the BNSS, checking first whether default bail is due.",
  ),
  card("UC-1908", "List of dates"),
  card(
    "UC-1909",
    "Builds the list of dates and events for a filing from the documents, with the source of every date.",
  ),
  card("UC-1910", "Cheque bounce case"),
  card(
    "UC-1911",
    "Takes a bounced cheque from the demand notice to the section 138 complaint, with every deadline.",
  ),
  card("UC-1912", "Written statement"),
  card(
    "UC-1913",
    "Drafts a written statement that answers each paragraph of the plaint, and flags the time to file.",
  ),
  card("UC-1914", "NDA review"),
  card(
    "UC-1915",
    "Rates an incoming NDA as sign, negotiate or escalate under Indian law, with a fix for each problem.",
  ),
  card("UC-1916", "Check before filing"),
  card(
    "UC-1917",
    "Checks every case, section and quotation in a draft against its source, and lists what is still unchecked.",
  ),
  card("UC-1918", "Contract review"),
  card(
    "UC-1919",
    "Reviews a contract clause by clause against your standard positions, with redlines and fallbacks.",
  ),
  card("UC-1920", "Settlement agreement review"),
  card(
    "UC-1921",
    "Reviews an employment settlement agreement, and flags the conditions that make it binding.",
  ),
  card("UC-1922", "Litigation"),
  card("UC-1923", "Civil"),
  card("UC-1924", "Criminal"),
  card("UC-1925", "Contracts"),
  card("UC-1926", "Employment"),
  card("UC-1927", "Add…"),
  e("UC-1928", skillsWords("Undo"), "skills/suggested-cards", added),
  ask("UC-1929", "Add {name}?"),
  ask("UC-1930", "What it does"),
  ask("UC-1931", "Clauseo follows it whenever you ask for this kind of work."),
  ask("UC-1932", "Where it comes from"),
  ask(
    "UC-1933",
    "{author} wrote it and shared it under the {licence} licence. Clauseo read all of it on {date}, and changed only what it needs to work here. It runs no programs.",
  ),
  ask("UC-1934", "See where it was published"),
  ask("UC-1935", "Use it in"),
  ask("UC-1936", "Read the whole skill"),
  ask("UC-1937", "You can turn it off or remove it at any time."),
  ask("UC-1938", "Add skill"),
  e("UC-1939", skillsWords("Getting the skill ready…"), "skills/suggested-ask", asking),
  e(
    "UC-1940",
    skillsWords("Clauseo couldn't get this skill ready."),
    "skills/suggested-ask",
    previewRefused,
  ),
  e(
    "UC-1941",
    skillsWords("Clauseo couldn't add this skill. Your skills are as they were."),
    "skills/suggested-ask",
    addRefused,
  ),
  e("UC-1942", skillsWords("Suggested by Clauseo"), "settings/skills", settingsOwn),
  e("UC-1943", skillsWords("Written by you"), "settings/skills", settingsOwn),
  e("UC-1944", skillsWords("Edit"), "settings/skills", settingsOwn),
  form("UC-1945", "Write a skill"),
  form("UC-1946", "Save as a skill", fromDraft),
  form("UC-1947", "Edit {name}", editing),
  form("UC-1948", "Name"),
  form("UC-1949", "A name you'll know it by, such as Reply to a cheque-bounce notice."),
  form("UC-1950", "When should Clauseo use it?"),
  form("UC-1951", "The kind of task it is for, so Clauseo knows when it applies."),
  form("UC-1952", "What should Clauseo do?"),
  form(
    "UC-1953",
    "The steps, in order, as you would brief a junior: what to read, what to check, what to produce.",
  ),
  form("UC-1954", "Nothing is saved until you press Save skill."),
  form("UC-1955", "Save skill"),
  form("UC-1956", "Fill in all three parts to save the skill.", blank),
  form("UC-1957", "Clauseo can't save a skill that holds !` . Take it out and save again.", marker),
  form("UC-1958", "Clauseo couldn't save the skill. Your skills are as they were.", refused),
  form("UC-1959", "Saved. Clauseo follows {name} from your next message."),
  form("UC-1960", "Or ask Clauseo in a conversation: turn what we just did into a skill."),
  e("UC-1961", skillsWords("From a link or a file"), "room/library", addPanel),
  // UC-1962 and UC-1963 (the card's old head, and Review and save…), and UC-1965 and UC-1966 (an answer's Save as a
  // skill, and the message it sent), retired in run 4: the card saves in one press (UC-1974 to UC-1976)
  e("UC-1964", threadW("Saved as a skill"), "room/thread", () => <Draft saved />),
  e("UC-1967", skillsWords("Add skills and tools for your work"), "first-launch/steps", () => (
    <Extras />
  )),
  e(
    "UC-1968",
    skillsWords("Both are optional. Add any now, or later."),
    "first-launch/steps",
    () => <Extras />,
  ),
  e("UC-1969", skillsWords("Tools"), "first-launch/steps", () => <Extras />),
  e(
    "UC-1970",
    skillsWords("A tool lets Clauseo look things up for you, such as case law."),
    "first-launch/steps",
    () => <Extras />,
  ),
  e(
    "UC-1971",
    skillsWords(
      "You can add more, write your own, or remove these at any time in Skills and connectors, at the foot of the list on the left.",
    ),
    "first-launch/steps",
    () => <Extras />,
  ),
  e(
    "UC-1972",
    firstW("Back to skills and tools"),
    "first-launch/steps",
    scene({ ...WELCOME, step: "matter", scratch: true }),
  ),
  e("UC-1973", skillsWords("Read the whole skill"), "skills/suggested-ask", reading),
  e("UC-1974", threadW("A new skill, ready to save"), "room/thread", () => <Draft streaming />),
  e("UC-1975", threadW("Edit…"), "room/thread", () => <Draft />),
  e("UC-1976", skillsWords("Save skill"), "room/thread", () => <Draft />),
  e("UC-1890", skillsWords("Show all {count} steps"), "room/thread", () => <Draft long />),
  e("UC-1891", skillsWords("See it in Skills and connectors"), "room/thread", () => (
    <Draft saved long />
  )),
];

export default UC_SKILLS_SUGGESTED;
