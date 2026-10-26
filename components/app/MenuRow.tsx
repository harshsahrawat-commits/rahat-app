/**
 * What sits inside a row of the side menu: its icon, its word, and, when the
 * menu is collapsed, the name that appears beside the icon. Shared by the
 * menu's links (MenuLink in components/app/MenuFrame.tsx) and its Sign out
 * button (components/app/SignOutButton.tsx), so every row looks and behaves
 * alike.
 */

import type { LucideIcon } from "lucide-react";
import { iconClass, TIP, TIP_BUBBLE, type IconMove } from "./side-menu";

export default function MenuRow({
  icon: Icon,
  move,
  label,
  current = false,
  collapsed,
}: {
  icon: LucideIcon;
  move: IconMove;
  label: string;
  current?: boolean;
  collapsed: boolean;
}) {
  return (
    <>
      <Icon size={22} strokeWidth={2} className={iconClass(move, current)} />
      {/* Collapsed, the word stays for a screen reader and the tip shows it on screen. */}
      <span className={collapsed ? "sr-only" : "min-w-0 truncate"}>{label}</span>
      {collapsed ? (
        <span aria-hidden="true" className={TIP}>
          <span className={TIP_BUBBLE}>{label}</span>
        </span>
      ) : null}
    </>
  );
}
