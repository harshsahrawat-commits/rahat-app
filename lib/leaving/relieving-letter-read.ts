/**
 * The relieving letters about one member of staff (L11b of
 * docs/leaving-plan.md, Part 9), read through the person's own client, so
 * row-level security decides what each sees (migration 20261203090000):
 *   * on the leaver's page in School set-up, the admin's letters being
 *     written in the Workspace and every issue of one, being signed or
 *     issued;
 *   * on "Your time at the school", the leaver's own issued letters, those no
 *     correction has replaced, to download;
 *   * on the Workspace page, for whoever issues the school's relieving
 *     letters (audit F-062), the staff whose last day is saved, each with
 *     the letter that stands for them or the one being written.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { readData } from "@/lib/supabase/read-guard";
import { standingLetters, type IssuedLetter } from "./relieving-letter";

type Db = SupabaseClient<Database>;

/** Where an issue of a relieving letter stands: issued (signed and printed), with the principal for signing, or its signing withdrawn. */
export type LetterState = "issued" | "signing" | "withdrawn";

/** A relieving letter on the leaver's page: those being written, and each issue, newest first. */
export type RelievingLettersView = {
  writing: { id: string; title: string }[];
  issued: { id: string; number: string; title: string; issuedOn: string; state: LetterState; replacedBy: string | null }[];
};

/**
 * For the admin's page about a member of staff: the letters about them in
 * the Workspace not issued yet, and each issue with where it stands. A
 * number whose printing failed, with no signing, stands for nothing and is
 * left out; a letter a correction replaced names that correction.
 */
export async function readRelievingLetters(db: Db, schoolId: string, staffId: string): Promise<RelievingLettersView> {
  const [writing, issued] = await Promise.all([
    db
      .from("workspace_documents")
      .select("id, title")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .eq("is_template", false)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .then(readData),
    db
      .from("issued_documents")
      .select("id, number, title, issued_on, pdf_file_id, replaces_id, source_document_id")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .order("issued_at", { ascending: false })
      .then(readData),
  ]);
  const issues = issued ?? [];
  const signings =
    issues.length === 0
      ? []
      : (readData(
          await db
            .from("document_signings")
            .select("issue_id, completed_at, withdrawn_at")
            .eq("school_id", schoolId)
            .in(
              "issue_id",
              issues.map((i) => i.id),
            ),
        ) ?? []);
  const signingOf = new Map(signings.map((g) => [g.issue_id, g] as const));
  const printed = issues.filter((i) => i.pdf_file_id !== null);
  const replacedBy = new Map(printed.filter((i) => i.replaces_id !== null).map((i) => [i.replaces_id as string, i.number] as const));
  const issuedFrom = new Set(printed.map((i) => i.source_document_id).filter((x): x is string => x !== null));
  const stateOf = (i: (typeof issues)[number]): LetterState | null => {
    if (i.pdf_file_id !== null) return "issued";
    const g = signingOf.get(i.id);
    if (!g || g.completed_at) return null;
    return g.withdrawn_at ? "withdrawn" : "signing";
  };
  return {
    // A letter once issued is no longer being written; a correction starts from its issued copy.
    writing: (writing ?? []).filter((d) => !issuedFrom.has(d.id)).map((d) => ({ id: d.id, title: d.title })),
    issued: issues.flatMap((i) => {
      const state = stateOf(i);
      return state ? [{ id: i.id, number: i.number, title: i.title, issuedOn: i.issued_on, state, replacedBy: replacedBy.get(i.id) ?? null }] : [];
    }),
  };
}

/** For "Your time at the school": the person's own issued relieving letters that still stand, newest first. */
export async function readMyRelievingLetters(db: Db, schoolId: string, staffId: string): Promise<IssuedLetter[]> {
  const rows =
    readData(
      await db
        .from("issued_documents")
        .select("id, number, title, issued_on, replaces_id")
        .eq("school_id", schoolId)
        .eq("staff_id", staffId)
        .not("pdf_file_id", "is", null),
    ) ?? [];
  return standingLetters(rows.map((r) => ({ id: r.id, number: r.number, title: r.title, issuedOn: r.issued_on, replacesId: r.replaces_id })));
}

/**
 * Whom the Issue panel suggests for a relieving letter: the school's
 * principal, as the transfer certificate finds them (lib/admissions/leaving.ts),
 * and the leaver's own sign-in, so a principal who is the one leaving is
 * never asked to sign their own letter.
 */
export async function readRelievingSigners(db: Db, r: { schoolId: string; staffId: string }): Promise<{ principal: string | null; leaver: string | null }> {
  const [principal, leaver] = await Promise.all([
    db
      .from("staff")
      .select("user_id, staff_designations!inner(built_in_key)")
      .eq("school_id", r.schoolId)
      .eq("staff_designations.built_in_key", "principal")
      // On the staff today: one serving notice is still the principal.
      .or(`left_on.is.null,left_on.gte.${todayInIndia()}`)
      .not("user_id", "is", null)
      .limit(1)
      .then(readData),
    db.from("staff").select("user_id").eq("id", r.staffId).eq("school_id", r.schoolId).maybeSingle().then(readData),
  ]);
  return { principal: (principal ?? [])[0]?.user_id ?? null, leaver: leaver?.user_id ?? null };
}

/** A member of staff on the Workspace page's "Relieving letters": their last day, and the letter that stands for them or the one being written. */
export type LeaverToRelieve = { staffId: string; name: string; lastDay: string; issued: string | null; writingId: string | null };

/** How far back the Workspace page's "Relieving letters" reaches: a last day in the past year, or one still to come. */
export const LEAVERS_LOOK_BACK_DAYS = 365;

/**
 * For whoever issues the school's relieving letters, on the Workspace page:
 * the school's staff whose last day is saved, in the past year or still to
 * come, the latest last day first. For each, the newest printed letter no
 * correction replaced, else a letter about them being written in a Workspace
 * the person reads, not issued yet. Someone with neither name nor email is
 * left out, as "Make letter" refuses them.
 */
export async function readLeaversToRelieve(db: Db, schoolId: string, today: string): Promise<LeaverToRelieve[]> {
  const staff =
    (await db
      .from("staff")
      .select("id, full_name, email, left_on")
      .eq("school_id", schoolId)
      .not("left_on", "is", null)
      .gte("left_on", addDays(today, -LEAVERS_LOOK_BACK_DAYS))
      .order("left_on", { ascending: false })
      .then(readData)) ?? [];
  const people = staff.flatMap((p) => {
    const name = p.full_name?.trim() || p.email?.trim() || "";
    return name && p.left_on ? [{ staffId: p.id, name, lastDay: p.left_on }] : [];
  });
  if (people.length === 0) return [];
  const ids = people.map((p) => p.staffId);
  const [issued, writing] = await Promise.all([
    db
      .from("issued_documents")
      .select("id, number, title, issued_on, replaces_id, source_document_id, staff_id")
      .eq("school_id", schoolId)
      .in("staff_id", ids)
      .not("pdf_file_id", "is", null)
      .then(readData),
    db
      .from("workspace_documents")
      .select("id, staff_id")
      .eq("school_id", schoolId)
      .in("staff_id", ids)
      .eq("is_template", false)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .then(readData),
  ]);
  const printed = issued ?? [];
  const issuedFrom = new Set(printed.map((i) => i.source_document_id).filter((x): x is string => x !== null));
  return people.map((p) => {
    const standing = standingLetters(
      printed
        .filter((i) => i.staff_id === p.staffId)
        .map((i) => ({ id: i.id, number: i.number, title: i.title, issuedOn: i.issued_on, replacesId: i.replaces_id })),
    );
    const draft = (writing ?? []).find((d) => d.staff_id === p.staffId && !issuedFrom.has(d.id));
    return { ...p, issued: standing[0]?.number ?? null, writingId: draft?.id ?? null };
  });
}
