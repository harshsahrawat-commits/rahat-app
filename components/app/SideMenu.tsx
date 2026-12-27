"use client";

/**
 * The side menu on the staff side, in place of the old header (the owner, 7
 * October 2026; docs/product-look.md, "The side menu"), in the frame both
 * sides share (components/app/MenuFrame.tsx). Beside the Rahat name, the bell
 * with what is waiting for the person and what is new for them
 * (components/app/Bell.tsx). The person's
 * places: Home, Students, Messages, the Calendar, Workspace, Leave, and, for
 * those who use them, Your Class, Classes, Marks, Remarks, Notices, Cover,
 * Admissions, Salaries, Fees, Transport, Library, Medical room and School set-up. At the
 * foot: Your chats (their chats with Rahat; the Rahat bar, pull request 7),
 * My memory (everything the person noted; the memory plan, pull
 * request 5), My pay (their own salary; docs/pay.md), My details, the parent
 * side for someone who is both (never the admin), then Sign out.
 *
 * Only the places a person can use appear, as in the header before it; the
 * pages themselves still refuse whoever is not theirs.
 *
 * Under the places, the person's Quick links (components/app/QuickLinks.tsx;
 * habits, the owner's Q2 a of 31 October 2026), so nothing above them moves.
 */

import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BookMarked,
  BookOpenText,
  BusFront,
  CalendarClock,
  CalendarDays,
  CircleUserRound,
  ClipboardList,
  Contact,
  Stethoscope,
  Banknote,
  ReceiptIndianRupee,
  FolderOpen,
  GraduationCap,
  House,
  LibraryBig,
  Luggage,
  Mail,
  Megaphone,
  MessageSquareHeart,
  MessageSquareText,
  MessagesSquare,
  NotebookPen,
  Puzzle,
  School,
  ScrollText,
  Settings,
  UserRoundCheck,
  Users,
  Wallet,
} from "lucide-react";
import Bell, { type BellInformation, type BellList } from "./Bell";
import type { QuickLink, QuickLinkReach } from "@/lib/habits/quick-links";
import MenuFrame, { MenuLink } from "./MenuFrame";
import QuickLinks from "./QuickLinks";
import { SIGN_OUT_COPY } from "./sign-out-copy";
import { currentPlace, MENU_COPY } from "./side-menu";

type SideMenuProps = {
  /** The person's name (or, without one, their email or phone), above My details. */
  name: string;
  school: string;
  /** The school's id, for the Quick links' changes. */
  schoolId: string;
  /** The person's Quick links (app/[school]/quick-links.ts); null when they could not be read, and the menu goes without. Beside them, what the person's menu reaches (app/[school]/menu-reach.ts): "Pin" is offered only on a page their Quick links can show. */
  quickLinks: QuickLink[] | null; reach: QuickLinkReach;
  /** The school's admin: School set-up appears. */
  isAdmin: boolean;
  /** The admin, or someone who holds "admit children": Admissions appears (docs/admissions.md, step 6). */
  runsAdmissions: boolean;
  /** Class teacher of a Section today: Your Class appears, everything about that Section (the owner, 29 October 2026). */
  isClassTeacher: boolean;
  /**
   * The school's own word for its Classes ("Classes", "Grades" or
   * "Standards"; lib/terms.ts), for the principal and the admin: Classes
   * appears, every Class's live view with its Sections' report cards inside
   * (Harsh, 3 November 2026). Null for everyone else.
   */
  classes: string | null;
  /**
   * Someone who keeps the marks of a group, or sees published results
   * (groups_i_mark(), groups_i_see_published()): Marks appears. Not the
   * principal or the admin who keeps no group's marks: Classes holds every
   * Section's results for them (Harsh, 3 November 2026).
   */
  usesMarks: boolean;
  /** Someone who sets a class homework today, its teacher or that day's substitute (groups_i_set_homework()): Homework appears (docs/homework.md). */
  setsHomework: boolean;
  /**
   * Someone who holds "Write remarks about children" and is a Class teacher
   * or teaches a group today: Remarks appears, with its picker (the owner, 30
   * October 2026). The principal and counsellor write from a child's page.
   */
  writesRemarks: boolean;
  /** Someone who may write a notice to anyone, sent one in the last year or holds one from a colleague who left (#1682): Notices appears. */
  opensNotices: boolean;
  /** Someone who looks after or sees salaries (schools_i_see_pay()): Salaries appears, every employee's pay (docs/pay.md). */
  looksAfterSalaries: boolean;
  /** Someone who keeps fees, or the admin, at a school using Rahat's fees (schools_i_keep_fees()): Fees appears, every child's fees by Class and the school's fee plan (docs/fees.md). */
  keepsFees: boolean;
  /** Someone who keeps transport, or the admin, at a school using Rahat's transport (schools_i_keep_transport()): Transport appears, the buses, their routes and the children on them (docs/transport.md). */
  keepsTransport: boolean;
  /** Someone who keeps the library, or the admin, at a school using Rahat's library (schools_i_keep_library()): Library appears, the school's books and who has them (docs/library.md). */
  keepsLibrary: boolean;
  /** Someone who works in the medical room (schools_i_record_health()), or the admin, who only reads it: Medical room appears, each child's visit (Harsh, 22 December 2026). */
  opensMedicalRoom: boolean;
  /** Someone who arranges cover for a Section of this school (sections_i_arrange()): Cover appears, who is away and who covers (docs/timetable.md). */
  arrangesCover: boolean;
  /**
   * The Timetable in Charge of some Section of this school, not its admin
   * (sections_i_timetable(); audit F-250): Timetable appears, the weeks of
   * their Classes. The admin enters every week in School set-up.
   */
  entersTimetable: boolean;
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
  schoolId,
  quickLinks, reach,
  isAdmin,
  runsAdmissions,
  isClassTeacher,
  classes,
  usesMarks,
  setsHomework,
  writesRemarks,
  opensNotices,
  looksAfterSalaries,
  keepsFees,
  keepsTransport,
  keepsLibrary,
  opensMedicalRoom,
  arrangesCover,
  entersTimetable,
  isParent,
  startCollapsed,
  bell,
  information,
}: SideMenuProps) {
  const found = currentPlace(usePathname() ?? "", school);
  // A Section's results opened from its card in Classes belong to Classes
  // for someone whose menu has no Marks.
  const place = found === "marks" && !usesMarks && classes ? "classes" : found;
  return (
    <MenuFrame
      home={`/${school}`}
      name={name}
      startCollapsed={startCollapsed}
      bell={<Bell list={bell} information={information} home={`/${school}`} school={school} />}
      quickLinks={quickLinks ? <QuickLinks schoolId={schoolId} links={quickLinks} reach={reach} /> : null}
      places={
        <>
          <li>
            <MenuLink href={`/${school}`} icon={House} move="hop" label={MENU_COPY.home} current={place === "home"} />
          </li>
          {/* Second, under Home: being a Class teacher is a big responsibility (the owner, 29 October 2026). */}
          {isClassTeacher ? (
            <li>
              <MenuLink href={`/${school}/your-class`} icon={GraduationCap} move="tip" label={MENU_COPY.yourClass} current={place === "yourClass"} />
            </li>
          ) : null}
          {/* The principal's and the admin's: every Class, then its Sections, each Section's live view with its report cards inside (Harsh, 3 November 2026). */}
          {classes ? (
            <li>
              <MenuLink href={`/${school}/classes`} icon={School} move="rise" label={classes} current={place === "classes"} />
            </li>
          ) : null}
          <li>
            <MenuLink href={`/${school}/students`} icon={Users} move="lean" label={MENU_COPY.students} current={place === "students"} />
          </li>
          {/* Everyone's: the school's staff today, each name opening that person's page, which every employee reads (Harsh's answer (a), 14 December 2026). */}
          <li>
            <MenuLink href={`/${school}/staff`} icon={Contact} move="lift" label={MENU_COPY.staff} current={place === "staff"} />
          </li>
          {usesMarks ? (
            <li>
              <MenuLink href={`/${school}/marks`} icon={NotebookPen} move="write" label={MENU_COPY.marks} current={place === "marks"} />
            </li>
          ) : null}
          {setsHomework ? (
            <li>
              <MenuLink href={`/${school}/homework`} icon={BookOpenText} move="page" label={MENU_COPY.homework} current={place === "homework"} />
            </li>
          ) : null}
          {writesRemarks ? (
            <li>
              <MenuLink href={`/${school}/remarks`} icon={MessageSquareText} move="nod" label={MENU_COPY.remarks} current={place === "remarks"} />
            </li>
          ) : null}
          {opensNotices ? (
            <li>
              <MenuLink href={`/${school}/notices`} icon={Megaphone} move="call" label={MENU_COPY.notices} current={place === "notices"} />
            </li>
          ) : null}
          {/* Everyone's: every conversation they sent or received, with colleagues, the office and families (requests; the owner's answer 20, 9 November 2026). */}
          <li>
            <MenuLink href={`/${school}/messages`} icon={Mail} move="fly" label={MENU_COPY.messages} current={place === "messages"} />
          </li>
          {/* Everyone's: the Calendar, with My calendar and the whole school's as tabs (the owner, 30 October and 6 November 2026). */}
          <li>
            <MenuLink href={`/${school}/calendar`} icon={CalendarDays} move="page" label={MENU_COPY.calendar} current={place === "calendar"} />
          </li>
          {/* Everyone's: each member of staff's own documents and those shared with them (documents' core, 2 November 2026). */}
          <li>
            <MenuLink href={`/${school}/workspace`} icon={FolderOpen} move="open" label={MENU_COPY.workspace} current={place === "workspace"} />
          </li>
          {arrangesCover ? (
            <li>
              <MenuLink href={`/${school}/cover`} icon={UserRoundCheck} move="step" label={MENU_COPY.cover} current={place === "cover"} />
            </li>
          ) : null}
          {entersTimetable ? (
            <li>
              <MenuLink href={`/${school}/timetable`} icon={CalendarClock} move="page" label={MENU_COPY.timetable} current={place === "timetable"} />
            </li>
          ) : null}
          {/* Everyone's: her days left, Apply and her own leave, and for whoever approves leave, what waits for their decision (docs/leave.md; the owner, 17 November 2026). */}
          <li>
            <MenuLink href={`/${school}/leave`} icon={Luggage} move="roll" label={MENU_COPY.leave} current={place === "leave"} />
          </li>
          {/* Everyone's: the rules the school's heads agreed, the ones for each person; the admin reads and corrects them all (audit F-045; Harsh's answer a, 8 December 2026). */}
          <li>
            <MenuLink href={`/${school}/rules`} icon={ScrollText} move="unroll" label={MENU_COPY.rules} current={place === "rules"} />
          </li>
          {runsAdmissions ? (
            <li>
              <MenuLink href={`/${school}/admissions`} icon={ClipboardList} move="tilt" label={MENU_COPY.admissions} current={place === "admissions"} />
            </li>
          ) : null}
          {looksAfterSalaries ? (
            <li>
              <MenuLink href={`/${school}/salaries`} icon={Banknote} move="count" label={MENU_COPY.salaries} current={place === "salaries"} />
            </li>
          ) : null}
          {keepsFees ? (
            <li>
              <MenuLink href={`/${school}/fees`} icon={ReceiptIndianRupee} move="count" label={MENU_COPY.fees} current={place === "fees"} />
            </li>
          ) : null}
          {keepsTransport ? (
            <li>
              <MenuLink href={`/${school}/transport`} icon={BusFront} move="drive" label={MENU_COPY.transport} current={place === "transport"} />
            </li>
          ) : null}
          {keepsLibrary ? (
            <li>
              <MenuLink href={`/${school}/library`} icon={LibraryBig} move="lift" label={MENU_COPY.library} current={place === "library"} />
            </li>
          ) : null}
          {opensMedicalRoom ? (
            <li>
              <MenuLink href={`/${school}/medical-room`} icon={Stethoscope} move="beat" label={MENU_COPY.medicalRoom} current={place === "medicalRoom"} />
            </li>
          ) : null}
          {isAdmin ? (
            <li>
              <MenuLink href={`/${school}/admin`} icon={Settings} move="turn" label={MENU_COPY.setUp} current={place === "setUp"} />
            </li>
          ) : null}
          {/* The admin's alone: she asks Rahat for a change to her school in her own words (docs/fit-my-school.md; decision card D-0010). */}
          {isAdmin ? (
            <li>
              <MenuLink href={`/${school}/fit`} icon={Puzzle} move="tip" label={MENU_COPY.fit} current={place === "fit"} />
            </li>
          ) : null}
        </>
      }
      foot={
        <>
          {/* Everyone's: their own chats with Rahat of the last 30 days, only theirs to read (the owner's answer 8, 4 November 2026). */}
          <li>
            <MenuLink href={`/${school}/chats`} icon={MessagesSquare} move="talk" label={MENU_COPY.chats} current={place === "chats"} />
          </li>
          <li>
            <MenuLink href={`/${school}/memory`} icon={BookMarked} move="lift" label={SIGN_OUT_COPY.myMemory} current={place === "memory"} />
          </li>
          {/* Everyone's: their own salary, month by month, with each payslip; never anyone else's (docs/pay.md; the owner's 1b and 3a). */}
          <li>
            <MenuLink href={`/${school}/pay`} icon={Wallet} move="fill" label={MENU_COPY.myPay} current={place === "pay"} />
          </li>
          {/* Everyone's: what they tell the Rahat team, read by the Rahat team alone and never by anyone at the school (docs/adapting-plan.md, section 5.8; the owner, 28 November 2026). */}
          <li>
            <MenuLink href={`/${school}/feedback`} icon={MessageSquareHeart} move="beat" label={MENU_COPY.feedback} current={place === "feedback"} />
          </li>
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
