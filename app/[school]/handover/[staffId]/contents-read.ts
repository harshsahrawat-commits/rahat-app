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
import { readGroupTests, type MarkGroup } from "@/app/[school]/marks/read";
import { GUIDE_BUCKET } from "@/lib/school/welcome-guide-rules";
import { LINK_SECONDS } from "@/lib/school/welcome-guide";
import {
  bookListItem,
  openItem,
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
import { isAdminRole } from "@/lib/roles";

/**
 * The person looking. `seesOpenRemarks`: a remark not yet shared is read only by its writer and the child's Class
 * teacher (policy remarks_read), so the admin, unless she is the leaver herself, gets no count of them.
 */
export type ContentsViewer = StaffActor & { isAdmin: boolean; seesOpenRemarks: boolean };

/** The person looking at the package of the leaver `leaverId`, as the contents need them. */
export function contentsViewer(actor: StaffActor, leaverId: string): ContentsViewer {
  const isAdmin = isAdminRole(actor.role);
  return { ...actor, isAdmin, seesOpenRemarks: !isAdmin || actor.staffId === leaverId };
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

/** Notices sent to a class or to its Sections, and messages about its Sections, as the person may read them. */
export async function readOpen(actor: StaffActor, slug: string, groupId: string | null, sectionIds: readonly string[], today: string): Promise<HoldItem> {
  const { supabase, schoolId } = actor;
  const select = "id, title, due_on, withdrawn_at, sent_at, asks_reply";
  // Families may reply until seven days after sending or the deadline if later (repliesCloseOn()): the read keeps any
  // notice that could still be open, and noticeIsOpen() decides.
  const recent = `due_on.gte.${today},sent_at.gte.${addDays(today, -8)}`;
  const [byGroup, bySection, messages] = await Promise.all([
    groupId
      ? supabase.from("notices").select(select).eq("school_id", schoolId).eq("teaching_group_id", groupId).eq("asks_reply", true).is("withdrawn_at", null).or(recent).then(readData)
      : [],
    sectionIds.length > 0
      ? supabase.from("notices").select(select).eq("school_id", schoolId).in("section_id", [...sectionIds]).eq("asks_reply", true).is("withdrawn_at", null).or(recent).then(readData)
      : [],
    sectionIds.length > 0
      ? supabase
          .from("requests")
          .select("id, title, asker_name, state, last_message_at")
          .eq("school_id", schoolId)
          .in("about_section_id", [...sectionIds])
          .eq("state", "open")
          .then(readData)
      : [],
  ]);
  const notices = [...(byGroup ?? []), ...(bySection ?? [])].map((n) => ({
    id: n.id,
    title: n.title,
    dueOn: n.due_on,
    withdrawnAt: n.withdrawn_at,
    sentAt: n.sent_at,
    asksReply: n.asks_reply,
  }));
  return openItem(
    slug,
    notices,
    (messages ?? []).map((m) => ({ id: m.id, title: m.title, askerName: m.asker_name, state: m.state, lastMessageAt: m.last_message_at })),
    today,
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
