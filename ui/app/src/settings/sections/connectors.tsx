// Clauseo connectors (U15; Settings › Connectors until it folded into Tools, UC-1600 on): Indian Kanoon's block by
// where it stands, from the window's connectors state (store/connectors.ts), then its recent spend, the lawyer's own
// switch in a group of its own, and what each search sends. Its own chunk, loaded when Tools opens its panel
// (mcp-tools-clauseo.tsx). Every button sends exactly one connector
// command through settings/connector-commands.ts, the settings window's own; Turn on and Turn off go through the
// display store's setTools as `set_tool_settings { connectors }`, and the shown switch always comes from
// ConnectorsState.available.
//
// The pay link opens after one press, with a guard (the brief's "Decided here"): "Continue to payment" sends
// `add_credits` and notes the pay_url it saw before and the press's time. When a new, different pay_url arrives while
// this same view is mounted, the packs not cancelled or changed, and within 30 s of the press, the section sends
// `open_pay_link` once; the times are compared as the state arrives, so no timer runs. Otherwise "Open the payment
// page" waits for a press, so the native confirm never comes up out of nowhere. After out of credit, "Add credits"
// makes a fresh link; with no packs, "Open the payment page" sends `open_pay_link` by the connector's id, and the host
// opens `OutOfCredit.pay_url` only if it is the connector's own pay-link form, behind the confirm (decision 0050).
//
// Out of credit by the one rule (store/case-law-credit.ts: the host says so, or the balance read is 0), the block says what the library and the composer say: "Not enough credits for a search. Add credits to keep
// searching." with the figure left, or at 0 "No credits. Add credits to search.", never "Ready to search." or "Running
// low", and Add credits leads as the primary button.
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { count, rupees } from "@clauseo/components/lib/money.ts";
import { cr } from "@clauseo/components/lib/words-connectors-room.ts";
import { cw, type ConnectorsKey } from "@clauseo/components/lib/words-connectors.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { settingLabel, settingNote } from "@clauseo/components/ui/recipes-controls.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { stamp } from "../../room/thread/clock.ts";
import { connectorsStoreOf, useCaseLawCredit } from "../../store/connectors.ts";
import { balanceQuestions } from "../../store/research-questions.ts";
import { useNow } from "../../store/limits.ts";
import type { Balance, ConnectorView } from "../../transport/protocol.ts";
import { sendConnector, type SettingsConnectorCommand } from "../connector-commands.ts";
import type { SectionContext } from "../sections.tsx";
import { kindOf, PAY_GUARD_MS, RECHARGE_LINE } from "./connectors-model.ts";
import { shownConnector } from "./connectors-note.ts";
import { KeyField } from "./connectors-key.tsx";
import { Packs } from "./connectors-packs.tsx";
import { Sends } from "./connectors-privacy.tsx";
import { Spend } from "./connectors-spend.tsx";
import { Group, PlateRow } from "./parts.tsx";
import { KeychainAllow } from "../../room/first-run/keychain-pointer.tsx";
import { pointsToKeychain, useKeychain } from "../../room/first-run/keychain-state.ts";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";

/** The block's local view: the status, the packs open, or the key field open. */
type View = "status" | "packs" | "key";

/** "Continue to payment": the pay link seen before, and when. */
type Press = { before: string | undefined; at: number };

/** A row of actions; the first leads. */
function Actions({ children }: { children: ReactNode }) {
  return <div className="set-cn-actions">{children}</div>;
}

/** The balance as the Plan and usage tile's numeral: "10,000" then "credits left", and under it what those credits are
 * worth, GST-inclusive, when the host sends the rupees ("Worth {rupees}.", U15-15), what they buy in the server's own
 * words ("Enough for {questions}.", UC-1467), and when the account was read ("As of {time}.", U15-76, the plan card's
 * clock form). Each line is left out when its field is absent. */
function BalanceTile({ lang, balance, low }: { lang: Lang; balance: Balance; low: boolean }) {
  const now = useNow();
  const numeral = count(balance.credits);
  const left = cw(lang, "{credits} credits left", { credits: numeral });
  const questions = balanceQuestions(balance);
  return (
    <div
      className="set-window-tile set-cn-balance"
      data-state={low ? "close" : "plenty"}
      data-testid="connectors-balance"
    >
      <p className="set-window-used" aria-label={left}>
        <span className="set-numeral">{numeral}</span>
        <span className="set-window-word">{say(left.replace(numeral, "").trim())}</span>
      </p>
      {balance.paise !== undefined && (
        <p className="set-note" data-testid="connectors-worth">
          {say(cw(lang, "Worth {rupees}.", { rupees: rupees(balance.paise) }))}
        </p>
      )}
      {questions !== null && (
        <p className="set-note" data-testid="connectors-questions">
          {say(cr(lang, "Enough for {questions}.", { questions }))}
        </p>
      )}
      {balance.as_of !== undefined && (
        <p className="set-note" data-testid="connectors-as-of">
          {say(cw(lang, "As of {time}.", { time: stamp(lang, balance.as_of, now) }))}
        </p>
      )}
    </div>
  );
}

export function Connectors({ ctx }: { ctx: SectionContext }) {
  const { lang } = useDisplay();
  const state = ctx.connectors;
  const c = shownConnector(state);
  if (c === undefined) return null;
  const added = c.status !== "not_added";
  return (
    <div className="set-connectors" data-testid="connectors-section">
      <Block ctx={ctx} c={c} lang={lang} />
      {state.available && c.recent_spend !== undefined && (
        <Spend spend={c.recent_spend} lang={lang} />
      )}
      {state.available && !state.locked && added && (
        <Group title={cw(lang, "On this computer")}>
          <PlateRow className="set-choice">
            <div className="set-choice-words" data-testid="connectors-switch">
              <p className={settingLabel}>{say(cw(lang, "Case-law searches"))}</p>
              <p className={settingNote}>
                {say(
                  cw(
                    lang,
                    "Turning off stops case-law searches on this computer. Your credits stay.",
                  ),
                )}
              </p>
            </div>
            <Button
              kind="quiet"
              size="small"
              className="flex-none"
              onClick={() => ctx.chooseTool("connectors", false)}
            >
              {cw(lang, "Turn off")}
            </Button>
          </PlateRow>
        </Group>
      )}
      <Sends lang={lang} limits={ctx.limits} />
    </div>
  );
}

function Block({ ctx, c, lang }: { ctx: SectionContext; c: ConnectorView; lang: Lang }) {
  const state = ctx.connectors;
  const { id } = c;
  const kind = kindOf(c.status);
  const credit = useCaseLawCredit(connectorsStoreOf(ctx.transport));
  const out = credit?.kind === "out" ? credit : null;
  const [view, setView] = useState<View>("status");
  // signed out may be only unreadable while the keychain row needs allowing: its Allow, never Sign in or a key
  const keychain = useKeychain(ctx.transport);
  const [chosen, setChosen] = useState("");
  const [waiting, setWaiting] = useState(false);
  // the pay link this view opened, by itself or by a press
  const [opened, setOpened] = useState<string | null>(null);
  const press = useRef<Press | null>(null);
  // the last command's refusal when the keychain is behind it (connector.keychain_refused): cleared by the next one
  const [refused, setRefused] = useState<string | null>(null);
  const sent = (command: SettingsConnectorCommand) => {
    setRefused(null);
    return sendConnector(ctx.transport, command).catch((error: unknown) => {
      const code = (error as { code?: string } | null)?.code;
      if (pointsToKeychain(code)) setRefused(code);
      throw error;
    });
  };
  const send = (command: SettingsConnectorCommand) => sent(command).catch(() => {});
  const w = (key: ConnectorsKey, slots?: Record<string, string>) => say(cw(lang, key, slots));
  const payUrl = c.pay_url;
  // a signed-in status on the firm's pasted key says so; an account's, or none from an older host, says Ready to search
  const signedInWords = (method: string | undefined) =>
    method === "api_key" ? w("Using your key.") : w("Ready to search.");
  // the last watched recharge's outcome: a quiet line while the wire says it (an unknown word shows nothing)
  const recharge = c.last_recharge === undefined ? undefined : RECHARGE_LINE[c.last_recharge];

  // a new pay link: open it once if this view's press asked for it under 30 s ago; else wait for a press
  useEffect(() => {
    const pressed = press.current;
    if (payUrl === undefined || pressed === null || payUrl === pressed.before) return;
    press.current = null;
    setWaiting(false);
    setView("status");
    if (Date.now() - pressed.at > PAY_GUARD_MS) return;
    setOpened(payUrl);
    void sendConnector(ctx.transport, { open_pay_link: { id } }).catch(() => {});
  }, [payUrl, id, ctx.transport]);

  const voidPress = () => {
    press.current = null;
    setWaiting(false);
  };
  const openPacks = () => {
    setChosen(c.packs[0]?.pack ?? "");
    voidPress();
    setView("packs");
  };
  const toContinue = () => {
    if (chosen === "") return;
    press.current = { before: payUrl, at: Date.now() };
    setWaiting(true);
    sendConnector(ctx.transport, { add_credits: { id, pack: chosen } }).catch(voidPress);
  };
  const openPay = () => {
    if (payUrl === undefined) return;
    setOpened(payUrl);
    void send({ open_pay_link: { id } });
  };

  const accountRow = (
    <>
      <Button kind="quiet" size="small" onClick={() => void send({ sign_out: { id } })}>
        {cw(lang, "Sign out")}
      </Button>
      <Button kind="quiet" size="small" onClick={() => void send({ remove: { id } })}>
        {cw(lang, "Remove")}
      </Button>
    </>
  );
  const keyLink = (
    <Button kind="link" size="small" onClick={() => setView("key")}>
      {cw(lang, "Use an API key instead")}
    </Button>
  );
  const keyField = (
    <KeyField
      lang={lang}
      send={(key) => sent({ add_api_key: { id, key } })}
      onDone={() => setView("status")}
      onCancel={() => setView("status")}
    />
  );

  let body: ReactNode;
  if (!state.available) {
    // off: by the firm, or by the lawyer on this computer; an added connector can still be signed out and removed
    body = (
      <>
        <p
          className={state.locked ? settingNote : "text-ui text-primary"}
          data-testid="connectors-off"
        >
          {w(state.locked ? "Turned off by your firm." : "Turned off on this computer.")}
        </p>
        {(!state.locked || kind !== "not_added") && (
          <Actions>
            {!state.locked && (
              <Button kind="tone" size="small" onClick={() => ctx.chooseTool("connectors", true)}>
                {cw(lang, "Turn on")}
              </Button>
            )}
            {kind !== "not_added" && accountRow}
          </Actions>
        )}
      </>
    );
  } else if (kind === "not_added") {
    body = (
      <>
        {c.price_paise !== undefined && (
          <p className="set-note">
            {w("Credits are bought in packs, from {price}, including GST.", {
              price: rupees(c.price_paise),
            })}
          </p>
        )}
        {view === "key" ? (
          keyField
        ) : (
          <>
            <div className="set-cn-add">
              <Button kind="tone" size="small" onClick={() => void send({ add: { id } })}>
                {cw(lang, "Add")}
              </Button>
              <p className="set-note">{w("Your browser opens to sign in.")}</p>
            </div>
            <Actions>{keyLink}</Actions>
          </>
        )}
      </>
    );
  } else if (kind === "signing_in") {
    body = (
      <>
        <p className="text-ui text-primary">
          {w("Finish signing in on the page your browser opened.")}
        </p>
        <Actions>
          <Button kind="tone" size="small" onClick={() => void send({ add: { id } })}>
            {cw(lang, "Open the sign-in page again")}
          </Button>
        </Actions>
      </>
    );
  } else if (kind === "signed_in" || kind === "out_of_credit") {
    const signed =
      typeof c.status === "object" && "signed_in" in c.status ? c.status.signed_in : undefined;
    const low = out === null && signed?.low === true;
    // out of credit with no packs to choose: the status's pay link when it has one, else no "Add credits to…". Its
    // button sends open_pay_link by the connector's id: the host opens the pay link only when it is the connector's
    // own, behind the confirm; no URL goes from this window (which has no open_external, decision record 0028)
    const statusPay =
      typeof c.status === "object" && "out_of_credit" in c.status
        ? (c.status.out_of_credit.pay_url ?? null)
        : null;
    const canAdd = c.packs.length > 0 || statusPay !== null;
    const outLine =
      out === null
        ? null
        : out.credits === 0
          ? cr(lang, canAdd ? "No credits. Add credits to search." : "No credits.")
          : cr(
              lang,
              canAdd
                ? "Not enough credits for a search. Add credits to keep searching."
                : "Not enough credits for a search.",
            );
    body = (
      <>
        {outLine !== null ? (
          <p className="text-ui text-primary font-chip" data-testid="connectors-out">
            {say(outLine)}
          </p>
        ) : signed === undefined ? null : (
          <>
            <p className="text-ui text-primary">{signedInWords(signed.method)}</p>
            {signed.balance === undefined ? (
              <div className="set-cn-unread">
                <p className="set-note">{w("Balance not read yet.")}</p>
                <Button
                  kind="quiet"
                  size="small"
                  onClick={() => void send({ refresh_balance: { id } })}
                >
                  {cw(lang, "Check balance")}
                </Button>
              </div>
            ) : (
              <BalanceTile lang={lang} balance={signed.balance} low={low} />
            )}
            {low && (
              <p className="text-ui text-primary font-chip" data-testid="connectors-low">
                {w("Running low. Add credits to keep searching.")}
              </p>
            )}
          </>
        )}
        {recharge !== undefined && (
          <p className="set-note" role="status" data-testid="connectors-recharge">
            {w(recharge)}
          </p>
        )}
        {payUrl !== undefined &&
          (opened === payUrl ? (
            <div className="set-cn-pay" data-testid="connectors-paying">
              <p className="text-ui text-primary" role="status">
                {w("The payment page is open in your browser.")}
              </p>
              <p className="set-note">
                {w("Your balance updates here once the payment goes through.")}
              </p>
              <Actions>
                <Button kind="tone" size="small" onClick={openPay}>
                  {cw(lang, "Open the payment page again")}
                </Button>
              </Actions>
            </div>
          ) : (
            <Actions>
              <Button kind="tone" size="small" onClick={openPay}>
                {cw(lang, "Open the payment page")}
              </Button>
            </Actions>
          ))}
        {view === "packs" ? (
          <Packs
            lang={lang}
            packs={c.packs}
            chosen={chosen}
            waiting={waiting}
            onChoose={(pack) => {
              voidPress();
              setChosen(pack);
            }}
            onContinue={toContinue}
            onCancel={() => {
              voidPress();
              setView("status");
            }}
          />
        ) : (
          <Actions>
            {c.packs.length > 0 && (
              <Button kind={out !== null ? "primary" : "tone"} size="small" onClick={openPacks}>
                {cw(lang, "Add credits")}
              </Button>
            )}
            {c.packs.length === 0 && out !== null && statusPay !== null && (
              <Button
                kind="primary"
                size="small"
                data-testid="connectors-out-pay"
                onClick={() => void send({ open_pay_link: { id } })}
              >
                {cw(lang, "Open the payment page")}
              </Button>
            )}
            {accountRow}
          </Actions>
        )}
      </>
    );
  } else if (kind === "signed_out") {
    body = (
      <>
        <p className="text-ui text-primary">
          {keychain?.line ?? w("Signed out. Sign in to search case law again.")}
        </p>
        {keychain !== null ? (
          <Actions>
            <KeychainAllow k={keychain} />
          </Actions>
        ) : view === "key" ? (
          keyField
        ) : (
          <Actions>
            <Button kind="tone" size="small" onClick={() => void send({ add: { id } })}>
              {cw(lang, "Sign in")}
            </Button>
            {keyLink}
          </Actions>
        )}
        <Actions>
          <Button kind="quiet" size="small" onClick={() => void send({ remove: { id } })}>
            {cw(lang, "Remove")}
          </Button>
        </Actions>
      </>
    );
  } else if (kind === "key_revoked") {
    body = (
      <>
        <p className="text-ui text-primary">
          {w("This API key no longer works. Add a new key, or sign in instead.")}
        </p>
        {view === "key" ? (
          keyField
        ) : (
          <Actions>
            <Button kind="tone" size="small" onClick={() => setView("key")}>
              {cw(lang, "Add a new key")}
            </Button>
            <Button kind="quiet" size="small" onClick={() => void send({ add: { id } })}>
              {cw(lang, "Sign in")}
            </Button>
          </Actions>
        )}
        <Actions>
          <Button kind="quiet" size="small" onClick={() => void send({ remove: { id } })}>
            {cw(lang, "Remove")}
          </Button>
        </Actions>
      </>
    );
  } else {
    const error = typeof c.status === "object" && "error" in c.status ? c.status.error : undefined;
    const message = error?.message ?? "";
    // a failed sign-in is also the host's answer while the saved one can't be read: the keychain row's Allow
    const pointer = error?.kind === "sign_in_failed" ? keychain : null;
    // a sign-in that worked but could not be saved: the block says so, and the next start needs a new sign-in
    body = (
      <>
        <p className="text-ui text-primary">
          {pointer?.line ??
            (error?.kind === "persist_failed"
              ? w(
                  "You're signed in, but Clauseo couldn't save the sign-in on this computer. Sign in again after Clauseo restarts.",
                )
              : w("The sign-in didn't go through. Try again, or use an API key instead."))}
        </p>
        {pointer !== null ? (
          <Actions>
            <KeychainAllow k={pointer} />
          </Actions>
        ) : view === "key" ? (
          keyField
        ) : (
          <Actions>
            <Button kind="tone" size="small" onClick={() => void send({ add: { id } })}>
              {cw(lang, "Try again")}
            </Button>
            {keyLink}
          </Actions>
        )}
        {message !== "" && (
          <details className="set-cn-details">
            <summary className="set-note">{w("Details")}</summary>
            <p className="set-note" lang="en">
              {message}
            </p>
          </details>
        )}
      </>
    );
  }

  return (
    <Group
      title={cw(lang, "Indian Kanoon")}
      note={cw(
        lang,
        "Judgments of the Supreme Court, the High Courts and tribunals, with statutes.",
      )}
    >
      <PlateRow className="set-cn-block">
        <div className="set-cn-body" data-testid="connectors-block" data-status={kind}>
          {c.left_in_keychain === true && (
            <p className="set-note" role="status" data-testid="connectors-left-in-keychain">
              {w("Removed from Clauseo. The saved sign-in stays in your Mac's keychain.")}
            </p>
          )}
          {refused !== null && (
            <div role="alert" data-testid="connectors-refused">
              <p className="text-ui text-primary">
                {keychain?.line ?? say(errorWords(lang, refused))}
              </p>
              {keychain !== null && (
                <Actions>
                  <KeychainAllow k={keychain} />
                </Actions>
              )}
            </div>
          )}
          {body}
        </div>
      </PlateRow>
    </Group>
  );
}
