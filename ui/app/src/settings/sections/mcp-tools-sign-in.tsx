// A tool's browser sign-in on its row in Settings › Tools (UC-1622 on): where it stands, from the host's `sign_in` and
// this window's own sign-in still waiting. Waiting: "Finish signing in in your browser." with Cancel. Needed: Sign in.
// Signed in: a quiet "Signed in" and Sign out. A tool that takes no sign-in shows nothing. A refusal of the last
// sign-in (mcp.sign_in_failed, mcp.sign_in_unsupported) says its line under it.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { cw } from "@clauseo/components/lib/words-connectors.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { say, ui } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { McpServerView, McpSignIn } from "./tools-model.ts";

export function SignIn({
  lang,
  server,
  state,
  line,
  onSignIn,
  onCancel,
  onSignOut,
}: {
  lang: Lang;
  server: McpServerView;
  state: McpSignIn;
  /** The last sign-in's refusal, in its words; null for none. */
  line: string | null;
  onSignIn: () => void;
  onCancel: () => void;
  onSignOut: () => void;
}) {
  if (state === "not_used" && line === null) return null;
  const name = server.name;
  return (
    <div className="set-tools-sign" data-testid="tools-sign" data-sign-in={state}>
      {state === "waiting" && (
        <>
          <p className="set-note" role="status" data-testid="tools-signing-in">
            {say(sg(lang, "Finish signing in in your browser."))}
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
        </>
      )}
      {state === "needed" && (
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
      {line !== null && (
        <p className="set-note" role="status" data-testid="tools-sign-in-failed">
          {say(line)}
        </p>
      )}
    </div>
  );
}
