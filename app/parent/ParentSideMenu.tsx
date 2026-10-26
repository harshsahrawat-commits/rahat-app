"use client";

/**
 * The side menu on the parent side: the same menu as the staff side (the
 * owner, 26 October 2026; docs/product-look.md, "The side menu"), in the frame
 * both share (components/app/MenuFrame.tsx). Home, then each of the parent's
 * children by name, then the school's Welcome guide once there is a child
 * (docs/admissions.md, step 11). At the foot, the address they sign in with,
 * My details, "Switch to staff side" for someone who is also on a school's
 * staff (never shown otherwise), and Sign out. The bell goes beside the Rahat
 * name when the home pages bring it.
 *
 * The children, and whether the person is also staff, come from GET
 * /api/parent/children, the endpoint the pages read, because the parent
 * surface reads nothing from the database itself (parent-view.test.ts, "the
 * parent surface's data path"). Every read of it is announced (FAMILY_READ in
 * parent-api.ts), so a child the parent has just said yes to appears here at
 * once. Until it answers, and if it fails, the menu offers Home, My details
 * and Sign out.
 */

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, Backpack, BookOpen, CircleUserRound, House } from "lucide-react";
import MenuFrame, { MenuLink } from "@/components/app/MenuFrame";
import { MENU_COPY } from "@/components/app/side-menu";
import { SIGN_OUT_COPY } from "@/components/app/sign-out-copy";
import { PARENT_COPY } from "./copy";
import { FAMILY_READ, fetchChildren, type FamilyRead } from "./parent-api";
import { childPath, GUIDE_PATH, menuChildren, parentPlace, type ChildRow } from "./parent-view";

export default function ParentSideMenu({ name, startCollapsed }: { name: string; startCollapsed: boolean }) {
  const [family, setFamily] = useState<{ children: ChildRow[]; staff: boolean }>({ children: [], staff: false });
  const place = parentPlace(usePathname() ?? "");

  useEffect(() => {
    // A failed read keeps what the menu already shows.
    function take(read: FamilyRead) {
      if (read.ok) setFamily({ children: menuChildren(read.value), staff: read.staff });
    }
    function onRead(e: Event) {
      take((e as CustomEvent<FamilyRead>).detail);
    }
    window.addEventListener(FAMILY_READ, onRead);
    void fetchChildren();
    return () => window.removeEventListener(FAMILY_READ, onRead);
  }, []);

  return (
    <MenuFrame
      home="/parent"
      name={name}
      startCollapsed={startCollapsed}
      places={
        <>
          <li>
            <MenuLink href="/parent" icon={House} move="hop" label={MENU_COPY.home} current={place?.kind === "home"} />
          </li>
          {family.children.map((child) => (
            <li key={child.id}>
              <MenuLink
                href={childPath(child.id)}
                icon={Backpack}
                move="lean"
                label={child.fullName}
                current={place?.kind === "child" && place.id === child.id}
              />
            </li>
          ))}
          {family.children.length > 0 ? (
            <li>
              <MenuLink href={GUIDE_PATH} icon={BookOpen} move="tilt" label={PARENT_COPY.guide.menu} current={place?.kind === "guide"} />
            </li>
          ) : null}
        </>
      }
      foot={
        <>
          <li>
            <MenuLink href="/parent/me" icon={CircleUserRound} move="grow" label={SIGN_OUT_COPY.myDetails} current={place?.kind === "me"} />
          </li>
          {family.staff ? (
            <li>
              <MenuLink href="/app" icon={ArrowLeftRight} move="slide" label={SIGN_OUT_COPY.toStaff} />
            </li>
          ) : null}
        </>
      }
    />
  );
}
