// The suggested tools and skills as cards (Settings › Tools' Suggested, Settings › Skills' Suggested, Skills and
// connectors, and first start's step): the cards in groups, one
// a country (suggested-order.ts orders them), each group under its country's name. A card says the tool's name and
// its maker, one plain line on what it covers, its cost as a quiet tag at its end, where the agent's questions go, and
// holds its one action (Add, or Clauseo's own card's) under the tag. What opens under a card once its action is
// pressed (a key field, a refusal's line) comes as its children. Presentational: every word and every action comes
// from the caller, so a card has no state of its own and starts nothing.
import { Children, useId, type ReactNode } from "react";
import { Heading } from "./heading.tsx";
import { Say } from "./say.tsx";

/** The cards in their groups, each under its country's name. */
export function SuggestedTools({
  groups,
  testId = "suggested-tools",
}: {
  /** The groups in order: a key, the country's name ("India", or "Any country"), and its cards. */
  groups: readonly { key: string; title: string; cards: ReactNode }[];
  testId?: string;
}) {
  return (
    <div className="sg-tools" data-testid={testId}>
      {groups.map((g) => (
        <Region key={g.key} id={g.key} title={g.title}>
          {g.cards}
        </Region>
      ))}
    </div>
  );
}

function Region({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const head = useId();
  return (
    <section className="sg-region" aria-labelledby={head} data-region={id}>
      <Heading level={4} id={head} className="sg-region-title">
        <Say>{title}</Say>
      </Heading>
      <ul className="sg-cards">{children}</ul>
    </section>
  );
}

/** One tool's card. */
export function SuggestedToolCard({
  id,
  name,
  properName = true,
  maker,
  covers,
  cost,
  sends,
  credit,
  status,
  action,
  children,
}: {
  /** The tool, for tests and the copy review (`data-suggested`). */
  id: string;
  name: string;
  /** Whether the name is a proper name, kept in Latin script in every language (CourtListener); false for words the
   * language says (Clauseo's "Indian case law, by Clauseo"). */
  properName?: boolean;
  /** The maker as it writes its name; none where the name says it. */
  maker?: string;
  /** One plain line on what it covers. */
  covers?: string;
  /** Its cost, as a quiet tag: "Free", "Free to start, then paid". */
  cost: string;
  /** Where what the agent asks it goes. */
  sends: string;
  /** Optional: the credit its source asks for ("Powered by Indian Kanoon"). */
  credit?: string;
  /** Optional: where the tool stands now ("10,000 credits left"). */
  status?: string;
  /** Its one action, at the card's end. */
  action?: ReactNode;
  /** What opens under the card: a key field, a refusal's line. */
  children?: ReactNode;
}) {
  return (
    <li className="sg-card" data-testid="suggested-card" data-suggested={id}>
      <div className="sg-card-words">
        <p className="sg-card-name" {...(properName ? { lang: "en" } : {})}>
          {properName ? <bdi>{name}</bdi> : <Say>{name}</Say>}
        </p>
        {maker !== undefined && (
          <p className="sg-card-maker" lang="en">
            <bdi>{maker}</bdi>
          </p>
        )}
        {covers !== undefined && (
          <p className="sg-card-covers">
            <Say>{covers}</Say>
          </p>
        )}
        {status !== undefined && (
          <p className="sg-card-status" data-testid="suggested-status">
            <Say>{status}</Say>
          </p>
        )}
        <p className="sg-card-sends">
          <Say>{sends}</Say>
        </p>
        {credit !== undefined && (
          <p className="sg-card-credit" data-testid="suggested-credit">
            <Say>{credit}</Say>
          </p>
        )}
      </div>
      <div className="sg-card-side">
        <span className="sg-card-cost" data-testid="suggested-cost">
          <Say>{cost}</Say>
        </span>
        {action}
      </div>
      {Children.toArray(children).length > 0 && <div className="sg-card-more">{children}</div>}
    </li>
  );
}

/** One suggested skill's card, in a suggested tool's form: its name over who wrote it, one plain line on what it does,
 * the kind of work as the quiet tag at its end over its one action (Add…, or Added with Undo once added), and under it
 * what its action opened (a refusal's line). */
export function SuggestedSkillCard({
  id,
  name,
  by,
  does,
  area,
  action,
  children,
}: {
  /** The skill, for tests and the copy review (`data-suggested-skill`). */
  id: string;
  name: string;
  /** Who wrote it: "By Dharmabot AI". */
  by: string;
  does: string;
  /** The kind of work: "Criminal". */
  area: string;
  action: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="sg-card" data-testid="suggested-skill-card" data-suggested-skill={id}>
      <div className="sg-card-words">
        <p className="sg-card-name">
          <Say>{name}</Say>
        </p>
        <p className="sg-card-maker">
          <Say>{by}</Say>
        </p>
        <p className="sg-card-covers">
          <Say>{does}</Say>
        </p>
      </div>
      <div className="sg-card-side">
        <span className="sg-card-cost" data-testid="suggested-skill-area">
          <Say>{area}</Say>
        </span>
        {action}
      </div>
      {Children.toArray(children).length > 0 && <div className="sg-card-more">{children}</div>}
    </li>
  );
}
