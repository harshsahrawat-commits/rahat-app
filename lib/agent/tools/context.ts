/**
 * What a member of staff's tools are handed for one question: the person's
 * own sign-in (so the database decides what each read returns, exactly as
 * for their screens), the school from the address, today in India, and this
 * session's Sections, read once and shared by the tools that name one.
 *
 * The model names a Section by the label the briefing gave it ("4-A",
 * "Nursery"); findSection matches it whatever its spacing, dash or case.
 */

import { sectionLabel } from "@/lib/school/labels";
import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";

export type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type SectionRef = { id: string; label: string };

/** Who the person is at the school, as the pages' own gates ask it. */
export type StaffWho = {
  /** The school's admin, who reads every record, and holds "admit children" among their codes (#1025). */
  admin: boolean;
  /** The permission codes the person holds anywhere in the school (my_codes). */
  codes: readonly string[];
};

export type StaffToolContext = {
  db: ServerSupabase;
  /**
   * The person's own user id, from whoever built the context: their sign-in
   * for a question they typed, or Rahat's clock for a task run while they
   * are away, whose client (a one-minute pass, lib/supabase/away.ts) cannot
   * ask Supabase Auth who it is. A tool takes the person from here, never
   * from db.auth.
   */
  userId: string;
  schoolId: string;
  /**
   * The school's part of every staff page's address ("dev-school"), for a
   * read's button to one of the person's own pages ("Vihaan Mehta's
   * application", #623).
   */
  slug: string;
  /** Today in India, YYYY-MM-DD. */
  today: string;
  /** This session's Sections, read on first use and kept for the question. */
  sections(): Promise<SectionRef[]>;
  who: StaffWho;
  /**
   * The page the person asked from, as the bar sends it ("/dev-school/workspace/…"),
   * so "this document" is the one open on screen (./documents.ts); null for a
   * task Rahat's clock runs, which no page asked.
   */
  place?: string | null;
};

export function staffToolContext(
  db: ServerSupabase,
  school: { id: string; slug: string },
  today: string,
  who: StaffWho,
  userId: string,
  place: string | null = null,
): StaffToolContext {
  let read: Promise<SectionRef[]> | null = null;
  return { db, userId, schoolId: school.id, slug: school.slug, today, who, place, sections: () => (read ??= readSessionSections(db, school.id)) };
}

/** This session's Sections with their labels, as the briefing names them; none without a session. */
export async function readSessionSections(db: ServerSupabase, schoolId: string): Promise<SectionRef[]> {
  const school = readData(await db.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle());
  const sessionId = school?.current_session_id ?? null;
  if (!sessionId) return [];
  const rows = readData(await db.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).eq("session_id", sessionId)) ?? [];
  return rows
    .filter((s) => s.class_levels)
    .map((s) => ({ id: s.id, label: sectionLabel({ name: s.class_levels!.name, shortName: s.class_levels!.short_name }, s.name) }));
}

/**
 * A label without its spacing, dashes or case: "4 a", "4-A" and "4A" are one.
 * Letters and numbers of any script stay, with their vowel signs, so a school
 * whose Sections are "4-अ" and "4-ब" keeps them apart (sections_name_check
 * allows any name).
 */
const squash = (label: string) => label.normalize("NFC").toUpperCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/**
 * Whether the person's words name this Section: "4-A", "4A", "4 a" or "4 - A"
 * for 4-A, as a word of its own ("14-A" and "4-AB" are other Sections). A
 * name the bar hears is judged over every child the person could mean unless
 * they named the Section (#1550).
 */
export function sectionNamedIn(words: string, label: string): boolean {
  const parts = label.normalize("NFC").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  if (parts.length === 0) return false;
  const escaped = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const edge = "[\\p{L}\\p{M}\\p{N}]";
  return new RegExp(`(?<!${edge})${escaped.join("[\\s\\-‐‑–—]*")}(?!${edge})`, "iu").test(words.normalize("NFC"));
}

/** Whether the person asked from a page of one of these (a Section's, a group's or a test's), by its id in the page's address. */
export function onPageOf(ctx: Pick<StaffToolContext, "place">, ids: readonly string[]): boolean {
  const parts = new Set((ctx.place ?? "").split(/[/?#&=]/));
  return ids.some((id) => parts.has(id));
}

/** The Section the model named, or null when none (or more than one) is called that. */
export function findSection(sections: readonly SectionRef[], asked: string): SectionRef | null {
  const key = squash(asked);
  if (key.length === 0) return null;
  const found = sections.filter((s) => squash(s.label) === key);
  return found.length === 1 ? found[0] : null;
}

/** What a tool hands back when the model names a Section the school does not have: the ones it does. */
export function noSuchSection(sections: readonly SectionRef[], asked: string) {
  return {
    output: { notFound: `No Section called "${asked}" this session.`, sections: sections.map((s) => s.label) },
    line: "No such Section",
  };
}
