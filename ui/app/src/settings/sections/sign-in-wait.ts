// How long a tool's browser sign-in waits before its row or card offers to open the page again (sign-in-again.tsx). A
// maker's sign-up can swallow the sign-in (a new account, a product tour, and the maker has lost the request), and a
// lawyer who closed the page has nothing left to finish; either way the host waits five minutes before it answers
// mcp.sign_in_failed. Long enough that a lawyer who signs in at once never sees it.
import { createContext } from "react";

/** The wait before the offer, in ms. */
export const SIGN_IN_AGAIN_AFTER_MS = 30_000;

/** What is left of the wait `after` for a sign-in that started at `since` (ms since the epoch, the host's clock on
 * this computer), or all of it when the start isn't known (counted from the caller's mount). */
export function waitLeft(since: number | undefined, after: number): number {
  return since === undefined ? Math.max(after, 1) : since + after - Date.now();
}

/** The wait before the offer: SIGN_IN_AGAIN_AFTER_MS, or 0 in a copy review scene, which shows it at once. */
export const SignInAgainAfter = createContext(SIGN_IN_AGAIN_AFTER_MS);
