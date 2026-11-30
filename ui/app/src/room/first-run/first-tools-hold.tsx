// First start's suggested tools' place (first-tools.tsx), held while the step's chunk, its sheet (first-tools-sheet.ts)
// or the host's list of tools is on its way: an empty block as tall as the step's frame (first-launch.css'
// .fl-research-hold), so the folder's buttons under it don't move down when the step comes. Read aloud as nothing. In
// the room's first load, so the first screen draws it before the step's chunk lands.
export function ToolsHold() {
  return <div className="fl-research-hold" aria-hidden="true" data-testid="first-tools-hold" />;
}
