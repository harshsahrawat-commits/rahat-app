"use client";

/**
 * The menu down the left of every staff page, in place of the old header
 * (the owner, 7 October 2026; docs/product-look.md, "The side menu"). At the
 * top, the Rahat name, which leads home, and the button that collapses the
 * menu to its icons. Then the person's places: Home, Students, and, for those
 * who use them, Admissions and School set-up. At the bottom, the person's
 * name, My details, the parent side for someone who is both (never the
 * admin), and Sign out.
 *
 * It opens expanded. Collapsing is each person's choice, remembered on that
 * computer in a cookie the layout reads (components/app/side-menu.ts), so the
 * menu arrives as it was left. Collapsed, a row's name appears beside its icon
 * on hover and keyboard focus, and Escape hides it.
 *
 * Only the places a person can use appear, as in the header before it; the
 * pages themselves still refuse whoever is not theirs.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  CircleUserRound,
  ClipboardList,
  House,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import MenuRow from "./MenuRow";
import { SIGN_OUT_COPY } from "./sign-out-copy";
import SignOutButton from "./SignOutButton";
import { currentPlace, MENU_COPY, menuCookie, rowClass, type IconMove } from "./side-menu";

type SideMenuProps = {
  /** The person's name (or, without one, their email or phone), above My details. */
  name: string;
  school: string;
  /** The school's admin: School set-up appears. */
  isAdmin: boolean;
  /** The admin, or someone who holds "admit children": Admissions appears (docs/admissions.md, step 6). */
  runsAdmissions: boolean;
  /** Also a parent of a child at a school using Rahat: the parent side appears (#202). */
  isParent: boolean;
  /** The menu was left collapsed on this computer. */
  startCollapsed: boolean;
};

export default function SideMenu({ name, school, isAdmin, runsAdmissions, isParent, startCollapsed }: SideMenuProps) {
  const [collapsed, setCollapsed] = useState(startCollapsed);
  const navRef = useRef<HTMLElement>(null);
  const place = currentPlace(usePathname() ?? "", school);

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

  const row = { collapsed };
  return (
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
            href={`/${school}`}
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

      <ul className="flex flex-col gap-1">
        <li>
          <MenuLink href={`/${school}`} icon={House} move="hop" label={MENU_COPY.home} current={place === "home"} {...row} />
        </li>
        <li>
          <MenuLink href={`/${school}/students`} icon={Users} move="lean" label={MENU_COPY.students} current={place === "students"} {...row} />
        </li>
        {runsAdmissions ? (
          <li>
            <MenuLink href={`/${school}/admissions`} icon={ClipboardList} move="tilt" label={MENU_COPY.admissions} current={place === "admissions"} {...row} />
          </li>
        ) : null}
        {isAdmin ? (
          <li>
            <MenuLink href={`/${school}/admin`} icon={Settings} move="turn" label={MENU_COPY.setUp} current={place === "setUp"} {...row} />
          </li>
        ) : null}
      </ul>

      <div className="mt-auto border-t border-border pt-3">
        {collapsed ? null : <p className="truncate px-3 pb-1 text-[15px] leading-[1.5] text-muted">{name}</p>}
        <ul className="flex flex-col gap-1">
          <li>
            <MenuLink href={`/${school}/me`} icon={CircleUserRound} move="grow" label={SIGN_OUT_COPY.myDetails} current={place === "me"} {...row} />
          </li>
          {/* The admin is a separate account, so never offered the parent side (the owner, 3 October 2026). */}
          {isParent && !isAdmin ? (
            <li>
              <MenuLink href="/parent" icon={ArrowLeftRight} move="slide" label={SIGN_OUT_COPY.toParent} {...row} />
            </li>
          ) : null}
          <li>
            <SignOutButton inMenu={row} />
          </li>
        </ul>
      </div>
    </nav>
  );
}

function MenuLink({
  href,
  icon,
  move,
  label,
  current = false,
  collapsed,
}: {
  href: string;
  icon: LucideIcon;
  move: IconMove;
  label: string;
  current?: boolean;
  collapsed: boolean;
}) {
  return (
    <Link href={href} data-menu-row="" aria-current={current ? "page" : undefined} className={rowClass(current, collapsed)}>
      <MenuRow icon={icon} move={move} label={label} current={current} collapsed={collapsed} />
    </Link>
  );
}
