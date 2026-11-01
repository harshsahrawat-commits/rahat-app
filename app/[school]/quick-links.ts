/**
 * The person's Quick links for the side menu (habits, capability 4, slot 2;
 * the rules are lib/habits/quick-links.ts's): their pins and Rahat's
 * suggestions in force, each named, each re-checked against what the person
 * can open today, at most four.
 *
 * Re-checked twice, as docs/habits-plan.md asks ("What never changes"): the
 * page must belong to a place the menu shows the person (Admissions, Marks,
 * School set-up and the rest), and the record it is about must be one the
 * person can read now, through the same row rules the page itself reads
 * under. A link that fails either is set aside, not deleted, and returns once
 * the person can open it again; usage never grants access, and a record the
 * person cannot read is never named.
 *
 * Read by the staff layout on every page, so it is a handful of small reads:
 * the person's own arrangement rows, then one read for each kind of record
 * the links are about.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { hrefFor, type SubjectKind } from "@/lib/habits/screens";
import {
  becauseLine,
  inPlaces,
  linkCandidates,
  SCREEN_TITLES,
  screenNeeds,
  titleAbout,
  type QuickLink,
  type QuickLinkReach,
} from "@/lib/habits/quick-links";
import { sectionLabel } from "@/lib/school/labels";
import { staffForPage } from "@/lib/school/staff-actor";
import { describeGroups } from "./marks/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function readQuickLinks(
  supabase: ServerSupabase,
  schoolId: string,
  slug: string,
  reach: QuickLinkReach,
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
  const candidates = linkCandidates(rows).filter((c) => {
    const needs = screenNeeds(c.screen);
    return needs === null || reach[needs];
  });
  if (candidates.length === 0) return [];

  const names = await readNames(supabase, schoolId, slug, candidates);
  const links = candidates.flatMap((c): QuickLink[] => {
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

/**
 * The name of each record the links are about, by its id, read under the
 * person's own row rules: a record they cannot read has no name, and its link
 * is set aside.
 */
async function readNames(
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
  const [sectionRows, childRows, staffRows, classRows, testRows, noticeRows, applicationRows] = await Promise.all([
    sections.length
      ? supabase.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).in("id", sections)
      : none,
    children.length ? supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", children) : none,
    staff.length ? supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", staff) : none,
    classes.length ? supabase.from("class_levels").select("id, name").eq("school_id", schoolId).in("id", classes) : none,
    tests.length
      ? supabase.from("assessments").select("id, name, teaching_group_id").eq("school_id", schoolId).in("id", tests)
      : none,
    notices.length ? supabase.from("notices").select("id, title").eq("school_id", schoolId).in("id", notices) : none,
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
