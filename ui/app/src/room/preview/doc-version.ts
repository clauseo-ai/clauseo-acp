// The identity of a document's bytes as the host names it (crates/protocol's DocVersion): their SHA-256 in lowercase
// hex. The Word tab hashes each load's bytes, so a write names the exact bytes the view drew its ids from.
import type { DocVersion } from "../../transport/protocol.ts";

/** `bytes`' SHA-256 in lowercase hex: the host's DocVersion of a file of exactly these bytes. Read in place, never
 * copied: a .docx may be 64 MiB. */
export async function versionOfBytes(bytes: Uint8Array<ArrayBuffer>): Promise<DocVersion> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}
