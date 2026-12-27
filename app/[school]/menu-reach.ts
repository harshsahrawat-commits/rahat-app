/**
 * Which of the side menu's places a member of staff has
 * (components/app/SideMenu.tsx): Your Class, Classes, Marks, Homework, Remarks,
 * Notices, Substitution, Timetable, Admissions, Salaries, Fees, Medical room and School set-up appear only to
 * those who use them. Board circulars has no row yet (it is reached from
 * the items and the principal's home), nor has Transport, nor Board
 * registration (it is reached from Students), but their places say who may pin
 * them and whom Rahat's bar may open them for.
 * The layout draws the menu and the Quick links from it, and Rahat's bar
 * opens only a page the person's own menu would lead to (lib/agent/pages.ts),
 * so the two never disagree.
 *
 * A failed read only leaves that place out, as it always has for the menu.
 *
 * Server-only.
 */

import type { QuickLinkReach } from "@/lib/habits/quick-links";
import { isAdminRole } from "@/lib/roles";
import { isCbse } from "@/lib/attendance-rules/setup";
import { isNoticeAudience } from "@/lib/notices/compose";
import type { createClient } from "@/lib/supabase/server";
import { seesClasses as classesFor } from "./classes/read";
import { entersTimetableAt } from "./admin/timetable/access";
import { arrangesCoverAt } from "./cover/read";
import { setsHomeworkAt } from "./homework/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Whether the person may write a notice to anyone, and whether the Notices
 * page is theirs: it is for whoever may write one, and stays with whoever
 * sent one in the last year (sent_notices()) or holds one from a colleague who
 * left (notices_held_for_me()) after their last Section, Class or group was
 * taken from them (#1682; readNoticesPage() in notices/read.ts asks the same).
 * The two lists are asked only of someone who may write to nobody.
 */
async function noticesAt(supabase: ServerSupabase, schoolId: string): Promise<Pick<QuickLinkReach, "writesNotices" | "opensNotices">> {
  const audiences = await supabase.rpc("notice_audiences", { s: schoolId });
  // An audience the database offers before this app has its words is left out, as the Notices page leaves it out.
  if (!audiences.error && (audiences.data ?? []).some((a) => isNoticeAudience(a.audience))) return { writesNotices: true, opensNotices: true };
  const [sent, held] = await Promise.all([
    supabase.rpc("sent_notices", { s: schoolId }).range(0, 0),
    supabase.rpc("notices_held_for_me", { s: schoolId }).range(0, 0),
  ]);
  return { writesNotices: false, opensNotices: [sent, held].some((list) => !list.error && (list.data ?? []).length > 0) };
}

/**
 * The person's places at this school. `role` is their staff role here;
 * `codes` the permission codes they hold, when the caller has them already
 * (lib/school/staff-actor.ts); otherwise they are read here (my_codes()), in
 * the same round as the rest. Admissions are the admin's by role; for the
 * rest the admin's codes count as anyone's, Remarks included (#1051).
 */
export async function readMenuReach(
  supabase: ServerSupabase,
  { schoolId, userId, role, codes, today }: { schoolId: string; userId: string; role: string | null; codes?: readonly string[]; today: string },
): Promise<QuickLinkReach> {
  const isAdmin = isAdminRole(role);
  // Classes, every Class's live view with its Sections' report cards inside,
  // is the principal's and the admin's (Harsh, 3 November 2026).
  const seesClasses = classesFor(role);
  const [read, notices, classTeacher, marking, seeing, setsHomework, teaching, paying, keeping, transporting, lending, arranging, timetabling, boards, school, nursing] = await Promise.all([
    // Admissions (docs/admissions.md) are set up by the admin and whoever
    // holds "admit children"; remarks need "Write remarks about children".
    codes ? Promise.resolve(null) : supabase.rpc("my_codes", { s: schoolId }),
    // Notices (docs/build-plan.md, decision 6) are for whoever may write one
    // to anyone: the database's own answer, notice_audiences(), since a head
    // of department writes to their subject's teachers with no tick. Whoever
    // may write to nobody keeps the place while they have a notice to open
    // (noticesAt(), #1682), asked here so nothing else waits for it.
    noticesAt(supabase, schoolId),
    // Your Class is for whoever is Class teacher of a Section today, and Marks
    // for whoever keeps a group's marks or sees published results, the same
    // answers the two pages read (the owner, 29 October 2026).
    supabase
      .from("responsibility_assignments")
      .select("id, staff!inner(user_id)")
      .eq("school_id", schoolId)
      .eq("code", "class_teacher")
      .eq("staff.user_id", userId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .limit(1),
    supabase.rpc("groups_i_mark"),
    supabase.rpc("groups_i_see_published"),
    // Homework, for whoever sets it for a class of this school today: its
    // teachers, and the substitute taking its lesson today. The database's own
    // answer, groups_i_set_homework(), which the page and set_homework() ask
    // too, answers for every school of theirs, so it is asked of this school's.
    setsHomeworkAt(supabase, schoolId).catch(() => false),
    // Remarks, with its picker, for whoever holds "Write remarks about
    // children" and is a Class teacher or teaches a group today, the lists
    // the picker shows (the owner, 30 October 2026).
    supabase.rpc("groups_i_teach"),
    // Salaries, every employee's pay, for whoever looks after salaries today,
    // whoever the admin let see them (audit F-017, b22) and the school's admin
    // (#1051): the database's own answer, schools_i_see_pay(), which the page
    // asks too and which payslips' read rule keeps (docs/pay.md; the owner's 3a).
    supabase.rpc("schools_i_see_pay"),
    // Fees, the school's fee plan, for whoever keeps fees and the admin while
    // the school uses Rahat's fees: the database's own answer,
    // schools_i_keep_fees(), which the fee tables' write rules keep
    // (docs/fees.md; the owner, 21 December 2026).
    supabase.rpc("schools_i_keep_fees"),
    // Transport, the school's buses, for whoever keeps transport and the admin
    // while the school uses it in Rahat: the database's own answer, which the
    // Transport pages ask too (docs/transport.md; the owner, 22 December 2026).
    supabase.rpc("schools_i_keep_transport"),
    // Library, the school's books and who has them, for whoever keeps the
    // library and the admin while the school uses Rahat's library: the
    // database's own answer, schools_i_keep_library(), which the library's
    // tables and functions keep (docs/library.md; the owner, 22 December 2026).
    supabase.rpc("schools_i_keep_library"),
    // Cover, who is away and who covers, for whoever arranges cover for some
    // Section of this school today: the Substitution in Charge of some Classes,
    // the principal for any Class without one, or the admin for every Section
    // (the owner, 13 December 2026). sections_i_arrange() answers for every
    // school of theirs, so it is asked of this school's Sections, as the
    // Substitution page asks it (docs/timetable.md; the owner's 3a). An admin
    // whose school has no Section yet gets no row.
    arrangesCoverAt(supabase, schoolId).catch(() => false),
    // Timetable, the weeks of their Classes, for the Timetable in Charge of
    // some Section of this school today (sections_i_timetable(), as their
    // Timetable page asks it; audit F-250). The admin enters every week in
    // School set-up, so is not asked.
    isAdmin ? Promise.resolve(false) : entersTimetableAt(supabase, schoolId).catch(() => false),
    // Board circulars, for whoever holds "Receive the board's circulars" at a
    // CBSE school: the database's own answer, boards_i_follow(), which the
    // circulars' read rule keeps (docs/board-circulars.md).
    supabase.rpc("boards_i_follow"),
    // ...and only when this school's own board is CBSE: boards_i_follow()
    // answers for all the person's schools, and the tick is on by kind in each.
    supabase.from("schools").select("board").eq("id", schoolId).maybeSingle(),
    // Medical room, each child's visit, for whoever works in the medical room
    // today: the database's own answer, schools_i_record_health(), which the
    // page asks too (lib/medical-room/reads.ts). The admin reads it without
    // working there, so is not asked (Harsh, 22 December 2026).
    isAdmin ? Promise.resolve(null) : supabase.rpc("schools_i_record_health"),
  ]);
  const held: readonly string[] | null = codes ?? (read && !read.error ? (read.data ?? []) : null);
  const runsAdmissions = isAdmin || Boolean(held?.includes("pupils.admit"));
  const isClassTeacher = !classTeacher.error && (classTeacher.data ?? []).length > 0;
  // The principal and the admin reach every Section's results through
  // Classes, so Marks is theirs only when they keep a group's marks
  // themselves (Harsh, 3 November 2026: one way to find results).
  const keepsMarks = !marking.error && (marking.data ?? []).length > 0;
  const seesResults = !seeing.error && (seeing.data ?? []).length > 0;
  const usesMarks = keepsMarks || (seesResults && !seesClasses);
  const writesRemarks = Boolean(held?.includes("remarks.write")) && (isClassTeacher || (!teaching.error && (teaching.data ?? []).length > 0));
  const looksAfterSalaries = !paying.error && (paying.data ?? []).includes(schoolId);
  const keepsFees = !keeping.error && (keeping.data ?? []).includes(schoolId);
  const keepsTransport = !transporting.error && (transporting.data ?? []).includes(schoolId);
  const keepsLibrary = !lending.error && (lending.data ?? []).includes(schoolId);
  const opensMedicalRoom = isAdmin || Boolean(nursing && !nursing.error && (nursing.data ?? []).includes(schoolId));
  // boards_i_follow() answers for all the person's schools, so this school's own tick and board are asked too.
  const cbse = !school.error && isCbse(school.data?.board);
  const followsBoard = Boolean(held?.includes("circulars.receive")) && !boards.error && (boards.data ?? []).length > 0 && cbse;
  return { isAdmin, runsAdmissions, registersBoard: runsAdmissions && cbse, isClassTeacher, seesClasses, usesMarks, setsHomework, writesRemarks, ...notices, looksAfterSalaries, keepsFees, keepsTransport, keepsLibrary, opensMedicalRoom, arrangesCover: arranging, entersTimetable: timetabling, followsBoard };
}
