/**
 * The person's Quick links for the side menu (habits, capability 4, slot 2;
 * the rules are lib/habits/quick-links.ts's): their pins and Rahat's
 * suggestions in force, each named, each re-checked against what the person
 * can open today, at most four.
 *
 * Re-checked, as docs/habits.md asks ("What never changes"): the page
 * must belong to a place the menu shows the person (Admissions, Marks,
 * School set-up and the rest), the record it is about must be one the person
 * can read now, through the same row rules the page itself reads under, and
 * a page that asks more than that (a Section's register asks "Take
 * attendance" for that Section, a group's marks that the person keeps them)
 * is asked it the way the page asks it. A link that fails any of these is set
 * aside, not deleted, and returns once the person can open it again; usage
 * never grants access, and a record the person cannot read is never named.
 *
 * Read by the staff layout on every page, so it is a handful of small reads:
 * the person's own arrangement rows, then one read for each kind of record
 * the links are about, and one for each such page among them.
 */

import { screensAdapt } from "@/lib/habits/adapts";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { hrefFor, type SubjectKind } from "@/lib/habits/screens";
import {
  becauseLine,
  inPlaces,
  linkCandidates,
  reachesScreen,
  SCREEN_TITLES,
  titleAbout,
  type QuickLink,
  type QuickLinkReach,
} from "@/lib/habits/quick-links";
import { sectionLabel } from "@/lib/school/labels";
import { todayInIndia } from "@/lib/attendance/register";
import { registersITakeToday } from "@/lib/attendance/takers";
import { codesForChild, staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { sectionsIEnterTimetable } from "./admin/timetable/access";
import { readsRegister, todaysRegistersRead } from "./classes/attendance-rules-read";
import { describeGroups, readMayMarkAmong } from "./marks/read";
import { staffNotices } from "./notices/received";
import { readRemarkGroups, writesRemarks } from "./remarks/read";
import { readMyClassSections } from "./your-class/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function readQuickLinks(
  supabase: ServerSupabase,
  schoolId: string,
  slug: string,
  reach: QuickLinkReach,
  /** staff.role: Rahat suggests no page to someone whose screens stay as they are (lib/habits/adapts.ts). */
  role: string | null,
): Promise<QuickLink[]> {
  const rows =
    readData(
      await supabase
        .from("habit_arrangement")
        .select("id, kind, key, value, started_at")
        .eq("school_id", schoolId)
        .in("kind", ["pin", "change"])
        .is("ended_at", null),
    ) ?? [];
  // Rahat never suggests a page to the admin (audit F-254, lib/habits/adapts.ts); the admin's own pins stay.
  const adapts = screensAdapt(role);
  const candidates = linkCandidates(rows).filter((c) => reachesScreen(c.screen, reach) && (!c.suggested || adapts));
  if (candidates.length === 0) return [];

  const [names, opens] = await Promise.all([readNames(supabase, schoolId, slug, candidates), opensNow(slug, candidates)]);
  const links = candidates.flatMap((c): QuickLink[] => {
    if (c.subjectId && Object.hasOwn(PAGE_CHECKS, c.screen) && !opens.has(`${c.screen}|${c.subjectId}`)) return [];
    const href = hrefFor(slug, c.screen, c.subjectId);
    const name = c.subjectId ? names.get(c.subjectId) : undefined;
    const title = c.subjectId ? (name ? titleAbout(c.screen, name) : null) : (SCREEN_TITLES[c.screen] ?? null);
    if (!href || !title) return [];
    return [
      {
        id: c.id,
        suggested: c.suggested,
        screen: c.screen,
        subjectKind: c.subjectKind,
        subjectId: c.subjectId,
        href,
        title,
        because: c.suggested ? becauseLine(c.hour, c.weekday) : null,
      },
    ];
  });
  return inPlaces(links);
}

/** Of some records, those the person may open a page about: the page's own answer. */
type PageCheck = (actor: StaffActor, ids: readonly string[]) => Promise<readonly string[]>;

/** The records among ids for which the person holds a code, by the database's own answer for each. */
const holding =
  (codesFor: (actor: StaffActor, id: string) => Promise<readonly string[]>, code: string): PageCheck =>
  async (actor, ids) =>
    (await Promise.all(ids.map(async (id) => ((await codesFor(actor, id)).includes(code) ? [id] : [])))).flat();

/**
 * The pages about one record that ask more than whether the person can read
 * the record's name, each asked the way the page itself asks it (its
 * page.tsx): a link to one of them that the page would refuse is set aside.
 */
const PAGE_CHECKS: Record<string, PageCheck> = {
  // Whoever takes this Section's attendance today, as the register asks (lib/attendance/takers.ts).
  "/sections/[sectionId]/attendance": async (actor, ids) => {
    const takes = await registersITakeToday(actor.supabase, todayInIndia());
    return ids.filter((id) => takes.has(id));
  },
  // A Section's attendance under Classes for whoever reads its register today, as that page asks (todaysRegistersRead, #987):
  // an in-charge of some Classes reaches every Section's page but reads only her own Classes' registers and one she substitutes in.
  "/classes/sections/[sectionId]/attendance": async (actor, ids) => {
    const reads = await todaysRegistersRead(actor, todayInIndia());
    return ids.filter((id) => readsRegister(reads, id));
  },
  // A Section's week the person enters as Timetable in Charge today, as the page asks (sectionsIEnterTimetable); a link to a Section they no longer hold is set aside.
  "/timetable/sections/[sectionId]": async (actor, ids) => {
    const mine = await sectionsIEnterTimetable(actor.supabase, actor.schoolId);
    return ids.filter((id) => mine.has(id));
  },
  // A Section in "Results you can see".
  "/marks/sections/[sectionId]": async (actor) =>
    readData(await actor.supabase.rpc("result_sections_i_see", { p_school_id: actor.schoolId })) ?? [],
  // A group whose marks the person may keep (never the admin's; audit F-073)
  // and that is open, as the group's page asks (readMayMarkGroup).
  "/marks/groups/[groupId]": async (actor, ids) => (await describeGroups(actor, await readMayMarkAmong(actor, ids))).map((g) => g.id),
  // The Class teacher's own Section today, for someone who writes remarks.
  "/remarks/sections/[sectionId]": async (actor) =>
    writesRemarks(actor) ? (await readMyClassSections(actor)).map((s) => s.id) : [],
  // A group the person teaches today, for someone who writes remarks.
  "/remarks/groups/[groupId]": async (actor) => (writesRemarks(actor) ? (await readRemarkGroups(actor)).map((g) => g.id) : []),
  // A child the person may write a remark about (codes_for_child).
  "/remarks/children/[studentId]": holding(codesForChild, "remarks.write"),
};

/**
 * Whether the person may open one record's page, asked the way the page asks
 * it; a page that asks nothing more than reading the record opens. The Rahat
 * bar asks it before going to a Section's page (lib/agent/pages.ts, #619).
 */
export async function opensPage(actor: StaffActor, screen: string, id: string): Promise<boolean> {
  return (await opensPages(actor, screen, [id])).includes(id);
}

/**
 * Of some records, those whose page the person may open, asked once for all
 * of them: the Rahat bar asks it of every Section when a request names a
 * Section's page but no Section ("open the register", #1583).
 */
export async function opensPages(actor: StaffActor, screen: string, ids: readonly string[]): Promise<readonly string[]> {
  if (!Object.hasOwn(PAGE_CHECKS, screen)) return ids;
  const allowed = new Set(await PAGE_CHECKS[screen]!(actor, ids));
  return ids.filter((id) => allowed.has(id));
}

/**
 * Which of the links to such pages the person may open now, as
 * "screen|record id"; only the checks the links need are asked.
 */
async function opensNow(
  slug: string,
  links: readonly { screen: string; subjectId: string | null }[],
): Promise<Set<string>> {
  const asked = links.filter((l) => l.subjectId && Object.hasOwn(PAGE_CHECKS, l.screen));
  if (asked.length === 0) return new Set();
  const actor = await staffForPage(slug);
  if (!actor) return new Set();
  const screens = [...new Set(asked.map((l) => l.screen))];
  const open = await Promise.all(
    screens.map(async (screen) => {
      const ids = [...new Set(asked.filter((l) => l.screen === screen).map((l) => l.subjectId!))];
      const allowed = new Set(await PAGE_CHECKS[screen]!(actor, ids));
      return ids.filter((id) => allowed.has(id)).map((id) => `${screen}|${id}`);
    }),
  );
  return new Set(open.flat());
}

/**
 * The name of each record the links are about, by its id, read under the
 * person's own row rules: a record they cannot read has no name, and its link
 * is set aside. "How Rahat arranges your screens" names its habits by it too.
 */
export async function readNames(
  supabase: ServerSupabase,
  schoolId: string,
  slug: string,
  links: readonly { subjectKind: SubjectKind | null; subjectId: string | null }[],
): Promise<Map<string, string>> {
  const ids = (kind: SubjectKind) => [...new Set(links.filter((l) => l.subjectKind === kind).map((l) => l.subjectId!))];
  const [sections, children, staff, classes, groups, tests, notices, applications] = [
    ids("section"),
    ids("child"),
    ids("staff"),
    ids("class"),
    ids("group"),
    ids("test"),
    ids("notice"),
    ids("application"),
  ];
  const none = Promise.resolve(null);
  const [sectionRows, childRows, staffRows, classRows, testRows, noticeRows, received, applicationRows] = await Promise.all([
    sections.length
      ? supabase.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).in("id", sections)
      : none,
    children.length ? supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", children) : none,
    staff.length ? supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", staff) : none,
    classes.length ? supabase.from("class_levels").select("id, name").eq("school_id", schoolId).in("id", classes) : none,
    tests.length
      ? supabase.from("assessments").select("id, name, teaching_group_id").eq("school_id", schoolId).in("id", tests)
      : none,
    // A notice the person sent (or any, for the admin), and one that reached
    // them: the two ways its page opens (notices/[noticeId]/page.tsx).
    notices.length ? supabase.from("notices").select("id, title").eq("school_id", schoolId).in("id", notices) : none,
    notices.length ? staffNotices(slug) : none,
    applications.length
      ? supabase.from("admission_applications").select("id, first_name, last_name").eq("school_id", schoolId).in("id", applications)
      : none,
  ]);

  const names = new Map<string, string>();
  for (const s of (sectionRows && readData(sectionRows)) ?? []) {
    if (s.class_levels) names.set(s.id, sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name));
  }
  for (const c of (childRows && readData(childRows)) ?? []) if (c.full_name) names.set(c.id, c.full_name);
  for (const p of (staffRows && readData(staffRows)) ?? []) if (p.full_name) names.set(p.id, p.full_name);
  for (const k of (classRows && readData(classRows)) ?? []) names.set(k.id, k.name);
  for (const n of (noticeRows && readData(noticeRows)) ?? []) names.set(n.id, n.title);
  for (const r of received ?? []) if (notices.includes(r.notice_id)) names.set(r.notice_id, r.title);
  for (const a of (applicationRows && readData(applicationRows)) ?? []) {
    names.set(a.id, [a.first_name, a.last_name].filter(Boolean).join(" "));
  }

  // A group is named as Marks names it ("Science, 8-B"), and a test by its
  // own name and its group's; a closed group has no name.
  const testList = (testRows && readData(testRows)) ?? [];
  const groupIds = [...new Set([...groups, ...testList.map((t) => t.teaching_group_id)])];
  if (groupIds.length > 0) {
    const actor = await staffForPage(slug);
    const described = actor ? await describeGroups(actor, groupIds) : [];
    const groupLabel = new Map(described.map((g) => [g.id, g.label] as const));
    for (const id of groups) {
      const label = groupLabel.get(id);
      if (label) names.set(id, label);
    }
    for (const t of testList) {
      const label = groupLabel.get(t.teaching_group_id);
      if (label) names.set(t.id, `${t.name}, ${label}`);
    }
  }
  return names;
}
