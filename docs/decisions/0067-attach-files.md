# 0067: Attach files, the native picker's bring-in

## Context

Lawyers who come from chatbots look for a paperclip in the box they type in. Clauseo had none:
a file came into a matter by a drop on the window or a path typed in the field, each previewed
by the host (`PreviewBringIn`) and copied only after the desktop's native confirm (`BringIn`),
because the paths came from the page, and a script in the page could name any path on the
computer. The confirm is what keeps the rule that the webview never chooses which of the
computer's files get copied.

A picker is different: the lawyer chooses the files in a dialog Rust draws over the window, and
the page can neither open it with paths filled in nor change what it returns. A second dialog
right after it ("Bring a copy into this matter?") would ask the lawyer again what they had just
done.

Rules that held the shape: no new Tauri plugin and no new webview permission (AGENTS.md); a new
host read goes through `query` with one arm in the bridge's `admit` (0019); the host never draws
a window, so a dialog is a seam the desktop fills (as `BringInConfirm` is).

## Decision

- **A host read, `HostQuery::PickBringIn { matter }`.** The host opens the `BringInPicker` seam
  (`HostConfig::with_bring_in_picker`) on a thread of its own, one picker at a time, then
  previews the files chosen as `PreviewBringIn` previews named paths. It answers
  `QueryResult::BringInPicked`: `Cancelled`, `TooMany { picked }` (more than 20), or
  `Picked(BringInPreview)`. No picker wired, or one open already, is
  `matter.bring_in_declined`. The bridge admits it from the main window alone; it names a matter
  and nothing else.
- **The desktop's picker.** `crates/desktop/src/bring_in/picker.rs` draws the dialog plugin's
  file picker from Rust, many files at once, over the main window, titled "Attach files to
  “{matter}”" in the app's language. The webview still has no permission for the dialog plugin.
  The `e2e` build answers from `E2E_PICK_FILES`.
- **No second confirm for a picked preview.** The host keeps the preview's items under its
  token marked as the picker's; `BringIn` with that token copies at once. A token from
  `PreviewBringIn` (a drop, a typed path) still waits for the native confirm, as before. The
  token is random, used once, the matter's alone, and names only what the host kept under it:
  the page can't swap in other paths, or turn a typed path's token into a picker's.
- **The rule, restated.** Every copy into a matter is either chosen in the native picker or
  allowed in the native confirm. The page can ask for the picker, and can choose not to send
  `BringIn`, but it can't choose a computer path that gets copied without one of the two.
- **In the composer.** A paperclip ("Attach files") at the field's start, shown only with a
  matter open (Quick questions included); on Home, with no matter open, there is no button.
  Each copy is then named in the field as its paper's chip, found by its path in the matter's
  list (`list_papers`), as a pick from the `@` menu is, and goes as that paper's `@` token with
  its File block; a folder, or a copy the list doesn't name yet, goes by its quoted name. A
  drop's copies are named the same way. A closed picker changes nothing.
- **A busy matter.** The host copies nothing while a turn, an undo or a restore runs or waits in
  the matter (`matter.turn_running`), and checks that before it takes the token. So the
  paperclip is held while any conversation in the matter answers or waits on the lawyer (the
  matter's status); a pick refused because the matter got busy while the picker was open keeps
  its token, and the line over the field offers Try again once the matter is free. A drop made
  while the picker is open brings nothing in and says to drop again.

## Consequences

- One click less for the common case, and the same preview, refusals, size limits and copy as a
  drop: one copy path, two ways in.
- A page that runs script can open the picker over and over; it can't fill it. The one-at-a-time
  rule keeps it to one dialog.
- A later change that lets the page name paths for a picked token, or marks a `PreviewBringIn`
  token as picked, breaks the rule above and needs a new record.
- Pasting a file or image from the clipboard is not part of this: the clipboard gives the page
  bytes, not a path, so it would need a host command that writes bytes into the matter. Left for
  later.

## Status

accepted

## Date

2026-12-05
