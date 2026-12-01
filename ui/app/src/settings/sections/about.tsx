// Settings, About: Clauseo's lockup, the version this build is, and, where the host reports one, the day this release
// was made (its tag's date, from display_info; a dev or CI build reports none, so no line), and the credit to Indian
// Kanoon for Clauseo's case law (UC-1629), which Tools' Clauseo card is the only other place to give. Then the licence
// (GPL-3.0-or-later), a link to the source, which the app opens by name (open_known_page's source_code: this window has
// no open_external, decision record 0028), and the open-source notices, shown here when the lawyer opens them.
import { Lockup } from "@clauseo/components/clauseo/lockup.tsx";
import { TestBuildTag } from "@clauseo/components/clauseo/test-build.tsx";
import { useSettingsWords } from "@clauseo/components/lib/words-settings.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useState } from "react";
import { openKnownPage } from "../../room/known-page.ts";
import { APP_VERSION } from "../version.ts";
import type { SectionContext } from "../sections.tsx";
import { Notices } from "./about-notices.tsx";
import { releaseDateWords } from "./release-date.ts";

export function About({ ctx }: { ctx: SectionContext }) {
  const w = useSettingsWords();
  const released = releaseDateWords(ctx.releaseDate, w.lang);
  const [notices, setNotices] = useState(false);
  return (
    <div className="set-about">
      <Lockup className="set-lockup" />
      <p className="text-ui text-muted" data-testid="settings-version">
        {w.say(w.s("Version {version}", { version: APP_VERSION }))}
        {/* a test build says so beside the version: a muted tag, not a control and not an alert */}
        {ctx.display.testBuild && <TestBuildTag />}
      </p>
      {released !== null && (
        <p className="text-ui text-muted" data-testid="settings-release-date">
          {w.say(w.s("Released {date}", { date: released }))}
        </p>
      )}
      <p className="text-ui text-muted" data-testid="settings-credit">
        {w.say(sg(w.lang, "Indian case law, by Clauseo, is powered by Indian Kanoon."))}
      </p>
      <p className="text-ui text-muted" data-testid="settings-licence">
        {w.say(
          w.s("Clauseo is open source, under the GNU General Public License, version 3 or later."),
        )}
      </p>
      <Button
        kind="link"
        size="small"
        data-testid="settings-source"
        onClick={() => openKnownPage(ctx.transport, "source_code")}
      >
        {w.say(w.s("Source code"))}
      </Button>
      <Button
        kind="link"
        size="small"
        aria-expanded={notices}
        aria-controls={notices ? "settings-notices" : undefined}
        data-testid="settings-notices-toggle"
        onClick={() => setNotices((open) => !open)}
      >
        {w.say(w.s("Open-source notices"))}
      </Button>
      {notices && <Notices />}
    </div>
  );
}
