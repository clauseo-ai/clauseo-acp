// A tool's browser sign-in on its row in Settings › Tools (UC-1622 on): where it stands, from the host's `sign_in` and
// this window's own sign-in still waiting. Waiting: "Finish signing in, in your browser." with Cancel, and once it has
// waited a while Open sign-in again, which starts it over (sign-in-again.tsx, UC-1655, UC-1656). Needed: Sign in.
// Signed in: a quiet "Signed in" and Sign out. A tool that takes no sign-in shows nothing. A refusal of the last
// sign-in (mcp.sign_in_failed, mcp.sign_in_unsupported) says its line under it; after mcp.sign_in_unsupported the row
// offers no Sign in, since another try can only be refused again.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { cw } from "@clauseo/components/lib/words-connectors.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { say, ui } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { refusalOf } from "./mcp-tools-refusal.ts";
import { SignInAgain } from "./sign-in-again.tsx";
import type { McpErrorCode, McpServerView, McpSignIn } from "./tools-model.ts";

/** A refusal of a row's sign-in or sign-out, by its code. */
export type SignRefusal = Exclude<McpErrorCode, "mcp.save_declined">;

export function SignIn({
  lang,
  server,
  state,
  refusal,
  start,
  onSignIn,
  onAgain,
  onCancel,
  onSignOut,
}: {
  lang: Lang;
  server: McpServerView;
  state: McpSignIn;
  /** The last sign-in's (or sign-out's) refusal; null for none. */
  refusal: SignRefusal | null;
  /** This window's last start of the sign-in (0 for none): Open sign-in again waits anew after each. */
  start: number;
  onSignIn: () => void;
  /** Starts a waiting sign-in over. */
  onAgain: () => void;
  onCancel: () => void;
  onSignOut: () => void;
}) {
  if (state === "not_used" && refusal === null) return null;
  const name = server.name;
  // the tool's sign-in service takes no new app: Sign in again would only be refused again
  const unsupported = refusal === "mcp.sign_in_unsupported";
  return (
    <div className="set-tools-sign" data-testid="tools-sign" data-sign-in={state}>
      {state === "waiting" && (
        <>
          <p className="set-note" role="status" data-testid="tools-signing-in">
            {say(sg(lang, "Finish signing in, in your browser."))}
          </p>
          <Button
            kind="quiet"
            size="small"
            aria-label={`${ui(lang, "Cancel")} ${name}`}
            data-testid="tools-cancel-sign-in"
            onClick={onCancel}
          >
            {ui(lang, "Cancel")}
          </Button>
          <SignInAgain
            key={start}
            pressed={start > 0}
            lang={lang}
            name={name}
            since={server.sign_in_since}
            noteClass="set-note"
            onAgain={onAgain}
          />
        </>
      )}
      {state === "needed" && !unsupported && (
        <Button
          kind="tone"
          size="small"
          aria-label={`${cw(lang, "Sign in")} ${name}`}
          data-testid="tools-sign-in"
          onClick={onSignIn}
        >
          {cw(lang, "Sign in")}
        </Button>
      )}
      {state === "signed_in" && (
        <>
          <p className="set-note" data-testid="tools-signed-in">
            {say(sg(lang, "Signed in"))}
          </p>
          <Button
            kind="quiet"
            size="small"
            aria-label={`${cw(lang, "Sign out")} ${name}`}
            data-testid="tools-sign-out"
            onClick={onSignOut}
          >
            {cw(lang, "Sign out")}
          </Button>
        </>
      )}
      {refusal !== null && (
        <p className="set-note" role="status" data-testid="tools-sign-in-failed">
          {say(refusalOf(lang, refusal).words)}
        </p>
      )}
    </div>
  );
}
