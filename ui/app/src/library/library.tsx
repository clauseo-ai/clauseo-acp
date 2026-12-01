// Skills and connectors, the rail's place in the room's centre (24 Nov round, library L1 and L2):
// the two parts as tabs, the lens whose switches the rows show (the matter open last, or every
// matter), the part's list, and the panel beside it, which explains the part until an item is
// picked and then shows that item. The list comes through addons-source.ts alone, read again each
// time the place opens; the changes go through addon-acts.ts, and a refusal says one line above the
// list. Add a skill (RC A1, add-skill.tsx) opens in the panel from the head's button on Skills, and
// the list is read again after Add. Under the lawyer's own skills the list shows the suggested skills
// (suggested-section.tsx), and the panel's explainer has See suggested skills, which brings them into view. Add a skill
// offers three ways: the skills Clauseo suggests (suggested-skill-cards.tsx), the
// lawyer's own (write-skill.tsx, which a written skill's Edit opens too), and a link or a file. Adding a connector comes
// later (L4); Clauseo Case Law's Add
// opens today's flow, Settings at Connectors. Above the lawyer's own connectors the list shows the suggested tools
// (suggested-tools-section.tsx), each added from its card as first start adds it.
import "./library.css";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { lb } from "@clauseo/components/lib/words-library.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tabs, TabsList, TabsPanel } from "@clauseo/components/ui/tabs.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { quietly } from "../room/open.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import { useKeychain } from "../room/first-run/keychain-state.ts";
import type { AgentKind, MatterId } from "../transport/protocol.ts";
import type { SuggestedSkill } from "../transport/bindings.ts";
import { switchActs, useAddonActs } from "./addon-acts.ts";
import { useAddons, type AddonsSource } from "./addons-source.ts";
import { AddSkillPanel } from "./add-skill.tsx";
import { guessRegion } from "@clauseo/components/clauseo/suggested-order.ts";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import type { AddonView } from "./addons.ts";
import { SuggestedSkillCards } from "./suggested-skill-cards.tsx";
import { addedFromAddons, useSuggestedSkills } from "./suggested-skills.ts";
import { SuggestedSection } from "./suggested-section.tsx";
import { SuggestedToolsSection } from "./suggested-tools-section.tsx";
import { WriteSkill } from "./write-skill.tsx";
import { useAssistant } from "./assistant.ts";
import { useHereOn } from "./here-read.ts";
import type { CaseLawActs } from "./case-law.tsx";
import { Explainer, ItemDetail } from "./detail.tsx";
import { PartList } from "./list.tsx";
import { inPart, type Part } from "./model.ts";
import type { Lens } from "./scope-model.ts";
import { LensSwitch, RefusalLine, RemoveConfirm } from "./switches.tsx";
import type { LibraryStart } from "./open-library.ts";

export type { LibraryStart } from "./open-library.ts";

const PARTS: readonly Part[] = ["skills", "connectors"];

export function Library({
  transport,
  source,
  names,
  plan,
  start,
  here = null,
}: {
  transport: HostTransport;
  source: AddonsSource;
  /** The matters' names by id, for "Only Sharma v. State of Delhi". */
  names: ReadonlyMap<MatterId, string>;
  /** The kind of plan the room's new conversations run: names the assistant until a sign-in state
   * is heard. */
  plan: AgentKind | undefined;
  /** Where the place opens: a part, and an item picked (the home card's "More about it"). */
  start?: LibraryStart | undefined;
  /** The matter open last: the lens's first choice; null with none open. */
  here?: MatterId | null;
}) {
  const { lang } = useDisplay();
  const [part, setPart] = useState<Part>(start?.part ?? "skills");
  const [selected, setSelected] = useState<string | null>(start?.selected ?? null);
  const { items: listed, caseLaw: facts } = useAddons(source);
  const known = here !== null && names.has(here) ? here : null;
  const matterRead = useHereOn(transport, known, listed);
  const changes = useAddonActs(transport, matterRead.items);
  const items = changes.items;
  const [lens, setLens] = useState<Lens>(known === null ? "all" : { matter: known });
  const [removing, setRemoving] = useState<string | null>(null);
  // a written skill's Edit: its form, over the place
  const [editing, setEditing] = useState<AddonView | null>(null);
  // Add a skill in the panel, until a row is picked or the head's button pressed again
  const [adding, setAdding] = useState(false);
  const acts = switchActs(transport, lens, names, known, changes);
  const removed = items?.find((a) => a.id === removing && a.source === "added") ?? null;
  useEffect(() => source.read(), [source]);
  const assistant = useAssistant(transport, plan);
  const keychain = useKeychain(transport);
  const caseLaw = useMemo<CaseLawActs>(() => {
    const payUrl = facts.out?.payUrl ?? null;
    return {
      facts,
      openConnectors: source.openConnectors,
      recheck: source.recheck,
      addCredits:
        payUrl === null
          ? source.openConnectors
          : () => void quietly("open_pay_link", transport.openExternal(payUrl, undefined, true)),
      keychain,
    };
  }, [facts, source, transport, keychain]);
  // the rail's row that opened the place may fold away under the focus: the chosen tab takes it
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    place.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, []);
  // after Remove the item and its Remove go: focus goes to the chosen tab, not the page
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current || removed !== null) return;
    refocus.current = false;
    place.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [removed]);
  const picked = items?.find((a) => a.id === selected && inPart(part, a)) ?? null;
  const suggested = useSuggestedSkills(transport);
  const knownName = known === null ? undefined : names.get(known);
  const matter = known === null || knownName === undefined ? null : { id: known, name: knownName };
  // the suggested skills' heading: the panel's See suggested skills scrolls the list to it and focuses it
  const suggestedHead = useRef<HTMLHeadingElement>(null);
  const showSuggested = () => {
    const at = suggestedHead.current;
    if (at === null) return;
    const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true;
    at.scrollIntoView?.({ block: "start", behavior: still ? "auto" : "smooth" });
    at.focus({ preventScroll: true });
  };
  const hasSuggested = suggested !== null && suggested.length > 0 && items !== null;
  return (
    <div className="lib-place" data-testid="library" ref={place}>
      <Tabs
        value={part}
        onValueChange={(v) => {
          setPart(v as Part);
          setSelected(null);
          setAdding(false);
        }}
        className="lib-tabs"
      >
        <div className="lib-head">
          <TabsList
            label={lb(lang, "Skills and connectors")}
            tabs={[
              { value: "skills", label: lb(lang, "Skills") },
              { value: "connectors", label: lb(lang, "Connectors") },
            ]}
          />
          <LensSwitch here={known} names={names} lens={lens} onLens={setLens} />
          {part === "skills" && (
            <Button
              kind="tone"
              size="small"
              className="lib-add"
              data-testid="library-add-skill"
              aria-expanded={adding}
              onClick={() => {
                setAdding(!adding);
                setSelected(null);
              }}
            >
              {lb(lang, "Add a skill")}
            </Button>
          )}
        </div>
        {PARTS.map((p) => (
          <TabsPanel key={p} value={p} className="lib-split">
            {p === part && (
              <>
                <div className="lib-list">
                  <RefusalLine refusal={changes.refusal} />
                  {matterRead.unread && known !== null && (
                    <p className="lib-unread text-small text-muted" data-testid="library-unread">
                      {lb(
                        lang,
                        "Clauseo couldn't check what {matter} gets just now. The switches show how each is set.",
                        { matter: names.get(known) ?? "" },
                      )}
                    </p>
                  )}
                  <PartList
                    part={part}
                    items={items}
                    names={names}
                    selected={picked?.id ?? null}
                    onSelect={(id) => {
                      setAdding(false);
                      setSelected(selected === id ? null : id);
                    }}
                    caseLaw={caseLaw}
                    acts={acts}
                    after={
                      hasSuggested && (
                        <SuggestedSection
                          transport={transport}
                          list={suggested}
                          items={items}
                          matter={matter}
                          headRef={suggestedHead}
                          onChanged={() => source.read()}
                        />
                      )
                    }
                    suggestedTools={
                      <SuggestedToolsSection
                        transport={transport}
                        onChanged={() => source.read()}
                      />
                    }
                  />
                </div>
                <aside className="lib-side" data-testid="library-side">
                  {adding && p === "skills" ? (
                    <AddSkill
                      transport={transport}
                      known={known}
                      names={names}
                      lens={lens}
                      items={items}
                      suggested={suggested}
                      onChanged={() => source.read()}
                      onAdded={() => {
                        setAdding(false);
                        source.read();
                      }}
                      onClose={() => {
                        setAdding(false);
                        place.current
                          ?.querySelector<HTMLElement>('[data-testid="library-add-skill"]')
                          ?.focus();
                      }}
                    />
                  ) : picked === null ? (
                    <Explainer
                      part={part}
                      who={assistant.who}
                      lens={lens}
                      names={names}
                      onSuggested={hasSuggested ? showSuggested : null}
                    />
                  ) : (
                    <ItemDetail
                      a={picked}
                      names={names}
                      assistant={assistant}
                      caseLaw={caseLaw}
                      acts={acts}
                      onRemove={() => setRemoving(picked.id)}
                      onEdit={() => setEditing(picked)}
                    />
                  )}
                </aside>
              </>
            )}
          </TabsPanel>
        ))}
      </Tabs>
      {editing !== null && (
        <WriteSkill
          transport={transport}
          start={{ k: "edit", id: editing.id, name: editing.name }}
          matter={null}
          onClose={() => setEditing(null)}
          onSaved={() => source.read()}
        />
      )}
      {removed !== null && (
        <RemoveConfirm
          a={removed}
          busy={changes.busy(removed)}
          onClose={() => setRemoving(null)}
          onRemove={() => {
            // while a change to it is with the host the question stays, Remove waiting
            if (!changes.send(removed, [{ remove_addon: { kind: removed.kind, id: removed.id } }]))
              return;
            setRemoving(null);
            refocus.current = true;
          }}
        />
      )}
    </div>
  );
}

/** The panel's Add a skill: what a skill is, then its three ways: the skills Clauseo suggests, the lawyer's own, and a
 * link or a file; each with the matter open last to put a skill in alone and the lens's matter, if any, as where it
 * starts. A suggested skill added keeps the panel open (its card says Added, with Undo); a link's skills close it. */
function AddSkill({
  transport,
  known,
  names,
  lens,
  items,
  suggested,
  onChanged,
  onAdded,
  onClose,
}: {
  transport: HostTransport;
  known: MatterId | null;
  names: ReadonlyMap<MatterId, string>;
  lens: Lens;
  items: readonly AddonView[] | null;
  /** The host's suggested skills, read once by the place; null until in. */
  suggested: readonly SuggestedSkill[] | null;
  /** A suggested skill added or undone: the list read again, the panel kept. */
  onChanged: () => void;
  onAdded: () => void;
  onClose: () => void;
}) {
  const { lang } = useDisplay();
  const name = known === null ? undefined : names.get(known);
  const matter = known === null || name === undefined ? null : { id: known, name };
  const [region] = useState(guessRegion);
  const [writing, setWriting] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <div className="lib-explain" data-testid="library-add">
      <h3 className="lib-explain-head">{lb(lang, "Add a skill")}</h3>
      <p>
        <Say>
          {sk(
            lang,
            "A skill is a saved way of doing a task. Clauseo follows it every time that task comes up.",
          )}
        </Say>
      </p>
      {suggested !== null && suggested.length > 0 && (
        <section className="lib-add-part" data-testid="library-add-suggested">
          <h4 className="lib-detail-label">{sk(lang, "Suggested skills")}</h4>
          <SuggestedSkillCards
            transport={transport}
            list={suggested}
            added={addedFromAddons(items)}
            region={region}
            matter={matter}
            level={4}
            onChanged={onChanged}
          />
        </section>
      )}
      <section className="lib-add-part" data-testid="library-add-write">
        <h4 className="lib-detail-label">{sk(lang, "Write a skill")}</h4>
        <p>
          <Say>
            {sk(lang, "Or ask Clauseo in a conversation: turn what we just did into a skill.")}
          </Say>
        </p>
        <span>
          <Button
            kind="tone"
            size="small"
            data-testid="library-write-skill"
            onClick={() => {
              setSaved(null);
              setWriting(true);
            }}
          >
            {sk(lang, "Write a skill")}
          </Button>
        </span>
        {saved !== null && (
          <p role="status" data-testid="library-skill-saved">
            <Say>
              {sk(lang, "Saved. Clauseo follows {name} from your next message.", { name: saved })}
            </Say>
          </p>
        )}
      </section>
      <section className="lib-add-part" data-testid="library-add-link">
        <h4 className="lib-detail-label">{sk(lang, "From a link or a file")}</h4>
        <AddSkillPanel
          transport={transport}
          matter={matter}
          scope0={lens === "all" || name === undefined ? "all" : { matter: lens.matter }}
          onAdded={onAdded}
          onClose={onClose}
        />
      </section>
      {writing && (
        <WriteSkill
          transport={transport}
          start={{ k: "new" }}
          matter={matter}
          onClose={() => setWriting(false)}
          onSaved={(saidName) => {
            setSaved(saidName);
            onChanged();
          }}
        />
      )}
    </div>
  );
}
