"use client";

/**
 * The side menu on the parent side: the same menu as the staff side (the
 * owner, 26 October 2026; docs/product-look.md, "The side menu"), in the frame
 * both share (components/app/MenuFrame.tsx). Home, then each of the parent's
 * children by name, then, once there is a child, the family's Notices of the
 * last year (#448), Messages (every conversation with the school; requests,
 * the owner's answer 20 of 9 November 2026), the Calendar (the family's own and their Classes' school
 * calendar as two tabs; the My calendar plan, pull request 4) and the school's Welcome
 * guide (docs/admissions.md, step 11). At the foot, the name the school
 * recorded for them (the address they sign in with until that is known, #446),
 * Your chats with Rahat and My memory once there is a child (their own notes; the memory plan, pull
 * request 5), Feedback and ideas once there is a child (what they tell the Rahat team; docs/adapting-plan.md,
 * section 5.8), My details, "Staff side" for someone who is also on a school's
 * staff (never shown otherwise), and Sign out. The bell sits beside the
 * Rahat name, as on the staff side, with every child's "Waiting for you" and
 * "For your information" (ParentLists.tsx); its Clear and Clear all go through
 * the parent endpoints, and each school's items are new from that school's
 * visit.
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
import { ArrowLeftRight, Backpack, BookMarked, BookOpen, CalendarDays, CircleUserRound, House, LibraryBig, Mail, Megaphone, MessageSquareHeart, MessagesSquare, ReceiptIndianRupee } from "lucide-react";
import MenuFrame, { MenuLink } from "@/components/app/MenuFrame";
import Bell from "@/components/app/Bell";
import { MENU_COPY } from "@/components/app/side-menu";
import { SIGN_OUT_COPY } from "@/components/app/sign-out-copy";
import { PARENT_COPY } from "./copy";
import { FAMILY_READ, fetchChildren, type FamilyRead } from "./parent-api";
import { CALENDAR_PATH, CHATS_PATH, childPath, FEEDBACK_PATH, FEES_PATH, GUIDE_PATH, LIBRARY_PATH, MEMORY_PATH, menuChildren, MESSAGES_PATH, NOTICES_PATH, parentPlace, rahatOn, type ChildRow } from "./parent-view";
import ListClearButton, { ListClearAllButton } from "./ListClearButton";
import { useParentLists } from "./ParentLists";

export default function ParentSideMenu({ name, startCollapsed }: { name: string; startCollapsed: boolean }) {
  const [family, setFamily] = useState<{ children: ChildRow[]; staff: boolean; name?: string }>({ children: [], staff: false });
  const place = parentPlace(usePathname() ?? "");
  const { lists } = useParentLists();
  const read = lists?.ok ? lists.value : null;

  useEffect(() => {
    // A failed read keeps what the menu already shows.
    function take(read: FamilyRead) {
      if (read.ok) setFamily({ children: menuChildren(read.value), staff: read.staff, name: read.name });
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
      name={family.name ?? name}
      startCollapsed={startCollapsed}
      bell={
        // Nothing until the first read answers, so a bell never shows "Couldn't load" while it is on its way.
        lists === null ? null : (
          <Bell
            list={read ? { today: read.today, items: read.waiting } : null}
            information={read ? { newSince: null, items: read.information } : null}
            showDay
            home="/parent"
            clearFor={(item) => (
              <ListClearButton item={{ schoolId: schoolOf(item), key: item.key, what: item.what }} />
            )}
            clearAllFor={(items, heading) => (
              <ListClearAllButton items={items.map((item) => ({ schoolId: schoolOf(item), key: item.key }))} heading={heading} />
            )}
          />
        )
      }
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
              <MenuLink href={NOTICES_PATH} icon={Megaphone} move="call" label={PARENT_COPY.notices.menu} current={place?.kind === "notices"} />
            </li>
          ) : null}
          {family.children.length > 0 ? (
            <li>
              <MenuLink href={MESSAGES_PATH} icon={Mail} move="fly" label={MENU_COPY.messages} current={place?.kind === "messages"} />
            </li>
          ) : null}
          {family.children.length > 0 ? (
            <li>
              <MenuLink href={CALENDAR_PATH} icon={CalendarDays} move="page" label={PARENT_COPY.calendar.menu} current={place?.kind === "calendar"} />
            </li>
          ) : null}
          {/* Only once a child's school keeps fees in Rahat (fees_on(); docs/fees.md, part 6, check 10). */}
          {family.children.some((c) => c.fees) ? (
            <li>
              <MenuLink href={FEES_PATH} icon={ReceiptIndianRupee} move="count" label={PARENT_COPY.fees.menu} current={place?.kind === "fees"} />
            </li>
          ) : null}
          {/* Only once a child's school keeps its library in Rahat (library_on(); docs/library.md, part 10). */}
          {family.children.some((c) => c.library) ? (
            <li>
              <MenuLink href={LIBRARY_PATH} icon={LibraryBig} move="lift" label={PARENT_COPY.library.menu} current={place?.kind === "library"} />
            </li>
          ) : null}
          {family.children.length > 0 ? (
            <li>
              <MenuLink href={GUIDE_PATH} icon={BookOpen} move="tilt" label={PARENT_COPY.guide.menu} current={place?.kind === "guide"} />
            </li>
          ) : null}
        </>
      }
      foot={
        <>
          {/* Rahat answers a parent at a school of their children (memory_side_open), as their diary is kept there:
              while a child of theirs is still at a school (docs/leaving-plan.md, Part 8). */}
          {rahatOn(family.children) ? (
            <li>
              <MenuLink href={CHATS_PATH} icon={MessagesSquare} move="talk" label={MENU_COPY.chats} current={place?.kind === "chats"} />
            </li>
          ) : null}
          {/* A diary is kept where the parent has a child still at the school (memory_side_open). */}
          {rahatOn(family.children) ? (
            <li>
              <MenuLink href={MEMORY_PATH} icon={BookMarked} move="lift" label={PARENT_COPY.memory.menu} current={place?.kind === "memory"} />
            </li>
          ) : null}
          {/* A parent sends feedback where they have a child still at the school (send_feedback), read by the Rahat team alone (docs/adapting-plan.md, section 5.8). */}
          {rahatOn(family.children) ? (
            <li>
              <MenuLink href={FEEDBACK_PATH} icon={MessageSquareHeart} move="beat" label={MENU_COPY.feedback} current={place?.kind === "feedback"} />
            </li>
          ) : null}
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

/** The school an item of the parent's lists belongs to (lib/parent/waiting.ts). */
function schoolOf(item: object): string {
  return "schoolId" in item && typeof item.schoolId === "string" ? item.schoolId : "";
}
