"use client";

/**
 * The side menu on the staff side, in place of the old header (the owner, 7
 * October 2026; docs/product-look.md, "The side menu"), in the frame both
 * sides share (components/app/MenuFrame.tsx). The person's places: Home,
 * Students, and, for those who use them, Admissions and School set-up. At the
 * foot: My details, the parent side for someone who is both (never the
 * admin), then Sign out.
 *
 * Only the places a person can use appear, as in the header before it; the
 * pages themselves still refuse whoever is not theirs.
 */

import { usePathname } from "next/navigation";
import { ArrowLeftRight, CircleUserRound, ClipboardList, House, Settings, Users } from "lucide-react";
import MenuFrame, { MenuLink } from "./MenuFrame";
import { SIGN_OUT_COPY } from "./sign-out-copy";
import { currentPlace, MENU_COPY } from "./side-menu";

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
  const place = currentPlace(usePathname() ?? "", school);
  return (
    <MenuFrame
      home={`/${school}`}
      name={name}
      startCollapsed={startCollapsed}
      places={
        <>
          <li>
            <MenuLink href={`/${school}`} icon={House} move="hop" label={MENU_COPY.home} current={place === "home"} />
          </li>
          <li>
            <MenuLink href={`/${school}/students`} icon={Users} move="lean" label={MENU_COPY.students} current={place === "students"} />
          </li>
          {runsAdmissions ? (
            <li>
              <MenuLink href={`/${school}/admissions`} icon={ClipboardList} move="tilt" label={MENU_COPY.admissions} current={place === "admissions"} />
            </li>
          ) : null}
          {isAdmin ? (
            <li>
              <MenuLink href={`/${school}/admin`} icon={Settings} move="turn" label={MENU_COPY.setUp} current={place === "setUp"} />
            </li>
          ) : null}
        </>
      }
      foot={
        <>
          <li>
            <MenuLink href={`/${school}/me`} icon={CircleUserRound} move="grow" label={SIGN_OUT_COPY.myDetails} current={place === "me"} />
          </li>
          {/* The admin is a separate account, so never offered the parent side (the owner, 3 October 2026). */}
          {isParent && !isAdmin ? (
            <li>
              <MenuLink href="/parent" icon={ArrowLeftRight} move="slide" label={SIGN_OUT_COPY.toParent} />
            </li>
          ) : null}
        </>
      }
    />
  );
}
