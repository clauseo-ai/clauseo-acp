// About's open-source notices: settings/notices/third-party-notices.txt, which `cargo xtask notices write` writes from
// the lock files and the packages' own licence files, shown as it is. The text (about 1.2 MB) is a chunk of its own,
// loaded only when the lawyer opens the notices, so the settings window's first load never carries it. It stays
// English, as the licences are.
import { late } from "@clauseo/components/lib/late.ts";
import { lazy, Suspense } from "react";

/** The notices' text, as it is. */
function NoticesText({ text }: { text: string }) {
  return (
    <pre
      id="settings-notices"
      lang="en"
      className="set-notices text-small text-muted"
      data-testid="settings-notices"
    >
      {text}
    </pre>
  );
}

const Loaded = lazy(() =>
  late(import("../notices/third-party-notices.txt?raw")).then((m) => ({
    default: () => <NoticesText text={m.default} />,
  })),
);

/** The notices, once their chunk is in; nothing before. */
export function Notices() {
  return (
    <Suspense fallback={null}>
      <Loaded />
    </Suspense>
  );
}
