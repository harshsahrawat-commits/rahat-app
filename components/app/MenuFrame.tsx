"use client";

/**
 * The side menu down the left of every page, staff and parent alike (the
 * owner, 7 October 2026; parents get the same menu, 26 October 2026;
 * docs/product-look.md, "The side menu"). This is its frame: at the top, the
 * Rahat name, which leads home, the bell for a side that has one
 * (components/app/Bell.tsx), and the button that collapses the menu to its
 * icons; then the places each side gives it; at the bottom, the person's name,
 * the rows each side gives it there, and Sign out. The staff side fills it in
 * components/app/SideMenu.tsx, the parent side in app/parent/ParentSideMenu.tsx.
 * Collapsed, the bell sits under the button that expands the menu.
 *
 * It opens expanded. Collapsing is each person's choice, remembered on that
 * computer in a cookie both layouts read (components/app/side-menu.ts), so the
 * menu arrives as it was left, on either side. On the staff side the person's
 * Quick links sit under the places (habits, the owner's Q2 a of 31 October
 * 2026), so nothing above them moves. Collapsed, a row's name appears
 * beside its icon on hover and keyboard focus, and Escape hides it.
 *
 * On a screen too short for every row, the current page's row is scrolled
 * into view when a page opens, so the chosen row is never the hidden one
 * (#1383; scrollToShow() in components/app/side-menu.ts).
 *
 * A page that needs the whole screen for a while folds the menu to its icons
 * without touching the person's own choice (components/app/wide-page.ts); the
 * button still opens it, and leaving that page brings back what they chose.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import MenuRow from "./MenuRow";
import SignOutButton from "./SignOutButton";
import { MENU_COPY, menuCookie, rowClass, scrollToShow, type IconMove } from "./side-menu";
import { WIDE_PAGE_EVENT, widePageOpen } from "./wide-page";

/** Whether the menu is collapsed, for the rows inside it. */
const Collapsed = createContext(false);

export default function MenuFrame({
  home,
  name,
  startCollapsed,
  places,
  foot,
  quickLinks = null,
  bell = null,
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
  /** The person's Quick links, under the places, on a side that has them (components/app/QuickLinks.tsx). */
  quickLinks?: React.ReactNode;
  /** The bell beside the Rahat name, on a side that has one. */
  bell?: React.ReactNode;
}) {
  const [chosen, setChosen] = useState(startCollapsed);
  // Folded by a page that needs the whole screen, and opened on it for now by
  // the menu's button; the person's own choice stays in `chosen` and its cookie.
  const [folded, setFolded] = useState(false);
  const [openForNow, setOpenForNow] = useState(false);
  const collapsed = folded ? !openForNow : chosen;
  const navRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  // Bring the current page's row into view when a page opens, on a screen
  // too short for every row (#1383). Only the menu's own list scrolls, never
  // the page. Collapsed, nothing scrolls, so there is nothing to bring. On the
  // parent side the rows arrive after the family is read, so until the
  // chosen row exists the list is watched, and once it is shown the watch
  // ends: after that the person scrolls the menu as they like.
  useEffect(() => {
    const box = scrollRef.current;
    if (collapsed || !box) return;
    function show(): boolean {
      const row = box!.querySelector<HTMLElement>('[aria-current="page"]');
      if (!row) return false;
      box!.scrollTop = scrollToShow(box!.getBoundingClientRect(), row.getBoundingClientRect(), box!.scrollTop);
      return true;
    }
    if (show()) return;
    const watch = new MutationObserver(() => {
      if (show()) watch.disconnect();
    });
    watch.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current"] });
    return () => watch.disconnect();
  }, [pathname, collapsed]);

  useEffect(() => {
    setFolded(widePageOpen());
    const hear = (e: Event) => {
      setFolded((e as CustomEvent<boolean>).detail === true);
      setOpenForNow(false);
    };
    window.addEventListener(WIDE_PAGE_EVENT, hear);
    return () => window.removeEventListener(WIDE_PAGE_EVENT, hear);
  }, []);

  function toggle() {
    // On a page that folded the menu, opening and closing it is for now only:
    // the person's choice and its cookie are left as they were, and come back
    // when they leave the page (Codex's review of #511).
    if (folded) {
      setOpenForNow((open) => !open);
      return;
    }
    const next = !chosen;
    setChosen(next);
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

  const toggleButton = (
    <button
      type="button"
      onClick={toggle}
      aria-label={collapsed ? MENU_COPY.expand : MENU_COPY.collapse}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-text/[0.06] hover:text-text active:bg-text/[0.12] cursor-pointer"
    >
      {collapsed ? <PanelLeftOpen size={22} strokeWidth={2} /> : <PanelLeftClose size={22} strokeWidth={2} />}
    </button>
  );

  return (
    <Collapsed.Provider value={collapsed}>
      <nav
        ref={navRef}
        aria-label={MENU_COPY.label}
        className={`sticky top-0 z-40 flex h-dvh shrink-0 flex-col gap-1 self-start border-r border-border bg-surface px-3.5 py-[18px] transition-[width] duration-200 ease-out print:hidden ${
          collapsed ? "w-[76px]" : "w-[280px]"
        }`}
      >
        {/* The panel the bell opens is placed from this row, so it is relative. */}
        <div
          className={`relative flex gap-1 pb-4 ${collapsed ? "flex-col items-center" : "min-h-[44px] items-center justify-between pl-2.5"}`}
        >
          {collapsed ? (
            toggleButton
          ) : (
            <Link
              href={home}
              aria-label={MENU_COPY.wordmark}
              className="inline-flex min-h-[44px] items-center font-wordmark font-semibold text-[24px] text-text leading-none tracking-tight"
            >
              Rahat
            </Link>
          )}
          {collapsed ? (
            bell
          ) : (
            <div className="flex items-center gap-1">
              {bell}
              {toggleButton}
            </div>
          )}
        </div>

        {/* Open, the places and the Quick links scroll together on a short
            screen, so the foot stays and no link or its Keep and Remove is
            cut off inside a small box; a soft shadow at the bottom edge says
            there is more (app/globals.css, .menu-scroll). Collapsed, nothing
            scrolls: the names beside the icons sit outside the menu, where a
            scrolling box would clip them. */}
        <div ref={scrollRef} className={collapsed ? "contents" : "menu-scroll -mx-1 flex min-h-0 flex-col gap-1 overflow-y-auto px-1"}>
          <ul className="flex flex-col gap-1">{places}</ul>

          {quickLinks}
        </div>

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

/** Whether the menu is collapsed, for a part of it drawn outside this file (the Quick links). */
export function useMenuCollapsed(): boolean {
  return useContext(Collapsed);
}

/** A row of the menu that leads to a place, raised when it is the page shown. */
export function MenuLink({
  href,
  icon,
  move,
  label,
  current = false,
  onPress,
  onNear,
}: {
  href: string;
  icon: LucideIcon;
  move: IconMove;
  label: string;
  current?: boolean;
  /** Something to do before the place opens (components/app/FeedbackLink.tsx). */
  onPress?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  /** The pointer or the keyboard has reached the row. */
  onNear?: () => void;
}) {
  const collapsed = useContext(Collapsed);
  return (
    <Link
      href={href}
      data-menu-row=""
      aria-current={current ? "page" : undefined}
      className={rowClass(current, collapsed)}
      onClick={onPress}
      onPointerEnter={onNear}
      onFocus={onNear}
    >
      <MenuRow icon={icon} move={move} label={label} current={current} collapsed={collapsed} />
    </Link>
  );
}
