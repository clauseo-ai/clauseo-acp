// The one switch each plan's provider keeps for training its models on what the lawyer sends, as its own settings show
// it (checked 2026-12-01): where it is, its label and its line, in the provider's English, and the page that opens
// there. The training rows (training.tsx) draw them as a small copy of that settings row; the app opens `url`.
//
// ChatGPT: Settings › Data controls › "Improve the model for everyone". OpenAI says the ChatGPT training controls apply
// to Codex's work too; on by default for Free, Plus and Pro (Business and Enterprise are not trained on). The
// #settings/DataControls address is not in OpenAI's help, but it opens Data controls (Rohan, 1 Dec); the row shows the
// path too, in case it ever stops. Claude: Settings › Privacy › "Help improve our AI models". Both rows' labels and lines
// are copied from Rohan's own screens of each (1 Dec).
import type { Plan } from "./gate.tsx";

export type TrainingSwitch = {
  /** The page the lawyer's browser opens. */
  url: string;
  /** Where the switch is, in the provider's own words. */
  path: string;
  /** The switch's label and its line, in the provider's own words. */
  label: string;
  line: string;
};

export const TRAINING: Record<Plan, TrainingSwitch> = {
  chatgpt: {
    url: "https://chatgpt.com/#settings/DataControls",
    path: "Settings › Data controls",
    label: "Improve the model for everyone",
    line: "Control whether your chats are used for model training",
  },
  claude: {
    url: "https://claude.ai/settings/data-privacy-controls",
    path: "Settings › Privacy",
    label: "Help improve our AI models",
    line: "Allow the use of your chats and coding sessions to train and improve Anthropic AI models.",
  },
};
