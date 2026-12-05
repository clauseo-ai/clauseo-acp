// SPDX-License-Identifier: ISC
// The web tools' glyphs, copied from https://github.com/lucide-icons/lucide icons/ at 1.66.0 (commit
// a630cec77eac6568b989e87e4947a8bfe45caacd) and re-cut on 3 Nov 2026 on a 20 px grid for a 1.5 px stroke with square
// ends and sharp joins, each drawn over its source and checked against it. Licence: LICENSES/ISC-lucide.txt.
// icons.tsx re-exports them, and names.ts lists them.
import { Icon, type IconProps } from "./icon.tsx";

/** The browser, Clauseo's own on this computer (source: appWindow, Lucide app-window at 1.66.0: a window with its top
 * bar, corners drawn square; the bar's ticks at x.75, so each 1.5 px stroke starts on a pixel at 1x) */
export function IconBrowser(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.75 4.25h14.5v11.5H2.75z" vectorEffect="non-scaling-stroke" />
      <path d="M2.75 7.25h14.5" vectorEffect="non-scaling-stroke" />
      <path d="M5.75 4.25v3" vectorEffect="non-scaling-stroke" />
      <path d="M8.75 4.25v3" vectorEffect="non-scaling-stroke" />
    </Icon>
  );
}

/** Download, the browser's one download (source: download, Lucide download at 1.66.0: an arrow into a tray, the
 * shaft stopping short of the head; the shaft and the tray's sides at x.75 and its floor at y.75, so each 1.5 px
 * stroke starts on a pixel at 1x, the arrow centred over the tray) */
export function IconDownload(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.75 3.5V11" vectorEffect="non-scaling-stroke" />
      <path d="M6.25 8.5L9.75 12l3.5-3.5" vectorEffect="non-scaling-stroke" />
      <path d="M3.75 12.25v4.5h12v-4.5" vectorEffect="non-scaling-stroke" />
    </Icon>
  );
}

/** Back, in the browser panel: the page before (source: arrowLeft, Lucide arrow-left at 1.66.0: the shaft and the
 * head, square ends; the shaft on y 10, the head's tip at x 3.75) */
export function IconPageBack(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M16.25 10H3.75" vectorEffect="non-scaling-stroke" />
      <path d="M9.25 4.5L3.75 10l5.5 5.5" vectorEffect="non-scaling-stroke" />
    </Icon>
  );
}

/** Forward, in the browser panel: the page after (source: arrowRight, Lucide arrow-right at 1.66.0, mirrored from
 * IconPageBack) */
export function IconPageForward(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.75 10h12.5" vectorEffect="non-scaling-stroke" />
      <path d="M10.75 4.5l5.5 5.5-5.5 5.5" vectorEffect="non-scaling-stroke" />
    </Icon>
  );
}

/** Reload, in the browser panel: the page again (source: rotateCw, Lucide rotate-cw at 1.66.0: the open circle and
 * its arrowhead at the upper right, scaled to the 20 px grid) */
export function IconReload(props: IconProps) {
  return (
    <Icon {...props}>
      <path
        d="M16.75 10a6.75 6.75 0 1 1-6.75-6.75c1.9 0 3.7.78 5 2.1l1.75 1.65"
        vectorEffect="non-scaling-stroke"
      />
      <path d="M16.75 3.25V7h-3.75" vectorEffect="non-scaling-stroke" />
    </Icon>
  );
}

/** A secure page, before its address in the browser panel (source: lock, Lucide lock at 1.66.0: the body and the
 * shackle, corners drawn square, smaller than the Safe workspace's own lock so it reads beside an address) */
export function IconPadlock(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.25 9.25h11.5v8H4.25z" vectorEffect="non-scaling-stroke" />
      <path d="M6.75 9.25V6.5a3.25 3.25 0 0 1 6.5 0v2.75" vectorEffect="non-scaling-stroke" />
    </Icon>
  );
}

/** Expand, in the browser panel: the browser over the whole window (source: maximize2, Lucide maximize-2 at 1.66.0:
 * two corners pointing out along the diagonal, square ends) */
export function IconExpand(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12.25 3.75h4v4" vectorEffect="non-scaling-stroke" />
      <path d="M16.25 3.75l-5 5" vectorEffect="non-scaling-stroke" />
      <path d="M7.75 16.25h-4v-4" vectorEffect="non-scaling-stroke" />
      <path d="M3.75 16.25l5-5" vectorEffect="non-scaling-stroke" />
    </Icon>
  );
}
