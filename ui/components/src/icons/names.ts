// Every icon in icons.tsx, with the shape it was cut from and what it means on screen.

/** Every icon icons.tsx exports (its Lucide shapes, the tool kinds' glyphs it re-exports from tool-kinds.tsx, and the
 * glyphs it re-exports from glyphs.tsx), with the shape it was cut from and what it means in the room. */
export const ICON_NAMES = [
  { component: "IconFold", source: "chevron", meaning: "A fold" },
  { component: "IconMore", source: "chevronDown", meaning: "N more" },
  { component: "IconListOfDates", source: "doc", meaning: "List of dates" },
  { component: "IconScratchMatter", source: "scratch", meaning: "Scratch matter" },
  { component: "IconChecking", source: "wait", meaning: "Checking" },
  { component: "IconGoodLaw", source: "check", meaning: "Good law" },
  {
    component: "IconTick",
    source: "check",
    meaning: "A tick: the chosen row, a checked box, a thing done",
  },
  { component: "IconOpen", source: "open", meaning: "Open" },
  { component: "IconTurnToIt", source: "arrow", meaning: "Turn to it" },
  { component: "IconBackToAnswer", source: "back", meaning: "Back to the answer" },
  {
    component: "IconArrowRight",
    source: "arrow",
    meaning: "Send, the arrow right, not used in the room yet",
  },
  {
    component: "IconArrowUp",
    source: "arrowUp",
    meaning:
      "Wake now, on the Snoozed shelf: back up into the list (cut for Send, not used for it yet)",
  },
  {
    component: "IconArrowDown",
    source: "arrowUp",
    meaning: "Latest, over the composer: down to the thread's end",
  },
  {
    component: "IconSend",
    source: "send",
    meaning: "Send, the paper plane, not used in the room yet",
  },
  { component: "IconMatters", source: "panel", meaning: "Matters" },
  { component: "IconSearch", source: "search", meaning: "Search this matter" },
  { component: "IconHistory", source: "history", meaning: "Versions" },
  { component: "IconUndo", source: "undo", meaning: "Undo" },
  { component: "IconNewMatter", source: "plus", meaning: "New matter" },
  { component: "IconAddPapers", source: "addPaper", meaning: "Add documents" },
  {
    component: "IconPaperBookPage",
    source: "paperBook",
    meaning: "Paper book page, not used in the room yet",
  },
  { component: "IconAccept", source: "accept", meaning: "Accept into the matter" },
  {
    component: "IconPageTurn",
    source: "pageTurn",
    meaning: "The prepared draft, waiting to be turned to",
  },
  { component: "IconSafeWorkspace", source: "safeRoom", meaning: "Safe workspace" },
  { component: "IconNotProtected", source: "notProtected", meaning: "Not protected" },
  { component: "IconFolder", source: "folder", meaning: "A folder beyond the matter" },
  { component: "IconWebsite", source: "website", meaning: "A website" },
  {
    component: "IconFailed",
    source: "triangleAlert",
    meaning: "Failed: a conversation's answer failed, on the rail's status line",
  },
  {
    component: "IconBreak",
    source: "circleAlert",
    meaning:
      "A break: the working line's lead when an answer stopped or failed, not used in the room yet",
  },
  { component: "IconOffline", source: "wifiOff", meaning: "Offline, not used in the room yet" },
  {
    component: "IconQuestion",
    source: "circleQuestionMark",
    meaning: "A question for you",
  },
  {
    component: "IconTryAgain",
    source: "rotateCcw",
    meaning: "Try again, Restart, Retry now, Try now",
  },
  {
    component: "IconStop",
    source: "square",
    meaning: "Stop, and a stopped matter or conversation",
  },
  {
    component: "IconCross",
    source: "x",
    meaning: "A cross: Don't allow, Not allowed",
  },
  {
    component: "IconConversation",
    source: "messageSquare",
    meaning: "A conversation: a version Clauseo made in one",
  },
  {
    component: "IconAnswerReady",
    source: "messageSquareDot",
    meaning: "Answer ready",
  },
  {
    component: "IconYourChange",
    source: "penLine",
    meaning: "A change you made outside Clauseo",
  },
  {
    component: "IconImported",
    source: "fileInput",
    meaning: "Documents imported",
  },
  {
    component: "IconCompare",
    source: "diff",
    meaning: "Compare, Compare with now",
  },
  {
    component: "IconLanguage",
    source: "languages",
    meaning: "Settings: Language",
  },
  {
    component: "IconAppearance",
    source: "contrast",
    meaning: "Settings: Appearance",
  },
  { component: "IconAbout", source: "info", meaning: "Settings: About" },
  { component: "IconPin", source: "pin", meaning: "Pin to the top" },
  {
    component: "IconShowInFinder",
    source: "folderOpen",
    meaning: "Show in Finder, or in Explorer",
  },
  {
    component: "IconLocateFolder",
    source: "folderSearch",
    meaning: "Locate folder, and a folder that moved",
  },
  {
    component: "IconRemoveFromList",
    source: "listX",
    meaning: "Remove from the list",
  },
  {
    component: "IconCommand",
    source: "squareSlash",
    meaning: "An agent's command, in the / menu, not used in the room yet",
  },
  {
    component: "IconNeedsPermission",
    source: "shieldQuestionMark",
    meaning: "Needs your permission",
  },
  {
    component: "IconPlanLimit",
    source: "gauge",
    meaning: "The plan's limit",
  },
  {
    component: "IconToolRead",
    source: "bookOpen",
    meaning: "A tool call that reads files or data, not used in the room yet",
  },
  {
    component: "IconToolDelete",
    source: "trash2",
    meaning: "A tool call that deletes files, not used in the room yet",
  },
  {
    component: "IconToolMove",
    source: "arrowRightLeft",
    meaning: "A tool call that moves or renames files, not used in the room yet",
  },
  {
    component: "IconToolExecute",
    source: "terminal",
    meaning: "A tool call that runs a command, not used in the room yet",
  },
  {
    component: "IconToolThink",
    source: "lightbulb",
    meaning: "A tool call that thinks or plans, with no side effect, not used in the room yet",
  },
  {
    component: "IconToolSwitchMode",
    source: "toggleRight",
    meaning: "A tool call that switches the session's mode, not used in the room yet",
  },
  {
    component: "IconToolOther",
    source: "wrench",
    meaning: "Any other tool call, not used in the room yet",
  },
  {
    component: "IconToolEdit",
    source: "penLine",
    meaning: "A tool call that edits files, not used in the room yet",
  },
  {
    component: "IconToolSearch",
    source: "search",
    meaning: "A tool call that searches, not used in the room yet",
  },
  {
    component: "IconToolFetch",
    source: "website",
    meaning:
      "A tool call that fetches from the network, a web fetch or a web search, not used in the room yet",
  },
  { component: "IconArchived", source: "archive", meaning: "Archived: a conversation set aside" },
  {
    component: "IconSnooze",
    source: "alarmClock",
    meaning: "Snooze: a conversation set aside until a time, on the rail",
  },
  {
    component: "IconFileWord",
    source: "fileWord",
    meaning: "A Word document (.docx, .doc): the page with W on its tab",
  },
  {
    component: "IconFileExcel",
    source: "fileExcel",
    meaning: "An Excel workbook or a CSV table (.xlsx, .xls, .csv): the page with X on its tab",
  },
  {
    component: "IconFilePowerPoint",
    source: "filePowerPoint",
    meaning: "A PowerPoint deck (.pptx, .ppt): the page with P on its tab",
  },
  {
    component: "IconFilePdf",
    source: "filePdf",
    meaning: "A PDF: the page with PDF on its tab",
  },
  {
    component: "IconFileMarkdown",
    source: "fileMarkdown",
    meaning: "A Markdown file (.md): the page with MD on its tab",
  },
  {
    component: "IconFileEmail",
    source: "fileEmail",
    meaning: "An email (.eml, .msg): the page with an envelope on its tab",
  },
  {
    component: "IconFileGeneric",
    source: "fileGeneric",
    meaning: "Any other file: the page alone",
  },
  {
    component: "IconBrowser",
    source: "appWindow",
    meaning: "Browser: Clauseo's own browser, on this computer",
  },
  { component: "IconDownload", source: "download", meaning: "Download Chrome" },
  { component: "IconPageBack", source: "arrowLeft", meaning: "Back, in the browser panel" },
  { component: "IconPageForward", source: "arrowRight", meaning: "Forward, in the browser panel" },
  { component: "IconReload", source: "rotateCw", meaning: "Reload, in the browser panel" },
  {
    component: "IconExpand",
    source: "maximize2",
    meaning: "Expand: the browser over the whole window",
  },
  {
    component: "IconPadlock",
    source: "lock",
    meaning: "A secure page, before its address in the browser panel",
  },
  {
    component: "IconDocuments",
    source: "documents",
    meaning: "Documents: the matter's papers, the pane's first tab",
  },
  {
    component: "IconCopy",
    source: "copy",
    meaning: "Copy: an answer's or a code block's words to the clipboard",
  },
  { component: "IconInfo", source: "info", meaning: "More about it: an info tip" },
  { component: "IconSettings", source: "settings", meaning: "Settings, at the rail's foot" },
  { component: "IconSidebarLeft", source: "panelLeft", meaning: "Show or hide the sidebar" },
  { component: "IconSidebarRight", source: "panelRight", meaning: "Show or hide the documents" },
  { component: "IconPhone", source: "smartphone", meaning: "Clauseo on your phone, in Settings" },
  {
    component: "IconAttach",
    source: "paperclip",
    meaning: "Attach files: the composer's paperclip, files from the computer into the matter",
  },
] as const;
