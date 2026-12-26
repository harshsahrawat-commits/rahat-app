import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AskRahat from "@/components/app/AskRahat";
import { speechIsOn } from "@/lib/speech/sarvam";
import PageMatchesAddress from "@/components/app/PageMatchesAddress";
import DueRunner from "@/components/app/DueRunner";
import NotFoundView, { NotFoundHeader } from "@/components/app/NotFoundView";
import RefusalView from "@/components/app/RefusalView";
import OnePageHeader from "@/components/app/OnePageHeader";
import MeetingSoonBar from "@/components/app/MeetingSoonBar";
import ReminderBar from "@/components/app/ReminderBar";
import SideMenu from "@/components/app/SideMenu";
import VisitRecorder from "@/components/app/VisitRecorder";
import YourBusOnly from "@/components/app/YourBusOnly";
import YourTimeOnly from "@/components/app/YourTimeOnly";
import { MENU_COOKIE, menuCollapsed } from "@/components/app/side-menu";
import { todayInIndia } from "@/lib/attendance/register";
import { formatIndianMobile } from "@/lib/contact";
import { dayInWords } from "@/lib/school/dates";
import { refusalWords } from "@/lib/school/refusal";
import { leaverForPage } from "@/lib/school/leaver-actor";
import { signedInAs } from "@/lib/school/signed-in-as";
import { DEFAULT_TERMS } from "@/lib/terms";
import { createClient } from "@/lib/supabase/server";
import { myBusSchools, mySchools, schoolBySlug, schoolExists, staffRoleIn } from "@/lib/supabase/access";
import { isAdminRole } from "@/lib/roles";
import { BELL_COPY, bellCount } from "@/lib/waiting/items";
import { dueReminder } from "@/lib/reminders/view";
import { schoolWords } from "./admin/school-words";
import { staffInformation } from "./information";
import { readMenuReach } from "./menu-reach";
import { readQuickLinks } from "./quick-links";
import { staffReminders } from "./reminders";
import { staffMeetingSlots } from "./meeting-slots";
import { staffWaiting } from "./waiting";

// The tab title follows what the layout shows. schoolBySlug() is cached per
// request, so this shares the layout's one query. A page beneath may still set
// its own title.
//
// Staff see the bell's count before it, "(2) Rahat", on every page beneath as
// well ("(2) Students — Rahat"), so a tab left open says that work waits (the
// owner, 26 October 2026). staffWaiting() is cached per request too, so the
// title, the bell and the home page share one read. A failed read leaves the
// count out of the title; the bell itself says it couldn't load.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: await titleFor(school),
    robots: { index: false, follow: false },
  };
}

async function titleFor(school: string): Promise<Metadata["title"]> {
  if (await schoolBySlug(school)) {
    const waiting = await staffWaiting(school).catch(() => null);
    const count = waiting ? bellCount(waiting.items, waiting.today) : 0;
    // A template, so the pages beneath that set their own title carry it too.
    return count > 0 ? { default: BELL_COPY.title(count, "Rahat"), template: BELL_COPY.title(count, "%s") } : "Rahat";
  }
  if ((await schoolOfMyBus(school)) || (await schoolLeft(school))) return "Rahat";
  return (await schoolExists(school)) ? "Not for you — Rahat" : "Page not found — Rahat";
}

/**
 * The school in the address, when it is one whose staff this person has left
 * (their last day has passed, #307), a driver's or a marshal's included. The
 * database no longer shows them that school, so its name comes from their own
 * staff row through my_schools() and my_bus_schools(); cached per request, so
 * the title and the page share one call.
 */
async function schoolLeft(slug: string) {
  return [...(await mySchools()), ...(await myBusSchools())].find((s) => s.slug === slug && s.hasLeft) ?? null;
}

/** The school in the address, when this person is its driver or its marshal today (docs/transport.md). */
async function schoolOfMyBus(slug: string) {
  return (await myBusSchools()).find((s) => s.slug === slug && !s.hasLeft) ?? null;
}

export default async function SchoolLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;

  // Middleware already enforces auth, but the layout double-checks so server
  // components downstream can safely assume a `user` value exists.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // `!user` only. This used to refuse an account with no email as well, which
  // sent it to /sign-in, from where the middleware sends a signed-in person
  // straight back: a loop. Staff sign in by email today, but an account made
  // from a phone number has none, and having no email is not a reason to be
  // signed out. Whether this person belongs to this school is decided below.
  if (!user) {
    redirect("/sign-in");
  }

  // The [school] in the address must be one this person belongs to. `schools`
  // RLS is is_school_staff(id), so a slug that is another school's, one whose
  // staff they have left, mistyped, or not a school at all (`/login`) comes
  // back null. Since 3 October 2026 the answer is honest (#228, the owner's
  // decision for everyone, other schools' staff included): a leaver is told
  // their time there has ended; a school that exists says the page is not for
  // them and who they are signed in as; only an address that names no school
  // says "This page doesn't exist." The refusal names nothing about the other
  // school.
  //
  // The not-found view is RETURNED here, never raised with notFound(). A
  // notFound() thrown from a layout with no Suspense above it escapes the server
  // render, and Next answers with a bare `<html id="__next_error__">` shell that
  // carries no stylesheet: the page paints as unstyled HTML (vercel/next.js
  // #62228, open since 14.1; #98954 on 15.5; #98295 on 16, so upgrading does not
  // help). A not-found.tsx cannot rescue it either: a boundary never catches its
  // own segment's layout. The cost is an HTTP 200 on a page that is noindex.
  //
  // This is NOT what keeps data safe. Next builds the page beneath a layout
  // whether or not the layout renders `children`, so that page still runs. Every
  // page scopes its reads by the signed-in person's own school, and RLS enforces
  // it; what goes unshown here is the person's own data, never another school's.
  const found = await schoolBySlug(school);
  if (!found) {
    // A driver or a marshal (Harsh, 22 December 2026) sees their own bus and
    // nothing else of the school, which is why schoolBySlug() finds nothing
    // for them: no side menu, no bell, no Rahat bar (./your-bus). One who is
    // also a parent gets the way to the parent side.
    if (await schoolOfMyBus(school)) {
      const family = await supabase.rpc("parent_children_display");
      return (
        <>
          <OnePageHeader parentSide={!family.error && (family.data ?? []).length > 0} />
          <main id="main">
            <YourBusOnly school={school}>{children}</YourBusOnly>
          </main>
        </>
      );
    }
    // A member of staff whose last day has passed (left_on, by the date in
    // India) is told so, by name of the school, instead of shown its pages (the
    // owner, 3 October 2026). Since #307 the database shows them nothing of the
    // school, so this is asked before whether the address is a school at all.
    const left = await schoolLeft(school);
    // In the days after their last day (the school's leaver_access_days, two
    // unless School set-up says otherwise; the leaving plan, Part 9), they
    // see Your time at the school instead, and only it: their payslips,
    // their own files and messages to the office, with no side menu, no
    // Rahat bar and nothing of any child or colleague (./your-time).
    if (left && (await leaverForPage(school))) {
      return (
        <>
          {/* Your time's pages are left and gone back to as well (#1657). */}
          <PageMatchesAddress />
          <OnePageHeader />
          <main id="main">
            <YourTimeOnly school={school}>{children}</YourTimeOnly>
          </main>
        </>
      );
    }
    if (left) {
      const lastDay = left.leftOn ?? "";
      const words = refusalWords(
        { why: "left_school", school: left.name, lastDay: dayInWords(lastDay) ?? lastDay },
        { as: "unknown" },
      );
      return (
        <>
          <NotFoundHeader />
          <main id="main">
            <RefusalView words={words} signOutInstead />
          </main>
        </>
      );
    }
    if (await schoolExists(school)) {
      const who = await signedInAs(supabase, user.id);
      const words = refusalWords({ why: who.as === "staff" ? "other_school" : "staff_only" }, who);
      return (
        <>
          <NotFoundHeader />
          <main id="main">
            <RefusalView words={words} />
          </main>
        </>
      );
    }
    return (
      <>
        <NotFoundHeader />
        <main id="main">
          <NotFoundView actionLabel="Home" />
        </main>
      </>
    );
  }

  // One read of this person's account kind in THIS school (the one in the
  // address), after the membership check above: the admin gets School set-up
  // in the side menu.
  const role = await staffRoleIn(found.id);
  const isAdmin = isAdminRole(role);
  // The side menu shows the person's name, and the parent side to someone who
  // is also a parent (never the admin). A failed read of either only leaves
  // the menu plainer; the page is not stopped for it. The places the person
  // has (Your Class, Classes, Marks, Remarks, Notices, Substitution, Admissions,
  // Salaries, School set-up) are read beside them (./menu-reach.ts); Rahat's
  // bar reads the same.
  const today = todayInIndia();
  const [me, family, reach] = await Promise.all([
    supabase.from("staff").select("full_name").eq("school_id", found.id).eq("user_id", user.id).maybeSingle(),
    isAdmin ? Promise.resolve(null) : supabase.rpc("parent_children_display"),
    readMenuReach(supabase, { schoolId: found.id, userId: user.id, role, today }),
  ]);
  const { runsAdmissions, isClassTeacher, seesClasses, usesMarks, setsHomework, writesRemarks, writesNotices, looksAfterSalaries, keepsFees, keepsTransport, keepsLibrary, opensMedicalRoom, arrangesCover, entersTimetable } = reach;
  const fallbackName = user.email || (user.phone ? formatIndianMobile(user.phone) : "");
  // Whether the person left the menu collapsed on this computer, read here so
  // the menu is drawn that way from the start.
  const startCollapsed = menuCollapsed((await cookies()).get(MENU_COOKIE)?.value);
  // What is waiting for the person, and what is new for them, for the bell
  // (./waiting.ts, ./information.ts); reading the second records the visit, so
  // every page counts as being in Rahat. A failed read shows that part of the
  // bell as "Couldn't load", never as nothing there, and does not stop the
  // page. The person's Quick links too (./quick-links.ts): a failed read only
  // leaves them out of the menu, as with the menu's rows. The person's due
  // reminders too, for the bar across the top (./reminders.ts, shared with
  // the bell's read): a failed read leaves the bar out, and the bell says
  // it couldn't load. Today's meetings too, for the bar ten minutes before
  // one (./meeting-slots.ts, shared with the list's read), the same way.
  const [waiting, information, words, quickLinks, reminders, meetings] = await Promise.all([
    staffWaiting(school).catch(() => null),
    staffInformation(school).catch(() => null),
    // The school's words for Class and Section, for Classes' row; a failed
    // read leaves Rahat's own word, "Classes".
    seesClasses ? schoolWords(found.id).catch(() => null) : Promise.resolve(null),
    readQuickLinks(supabase, found.id, school, reach, role).catch((e) => {
      console.error("[quick-links] read failed:", e);
      return null;
    }),
    staffReminders(school).catch((e: unknown) => {
      console.error("[reminders] read failed:", e instanceof Error ? e.message : "error");
      return null;
    }),
    staffMeetingSlots(school).catch((e: unknown) => {
      console.error("[meetings] today's read failed:", e instanceof Error ? e.message : "error");
      return null;
    }),
  ]);

  // The menu down the left and the page beside it, across the whole width of
  // the screen (the owner, 7 October 2026, and 21 September 2026).
  return (
    <div className="flex min-h-dvh">
      <SideMenu
        name={me.data?.full_name || fallbackName}
        school={school}
        schoolId={found.id}
        quickLinks={quickLinks} reach={reach}
        isAdmin={isAdmin}
        runsAdmissions={runsAdmissions}
        isClassTeacher={isClassTeacher}
        classes={seesClasses ? (words?.terms.Classes ?? DEFAULT_TERMS.Classes) : null}
        usesMarks={usesMarks}
        setsHomework={setsHomework}
        writesRemarks={writesRemarks}
        writesNotices={writesNotices}
        looksAfterSalaries={looksAfterSalaries}
        keepsFees={keepsFees}
        keepsTransport={keepsTransport}
        keepsLibrary={keepsLibrary}
        opensMedicalRoom={opensMedicalRoom}
        arrangesCover={arrangesCover}
        entersTimetable={entersTimetable}
        isParent={Boolean(family && !family.error && (family.data ?? []).length > 0)}
        startCollapsed={startCollapsed}
        bell={waiting}
        information={information}
      />
      <main id="main" className="min-w-0 flex-1">
        {/* Across the top of every page, kept there as it scrolls: a meeting
            from ten minutes before until it ends, with Join
            (components/app/MeetingSoonBar.tsx), and the person's due
            reminders until Done (components/app/ReminderBar.tsx), which
            reads the page again when the next one is due. */}
        <div className="sticky top-0 z-20 print:hidden">
          {meetings ? <MeetingSoonBar slots={meetings.slots} readAt={meetings.readAt} /> : null}
          {reminders ? (
            <ReminderBar
              school={school}
              due={reminders.due.map((r) => dueReminder(r, reminders.today))}
              nextAt={reminders.nextAt}
              readAt={reminders.readAt}
            />
          ) : null}
        </div>
        {/* The Ask Rahat box across the top of every page, and ⌘K or
            Ctrl+K (the owner's answer 7 b; components/app/AskRahat.tsx).
            Only here, after the check that the person is staff of this
            school; the route checks again before Rahat reads anything.
            Its microphone shows only where the server can hear. */}
        <AskRahat
          ask={{ endpoint: "/api/rahat", body: { school } }}
          chats={`/${school}/chats`}
          voice={speechIsOn() ? { schoolId: found.id, side: "staff" } : null}
        />
        {children}
      </main>
      {/* Habits' recorder: which screen this member of staff opened, once it
          is on screen (docs/habits.md). Only here, after the check that
          the person is staff of this school; it draws nothing. */}
      <VisitRecorder schoolId={found.id} />
      {/* The person's due scheduled tasks, run now that they are here
          (step 16b, lib/agent/due.ts). It draws nothing; the route checks
          again that the person is staff of this school. */}
      <DueRunner school={school} />
      {/* A page left while it was loading is never drawn over the one
          gone back to (#1657). It draws nothing. */}
      <PageMatchesAddress />
    </div>
  );
}
