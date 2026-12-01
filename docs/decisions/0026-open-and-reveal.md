# 0026: Opening links and documents, and showing folders

## Context

Answers render links and papers, and the screens link to pages outside the app: the plans'
pricing, "Read the code", the WebView2 download. A matter's folder and the app data folder must
be shown in Finder or File Explorer ("Show in Finder", "Add papers", "Where versions are kept"),
and a paper must open in its own app (Word for `.docx`). [0001](0001-rust-webview-boundary.md)
names `open_external` and `open_file` and says how they are bounded; nothing built them, so every
click did nothing. Script in the page is the attacker of [the threat model](../threat-model.md):
whatever these commands open, a prompt injection in a document can ask the page to open too. An
agent can also write any file into the matter folder, so "a file in the matter" can be a program,
a script, a shortcut, a web page or a macOS app bundle.

## Decision

Three typed async commands in `crates/desktop/src/open.rs`, each with its own `allow-<command>`
permission, granted by `capabilities/main.json` only, listed in `build.rs`'s `RELEASE` and
`commands.rs`'s `COMMANDS`, and in the TypeScript bindings. No plugin and no plugin permission is
added: the dialog and opener plugins are called from Rust, as before.

- **`open_external { url }`.** At most 2,048 bytes as given and as the `url` crate writes it back
  (`open/link.rs`). Only:
  - `https` and `http` with no user name or password, to a host name of at most 253 bytes and
    labels of at most 63, never `localhost` or a name under it, nor a loopback, private,
    link-local, unspecified or broadcast address (IPv4, IPv6, or IPv4 written as IPv6);
  - `mailto` to one or more addresses, each `local@domain` with both parts non-empty in RFC
    5322's atext and `.` (less `? & = % /`, which could read as a header), at most 254 bytes in all, with at most a `subject` and a `body` (keys
    without case, each once). Any other header (`to`, `cc`, `bcc`, `attach`, `from`, ...) or a
    fragment is refused, since it would add a recipient or an attachment the confirm does not
    name.

  Anything else is `command.invalid`, checked before the settings are read and before any dialog.
  The command also takes the link's visible text (`shown`, optional) and `always_ask`
  (optional). A plain https or http link opens with no confirm (amended 2026-11-11). The confirm
  stays (`open/ask.rs`) for:
  - a mailto link;
  - a host that is an IP address, that is not ASCII, or that has a label in `xn--` form;
  - visible text that could hide a host: a Default_Ignorable character, an image in the link
    (U+FFFC), or in a word a character outside ASCII next to an ASCII letter, digit or `.` (fail
    closed; curly quotes, dashes, `§`, `₹` and guillemets may touch letters and digits);
  - visible text naming a host (width-folded, look-alike dots read as `.`) that is neither the
    link's host nor a domain above or below it, label by label, `www.` aside;
  - visible text over 4096 bytes;
  - `always_ask`, which only adds a confirm (Get installer, which quits Clauseo after the page
    opens).

  A user name or password is refused earlier, by the link check. Text that names no host ("the
  judgment") asks nothing. Answers' links pass their rendered text, and the web source tiles their
  title; the app's own fixed pages pass none. A connector's pay link always asks. A link opened
  with no confirm holds the next for a second, so script in the page cannot open a stream of tabs.
  For the links that ask, a native confirm drawn by Rust names where the link goes: the host in
  its ASCII form (an international name as `xn--`, so a look-alike cannot pass), with the port
  when the link names one, or the mail addresses. Its words follow the app's language
  (`ui.language`, read from the host when the dialog opens), in English and Hindi
  (`open/words.rs`, copy H11-01 to H11-07).
  Cancel is the first button, so it is the default and focused one (Return and Enter, and Space
  on Windows) and a stray key never accepts. The confirm is drawn with rfd directly
  (`dialogs::confirm`, which U4's "always allow" confirm uses too), not through the dialog
  plugin's message dialog, which turns rfd's plain `Cancel` into the second button's label: with
  Cancel first, that would make Escape or closing the dialog accept. Only rfd's answer for a press
  of the open button accepts; Escape, Alt+F4 and the close button (Windows), a stopped sheet
  (macOS), a dialog that failed, or the app closing all decline. The dialog sits over the main window. One confirm at a time: a second call
  while one is open, or within a second of a decline, is `command.conflict` before anything is
  drawn. Declined, nothing opens and the call fails with `transport.unauthorized`, which the
  window does not show. Accepted, the OS opens the URL as the `url` crate wrote it back, in the
  default browser or mail app. The webview never navigates.
- **`open_file { file: FileRefId }`.** The webview names a file only by a ref the host issued
  (`RegisterFile`, and H8's papers). The host answers what the ref names and the folder of the
  matter that owns it, refusing a ref it did not issue and a file outside that matter's folder at
  call time. The desktop checks again, then opens the file with its default app, by its resolved
  path: the file and the folder resolve (symlinks and `..` followed), the file lies in the folder,
  it is a regular file (so never a folder or an app bundle), it has no execute bit (Linux only:
  macOS names the type's app instead, and its SMB and exFAT volumes mark every file executable),
  and its type is one of `DOCUMENT_TYPES`: documents, sheets, slides and images. Not on
  the list: programs, scripts, shortcuts, web pages, SVG and Office files with macros by name
  (`docm`, `xlsm`, `pptm`, `dotm`). On macOS the file opens in the default app for the type
  that was checked, named (`open -a <app> -- <file>`; the app from
  `LSCopyDefaultApplicationURLForContentType` for the extension's type, `open/mac_app.rs`), so a file swapped for a link after the checks,
  or one with its own "Open With" setting, opens as a document in that app and never as a program.
  On Windows the shell picks the app by the extension of the name, which was checked. One open at
  a time and at most one document opened a second (`command.conflict`; a refused call does not
  count). Refusals are `command.invalid`, or
  `matter.folder_missing` when the folder is gone, or `matter.folder_not_a_matter` when it is
  there without the matter's `.clauseo/matter.json` (none, unreadable, or another matter's;
  added 2026-11-07, `clauseo_host::check_matter_folder`); a failure of the OS to open, or a type macOS
  has no app for, is `internal`. No confirm: the lawyer clicked one of their own documents.
- **A Word document whose path is too long for Word** (added 2026-11-06, `open/word_path.rs`).
  Word on Windows cannot open a file whose full path is over 259 UTF-16 units. For a Word
  document (`docx`, `doc`, `docm`, `dotx`, `dotm`, `rtf`, any case) over that, `open_file` opens
  the 8.3 short form of its folder (`GetShortPathNameW`) joined to its real file name, when that
  is within 259 units, and answers `{ "protected_view": true }`, since Word opens a file reached
  that way in Protected View; the page says so. The file name is never shortened: Word would
  title the window with the short name. With no short form (8.3 names off, many network shares)
  or a result still too long, it is refused as `matter.document_path_too_long`, which adds an
  error code (0003). Every other file, and every path within the limit, opens as before with
  `{ "protected_view": false }`.
- **`reveal { target }`.** `target` is `{ "matter": MatterId }` or `"app_data"`, never a path.
  The host answers the matter's folder (`command.unknown_matter` otherwise); the app data folder
  is the one `Locations::resolve` found at start-up. The folder is shown selected in its parent
  folder (the opener plugin's `reveal_item_in_dir`), which never launches what it shows, even a
  folder that is a bundle. A matter's folder that is not there is `matter.folder_missing`; one
  that is there without the matter's `.clauseo/matter.json` is `matter.folder_not_a_matter`
  (added 2026-11-07).
- **`reveal { target: { "download": { matter, name } } }`** (added 2026-11-15). A file the
  browser guard saved in Clauseo's own downloads folder for the matter, because the matter's
  drive cannot keep the "downloaded from the internet" mark (`NoticeKind::DownloadOutsideMatter`).
  Still no path from the page: the desktop recomputes `<app data>/agent-state/<matter>/downloads/
  <name>` (`clauseo_host::matter_fallback_downloads`), asks the host that the matter is known
  (`command.unknown_matter`), and requires `name` to be one plain component (no `/` or `\`, not
  `.` or `..`, no `:` on Windows), the folder a real folder and the file a regular file, neither
  a link (`symlink_metadata`), else `command.invalid`; past the wait, `internal`. The file is
  shown selected in that folder, never opened. No new command or permission.
- **No call waits on a folder that does not answer** (added 2026-11-07, `open/bounded.rs`).
  `open_file`'s checks (the marker check, `canonicalize`, `metadata`, the short-name lookup) and
  its open, and `reveal`'s checks (the marker check, `is_dir`) and its reveal, run on a thread of
  their own, the checks and the OS call each waited on for at most 10 s (#617's bound). Past it
  the call is `matter.folder_missing` (retryable; `internal` for the app data folder), with no
  path, and the async runtime's thread is never held. Checks that answer late never open or
  reveal.
- **`open_url_unconfirmed`**, for Rust's own callers only (stage D's R20 opens the captured
  sign-in page with it): `open_external`'s link check narrowed to https, then the default browser,
  with no confirm. It is a crate-internal function, not a command: no capability, handler or
  binding names it, and a test checks so. `open_external` shares its check and the opener, and
  adds the confirm.
- **`HostCommand::OpenKnownPage`** (amendment), through `dispatch`: a page of a closed list by
  name, never a URL (each plan's training switch and prices, and a suggested tool's key page by
  the tool's id, whose URL desktop reads from the host's built-in list,
  `clauseo_host::suggested_key_page`; a tool with no key page is `command.invalid`). Desktop
  holds each other URL (`open/known_page.rs`) and opens it as `open_external` opens a link with no visible text (the
  same check, gate and confirm rule), never forwarding it to the host. It lets the settings
  window, which has no `open_external` ([0028](0028-settings-window.md)), open those pages.
- The host gains two Rust-only `HostHandle` methods for the bridge, `locate_file` and
  `matter_folder`, authorised for the local desktop's principal only. Every bridge call runs as
  that principal, so the principal check does not set the webview apart: what bounds the page is
  that it can name only refs the host issued (for files H8 listed, or the lawyer picked), and the
  host's containment check on each. Nothing changes on the wire between host and desktop, in the
  protocol or in the store; no error code is added.
- The confirm, the opener and the host sit behind traits (`LinkConfirm`, `Opener`, `Locate`), so
  tests run every refusal without a window and never open anything.

## Consequences

- The page reaches thirteen typed commands. A script in the page can now ask the lawyer to open a
  link (they see where it goes and must accept), and show a matter's folder, the app data
  folder, or a file in Clauseo's own downloads folder for a matter. It can also open any listed document of any matter in its app without a click, since
  Rust cannot tell a click from a script; the gate holds that to one a second. It cannot open a
  path it names, or any link without the confirm.
- A document's own app still runs what its own policy allows (an old `.doc` or `.xls` with
  macros, an `.rtf` with embedded objects, a PDF reader's scripts), as when the lawyer
  double-clicks the file.
- Between the desktop's check and the OS opening the file, a process that can write the matter
  folder (the agent, until stage C's sandbox) can swap the file, or a folder on its path, for a
  link. On macOS the named app then opens whatever the link points at as a document of the checked
  type: a document outside the matter, not a program (an app bundle given to a document app as a
  file does not launch). On Windows a junction on the path needs no privilege, a symlink for the
  file itself does; either way the shell opens by the checked extension, so the gap is the same: a
  document of a listed type outside the matter. A Windows lookup of the type's app
  (`AssocQueryString`) would not narrow it further, and is not built.
- Host names are checked as text: a public name that resolves to this computer or the local
  network (`127.0.0.1.nip.io`, `localtest.me`) passes, since the check does not resolve names.
- On macOS, Escape cancels a confirm whose cancel button macOS recognises by its English title
  ("Cancel"); in Hindi Escape may do nothing (the dialog stays, nothing opens), since rfd cannot
  give the button its key.
- A new type in `DOCUMENT_TYPES`, a new scheme, a confirm skipped beyond the plain web links
  above, or a new reveal target needs a new record (the `download` target was added here by
  amendment, as it shows only Clauseo's own folder for a matter).

## Status

proposed

## Date

2026-11-02
