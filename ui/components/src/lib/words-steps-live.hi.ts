// The Hindi of words-steps-live.ts, keyed by its English. Loaded only for a Hindi display: words-hi.ts gathers every words
// file's Hindi into one lazy chunk, and words-steps-live.ts imports this file's type alone.

export const HI = {
  "Reading {name}.": "{name} पढ़ा जा रहा है।",
  "Reading the documents.": "दस्तावेज़ पढ़े जा रहे हैं।",
  "Changing {name}.": "{name} बदला जा रहा है।",
  "Changing a document.": "एक दस्तावेज़ बदला जा रहा है।",
  "Deleting {name}.": "{name} हटाया जा रहा है।",
  "Deleting a document.": "एक दस्तावेज़ हटाया जा रहा है।",
  "Moving {name}.": "{name} की जगह बदली जा रही है।",
  "Moving a document.": "एक दस्तावेज़ की जगह बदली जा रही है।",
  "Searching for '{query}'.": "'{query}' खोजा जा रहा है।",
  "Searching the documents.": "दस्तावेज़ों में खोजा जा रहा है।",
  "Searching online for '{query}'.": "ऑनलाइन '{query}' खोजा जा रहा है।",
  "Reading {name} online.": "{name} ऑनलाइन पढ़ा जा रहा है।",
  "Looking online.": "ऑनलाइन देखा जा रहा है।",
  "Running a task.": "एक काम चल रहा है।",
  "Running {program} on {name}.": "{name} पर {program} चल रहा है।",
  "Running {program}.": "{program} चल रहा है।",
  // a chained command, counted rather than named by its first program (UC-301; provisional)
  "Running {n} tasks.": "{n} काम चल रहे हैं।",
  "Searching {site} for '{query}'.": "{site} पर '{query}' खोजा जा रहा है।",
  "Thinking it through.": "विचार किया जा रहा है।",
  "Working on it.": "काम चल रहा है।",
  // a step named only by the sandbox's permission for the internet (UC-168; provisional)
  "Letting a task reach the internet.": "एक काम को इंटरनेट तक पहुँचने दिया जा रहा है।",
  // a task named by its own title or the text it shows, where it gave no other words (UC-240; provisional)
  "Running {description}.": "{description} चल रहा है।",
  // a skill read, as a guide (UC-241 to UC-245; provisional): Clauseo's own by name, any other as a guide; the
  // guides' names fill "Reading {name}." here and "Read {name}." in words-steps.ts
  "Reading a guide.": "एक मार्गदर्शिका पढ़ी जा रही है।",
  "Clauseo's drafting guide": "Clauseo की मसौदा मार्गदर्शिका",
  "Clauseo's research guide": "Clauseo की शोध मार्गदर्शिका",
  "Clauseo's matter brief guide": "Clauseo की मामला सारांश मार्गदर्शिका",
  "Clauseo's browser guide": "Clauseo की ब्राउज़र मार्गदर्शिका",
  // UC-1979 (run 4; provisional Hindi)
  "Clauseo's skill-writing guide": "Clauseo की स्किल लेखन मार्गदर्शिका",
  // a step of Clauseo's case-law connector (tool-names.ts, caseLawOf): a search, a judgment read or a citation checked
  // (UC-475); the lawyer's credits read (UC-478); a payment link got, never a payment (UC-479). Provisional; hi: later
  "Searching case law.": null,
  // a judgment read, a citator call, citations checked (UC-1486..1488; provisional; hi: later)
  "Reading a judgment.": null,
  "Checking who cites it.": null,
  "Checking the citations.": null,
  "Checking your case-law credits.": null,
  "Getting a payment link for case-law credits.": null,
  // the agent's show_view step while it runs: Clauseo checks the page before it shows it (UC-1691; provisional Hindi)
  "Checking the view.": "व्यू जाँचा जा रहा है।",
  // Claude's Yield, its wait for its own background work (UC-1204; provisional; hi: later)
  "Waiting for the background work.": null,
  // ChatGPT's wait for its helpers (UC-1281; provisional; hi: later)
  "Waiting for helpers.": null,
  // the working line while the lead waits on its helpers (step-names.ts doingPick; UC-1125,
  // UC-1126). Provisional; hi: later
  "Waiting for a helper to finish.": null,
  "Waiting for {n} helpers to finish.": null,
  // the agent condensing the conversation so far (a compaction), in place of what a step does: Hindi later
  "Condensing the conversation so far.": null,
} as const;

/** Every key, for the banned-words screen in the tests (null: hi: later). */
export const stepLiveWords: Readonly<Record<keyof typeof HI, string | null>> = HI;
