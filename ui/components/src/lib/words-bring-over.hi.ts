// The Hindi of words-bring-over.ts, keyed by its English: every string waits for its Hindi (hi: later), so the Hindi
// interface shows the English until a specialist's draft comes. Loaded only for a Hindi display (words-hi.ts).
import type { Hindi } from "./words-core.ts";

export const HI = {
  // the section's name and its line
  "Bring over from other apps": null,
  "Bring your old chats, skills and tools over from ChatGPT, Claude, Claude Code and Codex. Nothing changes in those apps.":
    null,
  // Old chats: what they become, and where they go
  "Old chats": null,
  "Each chat becomes a document in a matter, so Clauseo can read it, and you can find it and mention it with @.":
    null,
  "They go into": null,
  "The matter {name}, in {folder}": null,
  "A new matter, Imported chats, in {folder}": null,
  "A new matter, Imported chats, in the folder you chose": null,
  "Imported chats": null,
  "Change folder": null,
  // each app's row
  "Chats from chatgpt.com and the ChatGPT app, from the zip file ChatGPT emails you.": null,
  "Chats from claude.ai and the Claude app, from the zip file Claude emails you.": null,
  "1 chat on this computer": null,
  "{n} chats on this computer": null,
  "None on this computer": null,
  "How to get it": null,
  "Hide the steps": null,
  "Choose the zip": null,
  "Look at them": null,
  // ChatGPT's steps, as its help page gives them
  "Open ChatGPT's settings in your browser.": null,
  "Open ChatGPT's settings": null,
  "Go to Data controls. Under Export data, press Export, then Confirm export.": null,
  "ChatGPT emails you when the file is ready. That can take from a few minutes to a few days.":
    null,
  "In the email, press Download data export. The link works for 24 hours.": null,
  "On a Business or Enterprise workspace, your admin exports the data instead.": null,
  // Claude's steps, as its help page gives them
  "Open Claude's settings in your browser.": null,
  "Open Claude's settings": null,
  "Go to Privacy and press Export data.": null,
  "Claude emails you a download link. It works for 24 hours, and may work only once.": null,
  "Download the zip. If Claude sent more than one, bring each over in turn.": null,
  "On a Team or Enterprise plan, an owner may need to allow members to export first.": null,
  // both guides' last steps
  "Come back here and press Choose the zip.": null,
  "If the zip opened into a folder, choose the file named conversations inside it.": null,
  "Waiting for the email? Close Settings for now, and come back here when it arrives.": null,
  // the list of chats found
  "Reading the chats…": null,
  "A large file can take a minute or two.": null,
  "1 chat found": null,
  "{n} chats found": null,
  "Search the chats": null,
  "Select all": null,
  "1 message": null,
  "{n} messages": null,
  "No date": null,
  "Already brought over": null,
  "No chats match.": null,
  "Showing {shown} of {n}. Search to find the others.": null,
  "{n} left out: too large to read, or with nothing said in them.": null,
  "{n} more than one list holds. Bring these over, then choose the zip again for the rest.": null,
  "There are more on this computer than one list holds. Bring these over, then look at them again for the rest.":
    null,
  "All of these are in {matter} already.": null,
  "Bring over 1 chat": null,
  "Bring over {n} chats": null,
  "Bringing over…": null,
  Cancel: null,
  // after the chats came over
  "Brought over 1 chat into {matter}.": null,
  "Brought over {n} chats into {matter}.": null,
  "Each is a document in the folder named for its app.": null,
  "{n} were there already and were left as they are.": null,
  "Nothing new to bring over: those chats are there already.": null,
  // why no chats are listed
  "There are no chats in that file. Choose the zip from ChatGPT's or Claude's email.": null,
  "No chats were found on this computer.": null,
  "That file didn't open. It may not have finished downloading: download it again from the email, then choose it here.":
    null,
  "Clauseo didn't open that zip, because some of what's in it isn't safe to read. Download it again from the email.":
    null,
  "That file is larger than Clauseo can read.": null,
  "Clauseo doesn't recognise the chats in that file. Choose the zip from ChatGPT's or Claude's email.":
    null,
  "This list is out of date.": null,
  "Look again": null,
  "Clauseo couldn't bring those chats over, so nothing was changed.": null,
  "Clauseo couldn't open the file picker.": null,
  "Clauseo couldn't open the folder picker.": null,
  "Try again": null,
  // while the page looks, and when it could not
  "Looking for other apps on this computer…": null,
  "Clauseo couldn't look for other apps on this computer.": null,
  // Skills
  "Skills from Claude Code and Codex are copied here once you've seen them.": null,
  "1 skill on this computer": null,
  "{n} skills on this computer": null,
  "Skills you added in Claude, Claude Cowork included, are kept in your Claude account.": null,
  "In Claude, open Customize, then Skills.": null,
  "Choose a skill, press ··· beside its switch, then Download.": null,
  "Press Choose the skill's zip and pick the file you downloaded.": null,
  "Choose the skill's zip": null,
  "Found in {folder}": null,
  "Reading the skills…": null,
  // Tools
  "1 tool set up in {source}": null,
  "{n} tools set up in {source}": null,
  "Bring it over": null,
  "Bring them over": null,
  "No tools left to bring over from Claude Desktop, Claude Code or Codex.": null,
  "ChatGPT's apps and connectors are kept in your ChatGPT account. To use the same tool here, add it in Tools by its web address.":
    null,
  "Connectors you use in Claude and Claude Cowork are kept in your Claude account. To use one here, add it in Tools by its web address.":
    null,
  "Open Tools": null,
  // Home's card
  "Coming from ChatGPT or Claude? Bring over your old chats, skills and tools.": null,
} satisfies Hindi<string>;
