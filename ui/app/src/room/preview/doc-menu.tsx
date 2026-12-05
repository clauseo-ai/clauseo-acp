// Every open document in one menu (room-pane.tsx): at the end of the pane's row of tabs, shown only while the row holds
// more than it can show, so a document whose tab stands past the pane's edge is one press away. Its press brings the
// document to the front, as its tab's would.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { pw } from "@clauseo/components/lib/words-preview.ts";
import { fileTypeIcon } from "@clauseo/components/icons/file-type.ts";
import { IconMore } from "@clauseo/components/icons/icons.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@clauseo/components/ui/menu.tsx";
import { createElement } from "react";

export function DocMenu({
  docs,
  onPick,
}: {
  docs: readonly { readonly file: string; readonly name: string }[];
  onPick: (file: string) => void;
}) {
  const { lang } = useDisplay();
  const label = pw(lang, "All open documents");
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            kind="quiet"
            size="small"
            shape="icon"
            className="pane-doc-menu data-popup-open:bg-press"
          />
        }
        aria-label={label}
        title={label}
        data-testid="doc-menu"
      >
        <IconMore size={16} />
      </MenuTrigger>
      <MenuPopup align="end">
        {docs.map((d) => (
          <MenuItem
            key={d.file}
            label={d.name}
            icon={createElement(fileTypeIcon(d.name), { size: 16 })}
            onClick={() => onPick(d.file)}
          />
        ))}
      </MenuPopup>
    </Menu>
  );
}
