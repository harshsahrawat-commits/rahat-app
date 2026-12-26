/**
 * What the Class teacher's progress card page reads (audit F-162; migration
 * 20261224080000): whether her Section's Class keeps a progress card, the
 * session's terms that have begun, the term's children of the Section and
 * each one's card for the term.
 *
 * The Sections are the ones the person keeps (progress_card_sections()): a
 * Section she is Class teacher of today while its school year lasts, and once
 * the year is over last year's, for whoever was its Class teacher on the
 * year's last day or the admin (#1649; the coordinator's choice, 23 December
 * 2026).
 *
 * The database decides every answer: whether the Class is covered comes from
 * progress_card_classes() (the module and the setting progress_card_up_to),
 * and the term's children from progress_card_children(), never worked out
 * again here. A term's card belongs to the Section the child sat in that term,
 * so a child placed in it on any day of the term so far is listed, also one
 * who has since moved to another Section or left (told to the coordinator, 23
 * December 2026); write_progress_card() and share_progress_cards() take the
 * same children. The cards come through the Class teacher's own sign-in, so
 * she sees only what the policy lets her. A failed read throws (readData;
 * #75).
 *
 * Server-only.
 */

import { compareRoll } from "@/lib/attendance/register";
import { readAreas, type ProgressAreas } from "@/lib/progress-card/areas";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

export type CardTerm = { id: string; name: string };

export type ChildCard = {
  studentId: string;
  name: string;
  rollNo: string | null;
  /** False for a child no longer placed in the Section today (moved to another Section, or left). */
  placedToday: boolean;
  /**
   * The child's card for the term, or null before anything is saved. savedAt is
   * when it was last saved, as the database wrote it, which the next save sends
   * back so it is refused if someone saved the card in between.
   */
  card: { areas: ProgressAreas; sharedAt: string | null; writerName: string; savedAt: string } | null;
};

/** A Section whose cards the person keeps; closedYear names its school year once that is over. */
export type KeptSection = { id: string; label: string; closedYear: string | null };

export type SectionCards = { covered: boolean; terms: CardTerm[]; children: ChildCard[] };

/** Ids one request names: a short enough address (#442, #456). */
const IDS_PER_READ = 50;

/**
 * The Sections whose cards the person keeps (progress_card_sections()), in a
 * Class that keeps a progress card (progress_card_classes()), this year's
 * first, each by Class and name. Without the second list, Mrs Sharma, Class
 * teacher of UKG-A and of 1-A at a school that keeps cards up to UKG, would be
 * asked to pick between the two, and the admin among every one of last year's
 * Sections, most of which keep marks. The admin's list can be long, so the
 * Sections are read 50 at a time.
 */
export async function readKeptSections(actor: StaffActor, today: string): Promise<KeptSection[]> {
  const { supabase, schoolId } = actor;
  const ids = (readData(await supabase.rpc("progress_card_sections")) ?? []) as string[];
  if (ids.length === 0) return [];
  const reads = [];
  for (let i = 0; i < ids.length; i += IDS_PER_READ)
    reads.push(
      supabase
        .from("sections")
        .select("id, name, class_level_id, class_levels(name, short_name, sort_order), academic_sessions(name, ends_on)")
        .eq("school_id", schoolId)
        .in("id", ids.slice(i, i + IDS_PER_READ)),
    );
  const [classes, ...pages] = await Promise.all([supabase.rpc("progress_card_classes", { s: schoolId }), ...reads]);
  const covered = new Set((readData(classes) ?? []) as string[]);
  const rows = pages.flatMap((page) => readData(page) ?? []);
  return rows
    .flatMap((s) => {
      if (!s.class_levels || !s.academic_sessions || !covered.has(s.class_level_id)) return [];
      const closed = s.academic_sessions.ends_on < today;
      return [
        {
          id: s.id,
          label: sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name),
          closedYear: closed ? s.academic_sessions.name : null,
          order: s.class_levels.sort_order,
          name: s.name ?? "",
        },
      ];
    })
    .sort((a, b) => Number(a.closedYear !== null) - Number(b.closedYear !== null) || a.order - b.order || a.name.localeCompare(b.name, "en", { numeric: true }))
    .map(({ id, label, closedYear }) => ({ id, label, closedYear }));
}

/** Whether the Section's Class keeps a progress card, and the session's terms that have begun, oldest first. */
export async function readCardSetting(actor: StaffActor, sectionId: string, today: string): Promise<{ covered: boolean; terms: CardTerm[] } | null> {
  const { supabase, schoolId } = actor;
  const section = readData(await supabase.from("sections").select("class_level_id, session_id").eq("school_id", schoolId).eq("id", sectionId).maybeSingle());
  if (!section) return null;
  const [classes, terms] = await Promise.all([
    supabase.rpc("progress_card_classes", { s: schoolId }),
    supabase
      .from("session_terms")
      .select("id, name, starts_on")
      .eq("school_id", schoolId)
      .eq("session_id", section.session_id)
      .lte("starts_on", today)
      .order("starts_on"),
  ]);
  const covered = (readData(classes) ?? []).includes(section.class_level_id);
  return { covered, terms: (readData(terms) ?? []).map((t) => ({ id: t.id, name: t.name })) };
}

/**
 * The term's children of the Section (progress_card_children()), by roll
 * number, each with their card for the term. A child's roll number and
 * whether they are placed there today come from their latest place in the
 * Section.
 */
export async function readSectionCards(actor: StaffActor, sectionId: string, termId: string, today: string): Promise<ChildCard[]> {
  const { supabase, schoolId } = actor;
  const ids = (readData(await supabase.rpc("progress_card_children", { p_section: sectionId, p_term: termId })) ?? []) as string[];
  const places = new Map<string, { name: string; rollNo: string | null; placedToday: boolean }>();
  const cards = new Map<string, ChildCard["card"]>();
  for (let i = 0; i < ids.length; i += IDS_PER_READ) {
    const some = ids.slice(i, i + IDS_PER_READ);
    const [placeRows, cardRows] = await Promise.all([
      supabase
        .from("enrollments")
        .select("student_id, roll_no, valid_from, valid_to, students(full_name)")
        .eq("school_id", schoolId)
        .eq("section_id", sectionId)
        .neq("status", "entered_in_error")
        .in("student_id", some)
        .order("valid_from", { ascending: false }),
      supabase
        .from("progress_cards")
        .select("student_id, areas, shared_at, writer_name, written_at, changed_at")
        .eq("school_id", schoolId)
        .eq("term_id", termId)
        .in("student_id", some),
    ]);
    for (const p of readData(placeRows) ?? []) {
      // Newest place first: the first one seen is the child's latest in the Section.
      if (places.has(p.student_id)) continue;
      places.set(p.student_id, {
        name: (p.students as { full_name: string } | null)?.full_name ?? "",
        rollNo: p.roll_no ?? null,
        placedToday: p.valid_from <= today && (p.valid_to === null || p.valid_to >= today),
      });
    }
    for (const r of readData(cardRows) ?? [])
      cards.set(r.student_id, { areas: readAreas(r.areas), sharedAt: r.shared_at, writerName: r.writer_name, savedAt: r.changed_at ?? r.written_at });
  }
  return ids
    .map((id) => {
      const place = places.get(id);
      return { studentId: id, name: place?.name ?? "", rollNo: place?.rollNo ?? null, placedToday: place?.placedToday ?? false, card: cards.get(id) ?? null };
    })
    .sort(compareRoll);
}
