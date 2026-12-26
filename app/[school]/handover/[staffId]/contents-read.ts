/**
 * What each part of a leaver's handover package holds (L16c of
 * docs/leaving-plan.md, Part 10), read as the person looking at the package:
 * every read goes through their own sign-in, so the database's rules decide
 * what comes back. Mr Verma, who teaches 6-A from Friday 1 January, sees
 * 6-A's tests because he teaches it. The admin, whom the table rules show
 * published tests only, reads a class's tests through handover_class_tests(),
 * every one she made by her last day (Harsh, 13 December 2026). A failed read throws (readData): a
 * part that came back quietly empty would tell the new holder there is
 * nothing to pick up.
 *
 * Server-only.
 */

import { addDays } from "@/lib/attendance/register";
import { readSectionView } from "@/app/[school]/classes/read";
import { readTermAttendance } from "@/app/[school]/classes/section-parts";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { readSectionRules } from "@/app/[school]/your-class/attendance-rules-read";
import { describeGroups, readGroupTests, type MarkGroup } from "@/app/[school]/marks/read";
import { GUIDE_BUCKET } from "@/lib/school/welcome-guide-rules";
import { LINK_SECONDS } from "@/lib/school/welcome-guide";
import {
  attendanceItem,
  bookListItem,
  childNoticeOpenUntil,
  childRemarksItem,
  childrenItem,
  CONTENTS_WORDS,
  documentsItem,
  healthItem,
  jobsItem,
  leaveItem,
  openItem,
  requestsItem,
  sectionTestsItem,
  warningsItem,
  periodsItem,
  opensTest,
  remarksItem,
  testItems,
  type BookListView,
  type HeldTest,
  type HoldItem,
  type LessonRow,
} from "@/lib/leaving/handover-contents";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { coverTitleOn } from "@/lib/requests/cover";
import { isAdminRole } from "@/lib/roles";

/**
 * The person looking. `seesOpenRemarks`: a remark not yet shared is read only by its writer and the child's Class
 * teacher (policy remarks_read), so the admin, unless she is the leaver herself, gets no count of them; a class part
 * still counts her own where she keeps the class's marks (readClassPart()), because she writes its remarks too.
 */
export type ContentsViewer = StaffActor & {
  isAdmin: boolean;
  seesOpenRemarks: boolean;
  /**
   * A message is read only by whoever asked it and whoever it is with now (requests_i_see()): the admin reads those
   * with a department or the office and those sent to her, never one sent to a teacher. Her reads still go through,
   * and, unless she is the leaver herself, a line says who sees the rest.
   */
  seesMessages: boolean;
};

/** The person looking at the package of the leaver `leaverId`, as the contents need them. */
export function contentsViewer(actor: StaffActor, leaverId: string): ContentsViewer {
  const isAdmin = isAdminRole(actor.role);
  const seesOwn = !isAdmin || actor.staffId === leaverId;
  return { ...actor, isAdmin, seesOpenRemarks: seesOwn, seesMessages: seesOwn };
}

/** The lessons of a class running today, with their period's name and times. */
async function readPeriods(actor: StaffActor, groupId: string, today: string): Promise<LessonRow[]> {
  const { supabase, schoolId } = actor;
  const lessons =
    readData(
      await supabase
        .from("lessons")
        .select("weekday, period_id")
        .eq("school_id", schoolId)
        .eq("teaching_group_id", groupId)
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  const periodIds = [...new Set(lessons.map((l) => l.period_id))];
  if (periodIds.length === 0) return [];
  const periods = readData(await supabase.from("timetable_periods").select("id, name, starts_at, ends_at").eq("school_id", schoolId).in("id", periodIds)) ?? [];
  const periodOf = new Map(periods.map((p) => [p.id, p] as const));
  return lessons.flatMap((l) => {
    const p = periodOf.get(l.period_id);
    return p ? [{ weekday: l.weekday, periodName: p.name, startsAt: p.starts_at, endsAt: p.ends_at }] : [];
  });
}

/** The children of a class today. */
async function readChildren(actor: StaffActor, groupId: string, today: string): Promise<string[]> {
  const { supabase, schoolId } = actor;
  const members =
    readData(
      await supabase
        .from("subject_enrollments")
        .select("student_id")
        .eq("school_id", schoolId)
        .eq("teaching_group_id", groupId)
        .eq("status", "active")
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  return [...new Set(members.map((m) => m.student_id))];
}

/**
 * The children of a class today, and which of them have a remark from the person looking in its subject, not yet
 * shared. Only their own remarks count, as on the remarks page: a Class teacher can read colleagues' remarks on her
 * Section's children, which are not hers to write.
 */
async function readRemarksDue(actor: StaffActor, group: MarkGroup, today: string): Promise<{ children: string[]; withRemark: Set<string> }> {
  const { supabase, schoolId } = actor;
  const children = await readChildren(actor, group.id, today);
  if (children.length === 0) return { children, withRemark: new Set() };
  const remarks =
    readData(
      await supabase
        .from("remarks")
        .select("student_id")
        .eq("school_id", schoolId)
        .eq("subject_id", group.subjectId)
        .eq("writer_staff_id", actor.staffId)
        .is("shared_at", null)
        .in("student_id", children),
    ) ?? [];
  return { children, withRemark: new Set(remarks.map((r) => r.student_id)) };
}

/** The current book list of each Class named, with a short-lived link to each page. */
export async function readBookLists(actor: StaffActor, classLevelIds: readonly string[]): Promise<BookListView[]> {
  const { supabase, schoolId } = actor;
  if (classLevelIds.length === 0) return [];
  const [rowsRes, classesRes] = await Promise.all([
    supabase
      .from("class_book_lists")
      .select("class_level_id, list_id, n, storage_path, uploaded_at")
      .eq("school_id", schoolId)
      .in("class_level_id", [...classLevelIds])
      .order("uploaded_at", { ascending: false }),
    supabase.from("class_levels").select("id, name").eq("school_id", schoolId).in("id", [...classLevelIds]),
  ]);
  const rows = readData(rowsRes) ?? [];
  const className = new Map((readData(classesRes) ?? []).map((c) => [c.id, c.name] as const));
  // The newest upload of a Class is its book list; the earlier ones are records.
  const current = new Map<string, string>();
  for (const r of rows) if (!current.has(r.class_level_id)) current.set(r.class_level_id, r.list_id);
  const pages = rows.filter((r) => current.get(r.class_level_id) === r.list_id);
  const links = new Map<string, string>();
  if (pages.length > 0) {
    // The rows came through the person's own read; only then does the server make links to their pages.
    try {
      const { data, error } = await createAdminClient()
        .storage.from(GUIDE_BUCKET)
        .createSignedUrls(
          pages.map((p) => p.storage_path),
          LINK_SECONDS,
        );
      // Without links the book list still shows how many pages it has; the log says why the pages are missing.
      if (error) console.error("[handover] Couldn't make book list links:", error.message);
      for (const l of data ?? []) if (l.path && l.signedUrl) links.set(l.path, l.signedUrl);
    } catch (err) {
      console.error("[handover] Couldn't make book list links:", err);
    }
  }
  return [...current.entries()].map(([classLevelId, listId]) => {
    const mine = pages.filter((p) => p.class_level_id === classLevelId && p.list_id === listId);
    return {
      className: className.get(classLevelId) ?? "",
      uploadedAt: mine.reduce((at, p) => (p.uploaded_at > at ? p.uploaded_at : at), mine[0]?.uploaded_at ?? ""),
      pages: mine.map((p) => ({ n: p.n, url: links.get(p.storage_path) ?? null })),
    };
  });
}

/**
 * Notices sent to a class, to its Sections or to their children, and messages about the Sections or the children,
 * as the person may read them.
 */
export async function readOpen(
  actor: ContentsViewer,
  slug: string,
  groupId: string | null,
  sectionIds: readonly string[],
  today: string,
  childIds: readonly string[] = [],
  heading?: string,
): Promise<HoldItem> {
  const { supabase, schoolId } = actor;
  const select = "id, title, due_on, withdrawn_at, closed_at";
  const [byGroup, bySection, byChild, aboutChild, messages] = await Promise.all([
    groupId
      ? supabase.from("notices").select(select).eq("school_id", schoolId).eq("teaching_group_id", groupId).is("withdrawn_at", null).gte("due_on", today).then(readData)
      : [],
    sectionIds.length > 0
      ? supabase.from("notices").select(select).eq("school_id", schoolId).in("section_id", [...sectionIds]).is("withdrawn_at", null).gte("due_on", today).then(readData)
      : [],
    childIds.length > 0
      ? supabase
          .from("notices")
          .select(`${select}, sent_at, asks_reply`)
          .eq("school_id", schoolId)
          .in("student_id", [...childIds])
          .is("withdrawn_at", null)
          // A notice closed past its deadline (should-have a46) takes no more replies.
          .is("closed_at", null)
          // A notice to one child may ask its family to reply, until seven days after it was sent or its deadline if
          // later (repliesCloseOn(), as reply_to_notice() holds it): keep any that could still be open.
          .or(`due_on.gte.${today},and(asks_reply.is.true,sent_at.gte.${addDays(today, -8)})`)
          .then(readData)
      : [],
    childIds.length > 0
      ? supabase
          .from("requests")
          .select("id, title, asker_name, state, last_message_at, about_on, closes_by, sent_on")
          .eq("school_id", schoolId)
          .in("about_student_id", [...childIds])
          .eq("state", "open")
          .then(readData)
      : [],
    sectionIds.length > 0
      ? supabase
          .from("requests")
          .select("id, title, asker_name, state, last_message_at, about_on, closes_by, sent_on")
          .eq("school_id", schoolId)
          .in("about_section_id", [...sectionIds])
          .eq("state", "open")
          .then(readData)
      : [],
  ]);
  const notices = [
    ...[...(byGroup ?? []), ...(bySection ?? [])].map((n) => ({ id: n.id, title: n.title, dueOn: n.due_on, withdrawnAt: n.withdrawn_at, closedAt: n.closed_at })),
    // A child's notice that asks for a reply stays open until replies close.
    ...(byChild ?? []).map((n) => ({
      id: n.id,
      title: n.title,
      dueOn: n.due_on,
      withdrawnAt: n.withdrawn_at,
      closedAt: n.closed_at,
      openUntil: childNoticeOpenUntil({ asksReply: n.asks_reply, sentAt: n.sent_at, dueOn: n.due_on }),
    })),
  ];
  return openItem(
    slug,
    notices,
    // A substitution request left open reads by its day once that day has passed, as on every screen (#753).
    [...(messages ?? []), ...(aboutChild ?? [])].map((m) => ({
      id: m.id,
      title: coverTitleOn({ title: m.title, closesBy: m.closes_by === "register" ? "register" : null, aboutOn: m.about_on, sentOn: m.sent_on }, today),
      askerName: m.asker_name,
      state: m.state,
      lastMessageAt: m.last_message_at,
    })),
    today,
    heading,
    actor.seesMessages,
  );
}

/** A class's tests on a leaver's handover as the admin reads them: every one she made by her last day, published or not. */
async function readHandoverTests(actor: StaffActor, leaverId: string, groupId: string): Promise<HeldTest[]> {
  const rows = readData(await actor.supabase.rpc("handover_class_tests", { p_school: actor.schoolId, p_leaver: leaverId, p_group: groupId })) ?? [];
  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    conductedOn: t.conducted_on,
    publishedAt: t.published_at,
    sharedAt: t.shared_at,
    counts: { marked: t.marked, absent: t.absent, missing: t.total - t.marked - t.absent, total: t.total },
  }));
}

/** Whether the person keeps a class's marks themselves (they teach it with "enter marks"). */
async function keepsMarksOf(actor: StaffActor, groupId: string): Promise<boolean> {
  const own = readData(await actor.supabase.rpc("groups_i_mark")) ?? [];
  return own.includes(groupId);
}

/**
 * A class part: its periods, this session's tests held and to come, the remarks still to write, its Class's book
 * list, and the notices and messages about it still open.
 */
export async function readClassPart(viewer: ContentsViewer, slug: string, group: MarkGroup, today: string, leaverId: string): Promise<HoldItem[]> {
  const keeps = viewer.isAdmin ? await keepsMarksOf(viewer, group.id) : true;
  const [lessons, tests, remarks, books, open] = await Promise.all([
    readPeriods(viewer, group.id, today),
    viewer.isAdmin && !keeps ? readHandoverTests(viewer, leaverId, group.id) : readGroupTests(viewer, group.id),
    // An admin who keeps the class's marks writes its remarks too, and reads her own.
    viewer.seesOpenRemarks || keeps
      ? readRemarksDue(viewer, group, today)
      : readChildren(viewer, group.id, today).then((children) => ({ children, withRemark: null })),
    readBookLists(viewer, group.classLevelIds),
    readOpen(
      viewer,
      slug,
      group.id,
      group.sections.map((s) => s.id),
      today,
    ),
  ]);
  return [
    periodsItem(lessons),
    ...testItems(slug, tests, today, (t) => opensTest(t, viewer.isAdmin, keeps)),
    remarksItem(`/${slug}/remarks/groups/${group.id}`, remarks.children, remarks.withRemark),
    bookListItem(books),
    open,
  ];
}

/**
 * Every attendance rule the Class had this session: a changed rule is saved as a new row and the old one marked
 * removed, and a warning sent under the old one keeps pointing at it.
 */
async function readRuleIds(actor: StaffActor, classLevelId: string, sessionId: string): Promise<string[]> {
  const rules =
    readData(
      await actor.supabase.from("attendance_rules").select("id").eq("school_id", actor.schoolId).eq("session_id", sessionId).eq("class_level_id", classLevelId),
    ) ?? [];
  return rules.map((r) => r.id);
}

/** Documents for some children asked for and not issued, or sent for signing and not signed. */
async function readWaitingDocuments(actor: StaffActor, childIds: readonly string[]) {
  const { supabase, schoolId } = actor;
  if (childIds.length === 0) return [];
  const [asked, signings] = await Promise.all([
    supabase.from("document_issue_requests").select("title, student_id, sent_at").eq("school_id", schoolId).in("student_id", [...childIds]).is("closed_at", null).then(readData),
    // Only the signings still waiting, joined to their documents, so the request never carries every document ever issued.
    supabase
      .from("document_signings")
      .select("sent_at, issued_documents!inner(title, student_id)")
      .eq("school_id", schoolId)
      .in("issued_documents.student_id", [...childIds])
      .is("completed_at", null)
      .is("withdrawn_at", null)
      .then(readData),
  ]);
  return [
    ...(asked ?? []).flatMap((a) => (a.student_id ? [{ kind: "asked" as const, title: a.title, studentId: a.student_id, on: a.sent_at }] : [])),
    ...(signings ?? []).flatMap((g) => {
      const d = g.issued_documents;
      return d?.student_id ? [{ kind: "signing" as const, title: d.title, studentId: d.student_id, on: g.sent_at }] : [];
    }),
  ];
}

/**
 * A Class teacher part: the Section's tests this session class by class, the remarks about each child as a whole
 * still to write, the Class's book list, the families' messages and notices still open, the children with their
 * roll numbers, health notes to know, attendance this term and open warnings, leave told ahead, and documents
 * waiting to be issued or signed.
 */
export async function readClassTeacherPart(viewer: ContentsViewer, slug: string, sectionId: string, today: string, leaverId: string): Promise<HoldItem[]> {
  const { supabase, schoolId } = viewer;
  const view = await readSectionView(viewer, sectionId, today);
  if (!view) return [];
  const childIds = view.children.map((c) => c.studentId);
  const children = view.children.map((c) => ({ studentId: c.studentId, name: c.name, rollNo: c.rollNo }));
  const [counts, attendance, ruleIds, rules, health, leaves, remarks, books, open, docs] = await Promise.all([
    // Each class of the Section and how many tests it has, unpublished and planned counted, for whoever holds the
    // part (handover_section_tests()); the database decides which classes count, a class closed after she went included.
    supabase.rpc("handover_section_tests", { p_school: schoolId, p_leaver: leaverId, p_section: sectionId }).then(readData),
    readTermAttendance(viewer, view, today, null),
    readRuleIds(viewer, view.classId, view.sessionId),
    // The children below a line of the Class's rules, counted as Your Class counts them: the school year up to the
    // rule's day, from attendance_rule_counts() (readSectionRules()), never from this term's figures.
    // The calendar is read through the person's own client too, so the PDF route, signed in by a token, reads it as them.
    readSchoolCalendars(supabase, schoolId).then((calendars) => readSectionRules(viewer, sectionId, today, calendars)),
    childIds.length > 0
      ? supabase.from("student_health").select("student_id, allergies, conditions, notes").eq("school_id", schoolId).in("student_id", childIds).then(readData)
      : [],
    childIds.length > 0
      ? supabase.from("student_leaves").select("student_id, starts_on, ends_on, withdrawn_at").eq("school_id", schoolId).in("student_id", childIds).gte("ends_on", today).then(readData)
      : [],
    childIds.length > 0 && viewer.seesOpenRemarks
      ? supabase
          .from("remarks")
          .select("student_id")
          .eq("school_id", schoolId)
          .is("subject_id", null)
          .is("shared_at", null)
          // Her own remarks only, as the class part and the Section's remarks page count them.
          .eq("writer_staff_id", viewer.staffId)
          .in("student_id", childIds)
          .then(readData)
      : [],
    readBookLists(viewer, [view.classId]),
    readOpen(viewer, slug, null, [sectionId], today, childIds, CONTENTS_WORDS.open.familiesHeading),
    readWaitingDocuments(viewer, childIds),
  ]);
  const warnings =
    ruleIds.length > 0 && childIds.length > 0
      ? await supabase
          .from("attendance_warnings")
          .select("student_id, sent_at, present_days, marked_days")
          .eq("school_id", schoolId)
          .in("rule_id", ruleIds)
          .in("student_id", childIds)
          .then(readData)
      : [];
  const groups = await describeGroups(viewer, (counts ?? []).map((c) => c.teaching_group_id), { closedToo: true });
  const labelOf = new Map(groups.map((g) => [g.id, g.label] as const));
  const tests = (counts ?? []).flatMap((c) => {
    const label = labelOf.get(c.teaching_group_id);
    return label === undefined ? [] : [{ label, held: c.held, published: c.published, toCome: c.to_come }];
  });
  return [
    sectionTestsItem(tests),
    childRemarksItem(`/${slug}/remarks/sections/${sectionId}`, childIds, viewer.seesOpenRemarks ? new Set((remarks ?? []).map((r) => r.student_id)) : null),
    bookListItem(books),
    open,
    childrenItem(slug, children),
    healthItem(
      children,
      (health ?? []).map((h) => ({ studentId: h.student_id, allergies: h.allergies, conditions: h.conditions, notes: h.notes })),
    ),
    attendanceItem({
      term: attendance.term?.name ?? null,
      days: attendance.days,
      percent: attendance.percent,
      below: (rules?.rules ?? []).flatMap((r) =>
        r.children.filter((c) => c.standing.band === "below").map((c) => ({ name: c.name, percent: c.standing.percent, min: r.minPercent })),
      ),
    }),
    warningsItem(
      children,
      (warnings ?? []).map((w) => ({ studentId: w.student_id, sentAt: w.sent_at, presentDays: w.present_days, markedDays: w.marked_days })),
    ),
    leaveItem(
      children,
      (leaves ?? []).map((l) => ({ studentId: l.student_id, startsOn: l.starts_on, endsOn: l.ends_on, withdrawnAt: l.withdrawn_at })),
      today,
    ),
    documentsItem(children, docs),
  ];
}

/**
 * A department part, for its headship or one of its jobs: the requests still open (to the department, or to the
 * job), and the jobs with what each does (every job of the department for its head, the one job for its holder).
 */
export async function readDepartmentPart(
  viewer: ContentsViewer,
  slug: string,
  part: { part: "head" | "job"; ref: string; deptId: string | null },
  today: string,
): Promise<HoldItem[]> {
  const { supabase, schoolId } = viewer;
  const deptId = part.part === "head" ? part.ref : part.deptId;
  if (!deptId) return [];
  const [dept, jobs, toUs] = await Promise.all([
    supabase.from("departments").select("name, purpose").eq("school_id", schoolId).eq("id", deptId).maybeSingle().then(readData),
    (part.part === "head"
      ? supabase.from("department_jobs").select("name, built_in_key").eq("school_id", schoolId).eq("department_id", deptId).is("retired_at", null)
      : supabase.from("department_jobs").select("name, built_in_key").eq("school_id", schoolId).eq("id", part.ref)
    ).then(readData),
    // Only the open requests, joined to whoever they are with now, so the read never carries the department's whole history.
    supabase
      .from("requests")
      .select("id, title, asker_name, sent_on, about_on, closes_by, request_recipients!inner(request_id)")
      .eq("school_id", schoolId)
      .eq("state", "open")
      .eq("request_recipients.current", true)
      .eq(part.part === "head" ? "request_recipients.department_id" : "request_recipients.job_id", part.part === "head" ? deptId : part.ref)
      .then(readData),
  ]);
  const open = toUs ?? [];
  return [
    requestsItem(
      slug,
      // A substitution request moved here from a colleague who left reads by its day once that day has passed (#753).
      open.map((r) => ({
        id: r.id,
        title: coverTitleOn({ title: r.title, closesBy: r.closes_by === "register" ? "register" : null, aboutOn: r.about_on, sentOn: r.sent_on }, today),
        askerName: r.asker_name,
        sentOn: r.sent_on,
      })),
    ),
    jobsItem(
      part.part === "head" && dept ? dept : null,
      (jobs ?? []).map((j) => ({ name: j.name, builtInKey: j.built_in_key })),
    ),
  ];
}
