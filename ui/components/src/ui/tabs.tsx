import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import type { ReactNode, Ref } from "react";
import { cn } from "../lib/cn.ts";
import { tab, tabList, tabPlane } from "./recipes-controls.ts";

/** One tab: its words, an icon before them and a mark after them where it has them (the pane's Documents and
 * Browser; the yellow dot of a tab that waits on the lawyer). */
export type TabOption<V extends string> = {
  value: V;
  label: string;
  disabled?: boolean;
  icon?: ReactNode;
  mark?: ReactNode;
};

/** The sections of one screen, such as Settings. The arrows move between tabs and choose as they go; Home and End
 * reach the ends; Tab moves on into the chosen section. */
export const Tabs = BaseTabs.Root;

/** The row of tabs, on the bare ground. The chosen one stands raised as the current matter does, on a plane that
 * moves to the next tab on the spring, at once under reduced motion. */
export function TabsList<V extends string>({
  label,
  tabs,
  className,
}: {
  /** Names the row for assistive technology: "Settings". */
  label: string;
  tabs: readonly TabOption<V>[];
  className?: string;
}) {
  return (
    <BaseTabs.List aria-label={label} activateOnFocus className={cn(tabList, className)}>
      {tabs.map((t) => (
        <BaseTabs.Tab key={t.value} value={t.value} disabled={t.disabled ?? false} className={tab}>
          {t.icon}
          <span className="deva-nudge">{t.label}</span>
          {t.mark}
        </BaseTabs.Tab>
      ))}
      <BaseTabs.Indicator className={tabPlane} />
    </BaseTabs.List>
  );
}

/** One section's content. `keepMounted`: it stays (hidden) while another tab is in front, so what it holds keeps its
 * state, as the papers beside a helper and an interactive view's frame do. */
export function TabsPanel({
  value,
  className,
  children,
  keepMounted = false,
  alone = false,
  ref,
}: {
  value: string;
  className?: string;
  children: ReactNode;
  /** Kept on the page, hidden, while another tab is in front, so what it holds keeps its state. */
  keepMounted?: boolean;
  /** Shown with no tabs over it: no tab panel to assistive technology and no stop in the tab order; only a script
   * focuses it. */
  alone?: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <BaseTabs.Panel
      value={value}
      className={className}
      keepMounted={keepMounted}
      ref={ref}
      // Base UI takes these over its own: a tabpanel role, a tab stop, and a label from a tab there isn't
      {...(alone ? { role: undefined, tabIndex: -1, "aria-labelledby": undefined } : {})}
    >
      {children}
    </BaseTabs.Panel>
  );
}
