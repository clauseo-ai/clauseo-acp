// The Hindi of words-phone.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-phone.ts imports this file's type alone. A specialist's draft, as
// words-settings.hi.ts's: the formal आप, the danda, English names in Latin script.
import type { Hindi } from "./words-core.ts";

export const HI = {
  // the section's name on the side and as the pane's head, and what the side says under it
  Phone: "फ़ोन",
  "Coming soon": "जल्द आ रहा है",
  // the pane's lead
  "Clauseo on your phone, when you're away from your desk.":
    "डेस्क से दूर हों, तब भी आपके फ़ोन पर Clauseo।",
  // the picture's two captions
  "Your phone": "आपका फ़ोन",
  "This computer": "यह कंप्यूटर",
  // what it will do, and where the work happens
  "Soon you'll be able to reach Clauseo from your phone: ask a question, follow the answer as it comes in, and read what Clauseo wrote.":
    "जल्द ही आप अपने फ़ोन से Clauseo तक पहुँच सकेंगे: सवाल पूछें, जवाब आते-आते पढ़ें, और देखें कि Clauseo ने क्या लिखा।",
  "Your phone will talk to Clauseo on this computer. The work happens here, and your documents stay here.":
    "आपका फ़ोन इस कंप्यूटर पर चल रहे Clauseo से बात करेगा। काम यहीं होता है, और आपके दस्तावेज़ यहीं रहते हैं।",
  "There's nothing to set up yet. When it's ready, you'll connect your phone here.":
    "अभी कुछ भी सेट अप नहीं करना है। तैयार होने पर, आप अपना फ़ोन यहीं जोड़ेंगे।",
} satisfies Hindi<string>;
