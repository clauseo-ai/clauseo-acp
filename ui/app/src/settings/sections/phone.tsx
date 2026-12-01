// Settings › Phone: reaching Clauseo from a phone, which is coming and not built. The page says what it will be, in
// plain words, over a drawing of a phone and this computer joined by a dotted line, with a quiet Coming soon tag.
// Nothing on it is a control: no button, no link, no field, so nothing looks as if it works yet. The drawings are
// lines in the current colour, so they follow the theme; the captions are words, so they follow the language.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { ph, type PhoneKey } from "@clauseo/components/lib/words-phone.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";

/** A phone, upright: its body, its screen's edge and the bar at its foot. */
function PhoneDrawing() {
  return (
    <svg className="set-phone-device" viewBox="0 0 40 64" width="40" height="64" aria-hidden="true">
      <rect x="1" y="1" width="38" height="62" rx="7" />
      <rect className="set-phone-screen" x="5" y="7" width="30" height="46" rx="2" />
      <path d="M16 58h8" />
      <path className="set-phone-lines" d="M10 15h16M10 21h20M10 27h12" />
    </svg>
  );
}

/** This computer: a screen on its stand. */
function ComputerDrawing() {
  return (
    <svg className="set-phone-device" viewBox="0 0 88 64" width="88" height="64" aria-hidden="true">
      <rect x="1" y="1" width="86" height="50" rx="4" />
      <rect className="set-phone-screen" x="6" y="6" width="76" height="40" rx="1.5" />
      <path d="M36 51v8M52 51v8M28 63h32" />
      <path className="set-phone-lines" d="M13 15h28M13 21h40M13 27h22" />
    </svg>
  );
}

export function Phone() {
  const { lang } = useDisplay();
  const p = (key: PhoneKey) => say(ph(lang, key));
  return (
    <div className="set-phone" data-testid="settings-phone">
      <div className="set-plate set-phone-plate">
        <p className="set-phone-soon" data-testid="phone-soon">
          {p("Coming soon")}
        </p>
        <div className="set-phone-pair">
          <div className="set-phone-end">
            <PhoneDrawing />
            <p className="set-phone-caption">{p("Your phone")}</p>
          </div>
          <div className="set-phone-link" aria-hidden="true" />
          <div className="set-phone-end">
            <ComputerDrawing />
            <p className="set-phone-caption">{p("This computer")}</p>
          </div>
        </div>
      </div>
      <p className="set-phone-words">
        {p(
          "Soon you'll be able to reach Clauseo from your phone: ask a question, follow the answer as it comes in, and read what Clauseo wrote.",
        )}
      </p>
      <p className="set-phone-words">
        {p(
          "Your phone will talk to Clauseo on this computer. The work happens here, and your documents stay here.",
        )}
      </p>
      <p className="set-group-note">
        {p("There's nothing to set up yet. When it's ready, you'll connect your phone here.")}
      </p>
    </div>
  );
}
