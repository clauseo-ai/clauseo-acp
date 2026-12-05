// SPDX-License-Identifier: ISC
// Attach's glyph, copied from https://github.com/lucide-icons/lucide icons/ at 1.66.0 (lucide-static@1.66.0's
// paperclip.svg: one stroke, a clip's three loops on the diagonal) and re-cut on 5 Dec 2026 on a 20 px grid for a 1.5 px
// stroke: its points scaled about the centre by 0.725, as IconCopy's and IconSettings' were; a clip's loops are its
// shape, so its arcs stay round. Licence: LICENSES/ISC-lucide.txt. icons.tsx re-exports it, and names.ts lists it.
import { Icon, type IconProps } from "./icon.tsx";

/** Attach files: the composer's paperclip, which brings files from the computer into the matter (source: paperclip,
 * Lucide paperclip at 1.66.0) */
export function IconAttach(props: IconProps) {
  return (
    <Icon {...props}>
      <path
        d="M12.9 5.65l-6.1 6.225a1.45 1.45 0 0 0 2.051 2.051l6.1-6.225a2.9 2.9 0 1 0-4.101-4.101l-6.075 6.199a4.35 4.35 0 1 0 6.152 6.152l6.075-6.199"
        vectorEffect="non-scaling-stroke"
      />
    </Icon>
  );
}
