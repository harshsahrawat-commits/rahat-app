/**
 * "Download all for printing" (the documents' core, pull request 11, part c,
 * second half; the owner's answer 3a of 3 November 2026): every report card
 * issued for a Section and term, in roll-number order, as one PDF to print
 * and hand over at the parent-teacher meeting.
 *
 * This finds the cards: the children placed in the Section today, by roll
 * number (the same children the issuer's page lists, readSectionCards), and
 * each one's card standing for the term (readStandingCards), never one a
 * reissue replaced. It is read afresh at each press, so the file holds the
 * cards as they stand now even when the page was opened before a reissue
 * (#531). A child with no issued card is left out.
 *
 * The server hands the browser a short-lived link to each card's issued PDF,
 * and the browser joins them (lib/documents/print/join.ts). The joining is
 * the browser's because a Vercel Function answers at most 4.5 MB (Vercel's
 * Functions limitations), which a Section of forty cards can pass; and
 * keeping a joined copy would leave a second file behind for every press,
 * beside the issued PDFs that are already kept, write-once.
 *
 * Read through the person's own sign-in, so the database decides what comes
 * back: the Section must be in their reach for issuing (readIssuerSections),
 * and each issue and its file must be theirs to read (issued_documents' rule,
 * file_readable()), as for Download the issued PDF. A failed read throws
 * (readData), and so does a card whose file can't be read, so a pack is
 * never printed with a child quietly missing. Server-only.
 */

import { compareRoll } from "@/lib/attendance/register";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { readIssuerSections, readStandingCards } from "./issuer-cards";
import { forChildren } from "./section-cards";

/** The joined file's name and title, and each card's number and place in the private bucket, in roll order. */
export type CardsToPrint = { title: string; cards: { number: string; path: string }[] };

/** The Section's issued cards for the term; null when the Section isn't in the person's reach or the term isn't the school's. */
export async function readCardsToPrint(
  actor: StaffActor,
  input: { sectionId: string; termId: string; today: string },
): Promise<CardsToPrint | null> {
  const { supabase: db, schoolId } = actor;
  const { sectionId, termId, today } = input;
  const [sections, termRead, placedRead] = await Promise.all([
    readIssuerSections(actor),
    db.from("session_terms").select("id, name").eq("school_id", schoolId).eq("id", termId).maybeSingle(),
    db
      .from("enrollments")
      .select("student_id, roll_no, students(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
  ]);
  const section = sections.find((s) => s.id === sectionId);
  const term = readData(termRead);
  if (!section || !term) return null;
  const title = `Report cards for ${section.label}, ${term.name}`;

  const seen = new Set<string>();
  const placed = (readData(placedRead) ?? [])
    .filter((p) => (seen.has(p.student_id) ? false : (seen.add(p.student_id), true)))
    .map((p) => ({ studentId: p.student_id, rollNo: p.roll_no, name: (p.students as { full_name: string } | null)?.full_name ?? "" }))
    .sort(compareRoll);
  const standing = await readStandingCards(
    actor,
    termId,
    placed.map((p) => p.studentId),
  );
  const inOrder = placed.flatMap((p) => {
    const card = standing.get(p.studentId);
    return card ? [card] : [];
  });
  if (inOrder.length === 0) return { title, cards: [] };

  const files = await forChildren(
    inOrder.map((c) => c.pdfFileId),
    (piece, from, to) => db.from("files").select("id, storage_path").eq("school_id", schoolId).in("id", piece).order("id").range(from, to),
  );
  const pathOf = new Map(files.map((f) => [f.id, f.storage_path]));
  const cards = inOrder.map((c) => {
    const path = pathOf.get(c.pdfFileId);
    if (!path) throw new Error(`The issued PDF of ${c.number} couldn't be read.`);
    return { number: c.number, path };
  });
  return { title, cards };
}

/** What the person is told when the cards can't be put together. */
export const PRINT_WORDS = {
  notIssuer: "Report cards are printed from here by the principal and the school's admin.",
  gone: "This class or term isn't in your reach any more. Reload the page.",
  none: "No card of this class is issued for the term yet, so there's nothing to print.",
  failed: "The cards couldn't be put together just now. Try again in a minute.",
} as const;
