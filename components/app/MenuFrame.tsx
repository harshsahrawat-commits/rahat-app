"use client";

/**
 * The side menu down the left of every page, staff and parent alike (the
 * owner, 7 October 2026; parents get the same menu, 26 October 2026;
 * docs/product-look.md, "The side menu"). This is its frame: at the top, the
 * Rahat name, which leads home, and the button that collapses the menu to its
 * icons; then the places each side gives it; at the bottom, the person's name,
 * the rows each side gives it there, and Sign out. The staff side fills it in
 * components/app/SideMenu.tsx, the parent side in app/parent/ParentSideMenu.tsx.
 *
 * It opens expanded. Collapsing is each person's choice, remembered on that
 * computer in a cookie both layouts read (components/app/side-menu.ts), so the
 * menu arrives as it was left, on either side. Collapsed, a row's name appears
 * beside its icon on hover and keyboard focus, and Escape hides it.
 */

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import MenuRow from "./MenuRow";
import SignOutButton from "./SignOutButton";
import { MENU_COPY, menuCookie, rowClass, type IconMove } from "./side-menu";

/** Whether the menu is collapsed, for the rows inside it. */
const Collapsed = createContext(false);

export default function MenuFrame({
  home,
  name,
  startCollapsed,
  places,
  foot,
}: {
  /** Where the Rahat name at the top leads: the person's home on this side. */
  home: string;
  /** The person's name (or what they sign in with), above the rows at the foot. */
  name: string;
  /** The menu was left collapsed on this computer. */
  startCollapsed: boolean;
  /** The person's places, as list items of MenuLink. */
  places: React.ReactNode;
  /** The rows at the foot above Sign out, as list items of MenuLink. */
  foot: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(startCollapsed);
  const navRef = useRef<HTMLElement>(null);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = menuCookie(next);
  }

  // Escape hides a name shown beside an icon; it comes back the next time the
  // pointer or the keyboard arrives at that row (WCAG 1.4.13, "dismissible").
  useEffect(() => {
    const nav = navRef.current;
    if (!collapsed || !nav) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      nav!
        .querySelectorAll<HTMLElement>("[data-menu-row]:hover, [data-menu-row]:focus-visible")
        .forEach((row) => row.setAttribute("data-hush", ""));
    }
    function onLeave(e: Event) {
      const row = (e.target as Element).closest?.("[data-menu-row]");
      const to = (e as PointerEvent | FocusEvent).relatedTarget as Node | null;
      if (row && !row.contains(to)) row.removeAttribute("data-hush");
    }
    document.addEventListener("keydown", onKey);
    nav.addEventListener("pointerout", onLeave);
    nav.addEventListener("focusout", onLeave);
    return () => {
      document.removeEventListener("keydown", onKey);
      nav.removeEventListener("pointerout", onLeave);
      nav.removeEventListener("focusout", onLeave);
    };
  }, [collapsed]);

  return (
    <Collapsed.Provider value={collapsed}>
      <nav
        ref={navRef}
        aria-label={MENU_COPY.label}
        className={`sticky top-0 z-40 flex h-dvh shrink-0 flex-col gap-1 self-start border-r border-border bg-surface px-3.5 py-[18px] transition-[width] duration-200 ease-out print:hidden ${
          collapsed ? "w-[76px]" : "w-[280px]"
        }`}
      >
        <div className={`flex min-h-[44px] items-center gap-2 pb-4 ${collapsed ? "justify-center" : "justify-between pl-2.5"}`}>
          {collapsed ? null : (
            <Link
              href={home}
              aria-label={MENU_COPY.wordmark}
              className="inline-flex min-h-[44px] items-center font-wordmark font-semibold text-[24px] text-text leading-none tracking-tight"
            >
              Rahat
            </Link>
          )}
          {/* The bell, with its count, goes here beside the Rahat name (the owner,
              26 October 2026). It arrives with the home pages. */}
          <button
            type="button"
            onClick={toggle}
            aria-label={collapsed ? MENU_COPY.expand : MENU_COPY.collapse}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-text/[0.06] hover:text-text active:bg-text/[0.12] cursor-pointer"
          >
            {collapsed ? <PanelLeftOpen size={22} strokeWidth={2} /> : <PanelLeftClose size={22} strokeWidth={2} />}
          </button>
        </div>

        <ul className="flex flex-col gap-1">{places}</ul>

        <div className="mt-auto border-t border-border pt-3">
          {collapsed ? null : <p className="truncate px-3 pb-1 text-[15px] leading-[1.5] text-muted">{name}</p>}
          <ul className="flex flex-col gap-1">
            {foot}
            <li>
              <SignOutButton collapsed={collapsed} />
            </li>
          </ul>
        </div>
      </nav>
    </Collapsed.Provider>
  );
}

/** A row of the menu that leads to a place, raised when it is the page shown. */
export function MenuLink({
  href,
  icon,
  move,
  label,
  current = false,
}: {
  href: string;
  icon: LucideIcon;
  move: IconMove;
  label: string;
  current?: boolean;
}) {
  const collapsed = useContext(Collapsed);
  return (
    <Link href={href} data-menu-row="" aria-current={current ? "page" : undefined} className={rowClass(current, collapsed)}>
      <MenuRow icon={icon} move={move} label={label} current={current} collapsed={collapsed} />
    </Link>
  );
}
