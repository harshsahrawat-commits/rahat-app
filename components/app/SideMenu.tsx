"use client";

/**
 * The side menu on the staff side, in place of the old header (the owner, 7
 * October 2026; docs/product-look.md, "The side menu"), in the frame both
 * sides share (components/app/MenuFrame.tsx). Beside the Rahat name, the bell
 * with what is waiting for the person and what is new for them
 * (components/app/Bell.tsx). The person's
 * places: Home, Students, and, for those who use them, Notices, Admissions
 * and School set-up. At the foot: My details, the parent side for someone who is both
 * (never the admin), then Sign out.
 *
 * Only the places a person can use appear, as in the header before it; the
 * pages themselves still refuse whoever is not theirs.
 */

import { usePathname } from "next/navigation";
import { ArrowLeftRight, CircleUserRound, ClipboardList, House, Megaphone, Settings, Users } from "lucide-react";
import Bell, { type BellInformation, type BellList } from "./Bell";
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
  /** Someone who may write a notice to anyone (notice_audiences()): Notices appears. */
  writesNotices: boolean;
  /** Also a parent of a child at a school using Rahat: the parent side appears (#202). */
  isParent: boolean;
  /** The menu was left collapsed on this computer. */
  startCollapsed: boolean;
  /** What is waiting for the person, for the bell; null when it could not be read. */
  bell: BellList | null;
  /** "For your information", for the bell's list; null when it could not be read. */
  information: BellInformation | null;
};

export default function SideMenu({
  name,
  school,
  isAdmin,
  runsAdmissions,
  writesNotices,
  isParent,
  startCollapsed,
  bell,
  information,
}: SideMenuProps) {
  const place = currentPlace(usePathname() ?? "", school);
  return (
    <MenuFrame
      home={`/${school}`}
      name={name}
      startCollapsed={startCollapsed}
      bell={<Bell list={bell} information={information} home={`/${school}`} school={school} />}
      places={
        <>
          <li>
            <MenuLink href={`/${school}`} icon={House} move="hop" label={MENU_COPY.home} current={place === "home"} />
          </li>
          <li>
            <MenuLink href={`/${school}/students`} icon={Users} move="lean" label={MENU_COPY.students} current={place === "students"} />
          </li>
          {writesNotices ? (
            <li>
              <MenuLink href={`/${school}/notices`} icon={Megaphone} move="call" label={MENU_COPY.notices} current={place === "notices"} />
            </li>
          ) : null}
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
