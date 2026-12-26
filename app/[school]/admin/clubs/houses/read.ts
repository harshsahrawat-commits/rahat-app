/**
 * The reads behind School set-up › Clubs, houses and teams › Give houses:
 * the school's running houses with how many children each has, the current
 * session's Sections with how many of their children have no house yet
 * (houses_by_section()), and the children of the Section shown, each with
 * the house they are in today. Read with the admin's own client; a failed
 * read throws (readData), so a child never looks to have no house because a
 * read failed.
 */

import { compareRoll } from "@/lib/attendance/register";
import { housesOn, type HouseChild } from "@/lib/school/house-places";
import { runsOnOrAfterFilter } from "@/lib/school/still-running";
import { isHouseColour, isStudentGroupPost, type HouseColour, type StudentGroupPost } from "@/lib/school/student-groups";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readSectionsWithLabels, readSessions } from "../../structure-reads";
import { readPlacedChildren } from "../../teaching/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type HouseView = { id: string; name: string; colour: HouseColour | null };

export type SectionHousesView = {
  id: string;
  label: string;
  className: string;
  children: number;
  /** How many of them have no house yet. */
  without: number;
};

export type SectionChild = HouseChild & { name: string; rollNo: string | null };

export type HousesPage = {
  /** Null while the school has no session running. */
  sessionId: string | null;
  houses: HouseView[];
  /** Each house's children in the whole school today, by house. */
  inSchool: Record<string, number>;
  sections: SectionHousesView[];
  shown: { id: string; label: string; children: SectionChild[] } | null;
};

const PAGE_SIZE = 1000;

/** How many children of each Section are in each house today; a row with no house counts those who have none. */
async function readHousesBySection(supabase: ServerSupabase, schoolId: string) {
  const rows: { section_id: string; group_id: string | null; children: number }[] = [];
  for (let from = 0; ; ) {
    const page =
      readData(
        await supabase
          .rpc("houses_by_section", { p_school: schoolId })
          .order("section_id")
          .order("group_id")
          .range(from, from + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) return rows;
    rows.push(...page);
    from += page.length;
  }
}

/** The Section asked for in the address, or else the first with a child who has no house, or else the first with any child. */
export function shownSection<T extends { id: string; children: number; without: number }>(sections: readonly T[], asked: unknown): T | null {
  return (
    sections.find((s) => s.id === asked) ??
    sections.find((s) => s.without > 0) ??
    sections.find((s) => s.children > 0) ??
    sections[0] ??
    null
  );
}

export async function readHousesPage(supabase: ServerSupabase, schoolId: string, asked: unknown, today: string): Promise<HousesPage> {
  const [{ currentId }, housesRes] = await Promise.all([
    readSessions(supabase, schoolId, undefined),
    supabase.from("student_groups").select("id, name, colour").eq("school_id", schoolId).eq("kind", "house").is("closed_on", null).order("name"),
  ]);
  const houses = (readData(housesRes) ?? []).map((h) => ({ id: h.id, name: h.name, colour: isHouseColour(h.colour) ? h.colour : null }));
  if (!currentId) return { sessionId: null, houses, inSchool: {}, sections: [], shown: null };

  const [labelled, counts] = await Promise.all([readSectionsWithLabels(supabase, schoolId, currentId), readHousesBySection(supabase, schoolId)]);
  const inSchool: Record<string, number> = {};
  for (const c of counts) if (c.group_id) inSchool[c.group_id] = (inSchool[c.group_id] ?? 0) + c.children;
  const sections = labelled.map((s) => {
    const own = counts.filter((c) => c.section_id === s.id);
    return {
      id: s.id,
      label: s.label,
      className: s.className,
      children: own.reduce((n, c) => n + c.children, 0),
      without: own.find((c) => c.group_id === null)?.children ?? 0,
    };
  });
  const section = shownSection(sections, asked);
  if (!section || houses.length === 0) return { sessionId: currentId, houses, inSchool, sections, shown: null };

  const placed = await readPlacedChildren(supabase, schoolId, currentId, [section.id], today);
  const ids = placed.map((c) => c.student_id);
  const places =
    ids.length === 0
      ? []
      : (readData(
          await supabase
            .from("student_group_members")
            .select("student_id, group_id, valid_from, valid_to")
            .eq("school_id", schoolId)
            .in("group_id", houses.map((h) => h.id))
            .in("student_id", ids)
            .or(`valid_to.is.null,valid_to.gte.${today}`),
        ) ?? []);
  const houseNow = housesOn(
    places.map((p) => ({ student: p.student_id, house: p.group_id, from: p.valid_from, to: p.valid_to })),
    today,
  );
  const children = placed
    .map((c) => ({ id: c.student_id, name: c.full_name, rollNo: c.roll_no, house: houseNow.get(c.student_id) ?? null }))
    .sort(compareRoll);
  return { sessionId: currentId, houses, inSchool, sections, shown: { id: section.id, label: section.label, children } };
}

// Children whose houses one request reads: a short enough address (#442).
const IDS_PER_READ = 50;

export type HouseHeld = { id: string; name: string; post: StudentGroupPost | null };

/**
 * The house each of these children leaves by joining another, with the post
 * they hold in it, for the admin's card in the Rahat bar
 * (lib/agent/tools/club-children.ts): today's, or else the one they are to
 * join from a later day, as change_student_group_children() ends both. A
 * child in none is not in the answer.
 */
export async function readHousesOf(supabase: ServerSupabase, schoolId: string, studentIds: readonly string[], today: string): Promise<Map<string, HouseHeld>> {
  const chunks: string[][] = [];
  for (let i = 0; i < studentIds.length; i += IDS_PER_READ) chunks.push(studentIds.slice(i, i + IDS_PER_READ));
  const reads = await Promise.all(
    chunks.map((ids) =>
      supabase
        .from("student_group_members")
        .select("student_id, valid_from, student_groups!inner(id, name, kind), student_group_posts(post, valid_to)")
        .eq("school_id", schoolId)
        .eq("student_groups.kind", "house")
        .in("student_id", ids)
        .or(runsOnOrAfterFilter(today)),
    ),
  );
  const places = reads.flatMap((r) => readData(r) ?? []).sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  const houses = new Map<string, HouseHeld>();
  for (const id of studentIds) {
    const first = places.find((p) => p.student_id === id);
    if (!first?.student_groups) continue;
    const post = first.student_group_posts.find((p) => p.valid_to === null || p.valid_to >= today)?.post;
    houses.set(id, { id: first.student_groups.id, name: first.student_groups.name, post: isStudentGroupPost(post) ? post : null });
  }
  return houses;
}
