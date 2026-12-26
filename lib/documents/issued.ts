/**
 * Issued documents, as a Workspace document's page shows them (the documents'
 * core, pull request 10, part a): whether the person may issue it, what Issue
 * already knows (the kind of the school's document it was started from, and
 * the child it was made for), and what has been issued from it so far.
 *
 * Every read is the signed-in person's own, so row-level security decides:
 * issued_documents shows staff those about children whose details they may
 * see, those they issued, everything to the admin, and the school's own to
 * all staff (issued_document_readable() in the database). A failed read
 * throws (readData), so the page shows "couldn't load" rather than a
 * document that looks never issued.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { isSchoolDocumentKind } from "./school-documents";
import type { IssueKind } from "./issue";
import type { Replaceable } from "./corrections";
import { namesFor } from "./reads";

type Db = SupabaseClient<Database>;

export type IssueEntry = {
  id: string;
  kind: string;
  number: string;
  title: string;
  issuedOn: string;
  issuedByName: string | null;
  studentId: string | null;
  childName: string | null;
  /** The PDF is printed and filed: only then is it issued and checkable. */
  printed: boolean;
  /** When it was printed and filed, as an ISO time. */
  printedAt: string | null;
  shownToFamily: boolean;
  /** The number of the printed correction that replaced it, from this document or another; null while it stands. */
  replacedBy: string | null;
  /** The signing it was sent for (the signing tail's S2b), with how many have signed; null when it was issued at once. */
  signing: IssueSigning | null;
};

/** Where an issue's signing stands, and how many of its signers have signed. */
export type IssueSigning = { id: string; status: "waiting" | "complete" | "withdrawn"; signed: number; of: number };

/** The signings of these issues, read as the person may (signing_reaches_me()), by issue. */
async function signingsOf(db: Db, schoolId: string, issueIds: readonly string[]): Promise<Map<string, IssueSigning>> {
  const signings =
    readData(
      await db
        .from("document_signings")
        .select("id, issue_id, completed_at, withdrawn_at")
        .eq("school_id", schoolId)
        .in("issue_id", [...issueIds]),
    ) ?? [];
  if (signings.length === 0) return new Map();
  const signers =
    readData(await db.from("document_signers").select("id, signing_id").eq("school_id", schoolId).in("signing_id", signings.map((g) => g.id))) ?? [];
  const signatures =
    signers.length === 0
      ? []
      : (readData(await db.from("document_signatures").select("signer_id").eq("school_id", schoolId).in("signer_id", signers.map((x) => x.id))) ?? []);
  const signedIds = new Set(signatures.map((d) => d.signer_id));
  return new Map(
    signings.map((g) => {
      const mine = signers.filter((x) => x.signing_id === g.id);
      const status = g.completed_at ? "complete" : g.withdrawn_at ? "withdrawn" : "waiting";
      return [g.issue_id, { id: g.id, status, signed: mine.filter((x) => signedIds.has(x.id)).length, of: mine.length }] as const;
    }),
  );
}

/** What has been issued from one Workspace document, newest first. */
export async function readIssuesOf(db: Db, r: { schoolId: string; documentId: string; userId: string }): Promise<IssueEntry[]> {
  const rows =
    readData(
      await db
        .from("issued_documents")
        .select("id, kind, number, title, issued_on, issued_by, student_id, printed_at, family_visible_from")
        .eq("school_id", r.schoolId)
        .eq("source_document_id", r.documentId)
        .order("issued_at", { ascending: false }),
    ) ?? [];
  if (rows.length === 0) return [];
  const childIds = [...new Set(rows.map((x) => x.student_id).filter((x): x is string => x !== null))];
  const [names, children, corrections, signings] = await Promise.all([
    namesFor(db, r.schoolId, rows.map((x) => x.issued_by)),
    childIds.length > 0 ? db.from("students").select("id, full_name").in("id", childIds) : Promise.resolve({ data: [], error: null }),
    // The printed corrections of these issues, wherever they were issued from (a copy, another document).
    db
      .from("issued_documents")
      .select("number, replaces_id")
      .eq("school_id", r.schoolId)
      .in("replaces_id", rows.map((x) => x.id))
      .not("pdf_file_id", "is", null),
    signingsOf(db, r.schoolId, rows.map((x) => x.id)),
  ]);
  const childName = new Map(((readData(children) ?? []) as { id: string; full_name: string }[]).map((c) => [c.id, c.full_name]));
  const correctedBy = new Map(((readData(corrections) ?? []) as { number: string; replaces_id: string | null }[]).map((c) => [c.replaces_id, c.number]));
  return rows.map((x) => ({
    id: x.id,
    kind: x.kind,
    number: x.number,
    title: x.title,
    issuedOn: x.issued_on,
    issuedByName: x.issued_by === null ? null : x.issued_by === r.userId ? "you" : (names.get(x.issued_by) ?? null),
    studentId: x.student_id,
    childName: x.student_id ? (childName.get(x.student_id) ?? null) : null,
    printed: x.printed_at !== null,
    printedAt: x.printed_at,
    shownToFamily: x.family_visible_from !== null,
    replacedBy: correctedBy.get(x.id) ?? null,
    signing: signings.get(x.id) ?? null,
  }));
}

/**
 * The copy "Correct it" names (?correct=<id> on a document's page), when the
 * person may read it and it can still be replaced; null otherwise, so the
 * page simply opens as it would.
 */
export async function readCorrecting(db: Db, r: { schoolId: string; issueId: string }): Promise<Replaceable | null> {
  const [own, later] = await Promise.all([
    db
      .from("issued_documents")
      .select("id, number, kind, student_id, issued_on, family_visible_from, pdf_file_id")
      .eq("school_id", r.schoolId)
      .eq("id", r.issueId)
      .maybeSingle(),
    db.from("issued_documents").select("id").eq("school_id", r.schoolId).eq("replaces_id", r.issueId).not("pdf_file_id", "is", null).limit(1),
  ]);
  const x = readData(own);
  if (!x || x.pdf_file_id === null || (readData(later) ?? []).length > 0) return null;
  return {
    id: x.id,
    number: x.number,
    kind: x.kind,
    studentId: x.student_id,
    issuedOn: x.issued_on,
    shownToFamily: x.family_visible_from !== null,
  };
}

/**
 * The relieving letter about a member of staff that stands (printed, and not
 * replaced by a printed correction), as the copy a relieving letter's Issue
 * replaces when "Correct it" named none: a person who leaves has at most one
 * relieving letter that can be issued, whoever wrote it
 * (issued_documents_one_relieving_letter(), audit F-062), so a second letter,
 * made by the admin or a colleague who issues them, is issued as its
 * correction. Null when none stands, the person can't read it, or it was
 * issued from this very letter, whose own copies its Issue offers already.
 */
export async function readStandingRelievingLetter(
  db: Db,
  r: { schoolId: string; staffId: string; documentId: string },
): Promise<Replaceable | null> {
  const printed =
    readData(
      await db
        .from("issued_documents")
        .select("id, number, kind, student_id, issued_on, family_visible_from, source_document_id")
        .eq("school_id", r.schoolId)
        .eq("staff_id", r.staffId)
        .eq("kind", "letter")
        .not("pdf_file_id", "is", null)
        .order("issued_on", { ascending: false })
        .order("number", { ascending: false }),
    ) ?? [];
  if (printed.length === 0) return null;
  const replaced = new Set(
    (
      readData(
        await db
          .from("issued_documents")
          .select("replaces_id")
          .eq("school_id", r.schoolId)
          .in(
            "replaces_id",
            printed.map((x) => x.id),
          )
          .not("pdf_file_id", "is", null),
      ) ?? []
    ).map((x) => x.replaces_id),
  );
  const x = printed.find((p) => !replaced.has(p.id));
  if (!x || x.source_document_id === r.documentId) return null;
  return {
    id: x.id,
    number: x.number,
    kind: x.kind,
    studentId: x.student_id,
    issuedOn: x.issued_on,
    shownToFamily: x.family_visible_from !== null,
  };
}

export type IssueStart = {
  /** Whether the person may issue this document as some kind: the admin, or whoever holds a kind's issue tick (migration 20261221230000). */
  mayIssue: boolean;
  /**
   * The kinds the person may issue it as, in the panel's order: each kind has
   * its own tick, so a school chooses who issues what (audit F-123, F-062).
   * Issue checks the kind again (start_issue()).
   */
  kinds: IssueKind[];
  /** The kind of the school's document it was started from, while that version is still in use. */
  kind: IssueKind | null;
  layoutName: string | null;
  /** The child it was made for. */
  child: { id: string; name: string } | null;
  /**
   * The member of staff a letter is about, such as a leaver's relieving letter
   * (L11, migration 20261203090000): issued as a letter about them, by the
   * admin alone.
   */
  staff: { id: string; name: string } | null;
};

/**
 * What the Issue panel starts from: may the person issue, and the kind and
 * the child the document already carries. A school's document that has
 * since been replaced is no longer read by staff (only versions in use are),
 * so its kind is then left for the issuer to choose.
 */
export async function readIssueStart(
  db: Db,
  r: { schoolId: string; layoutId: string | null; studentId: string | null; staffId?: string | null },
): Promise<IssueStart> {
  if (r.staffId) return readStaffLetterStart(db, { schoolId: r.schoolId, staffId: r.staffId });
  const [may, layout, child] = await Promise.all([
    db.rpc("documents_kinds_i_issue", { s: r.schoolId, p_student: r.studentId }),
    r.layoutId
      ? db.from("document_layouts").select("name, kind, status").eq("id", r.layoutId).eq("school_id", r.schoolId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    r.studentId
      ? db.from("students").select("id, full_name").eq("id", r.studentId).eq("school_id", r.schoolId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const l = readData(layout) as { name: string; kind: string; status: string } | null;
  const c = readData(child) as { id: string; full_name: string } | null;
  const inUse = l !== null && l.status === "active" && isSchoolDocumentKind(l.kind);
  const kinds = ((readData(may) as string[] | null) ?? []).filter(isSchoolDocumentKind);
  return {
    mayIssue: kinds.length > 0,
    kinds,
    kind: inUse ? (l.kind as IssueKind) : null,
    layoutName: inUse ? l.name : null,
    child: c ? { id: c.id, name: c.full_name } : null,
    staff: null,
  };
}

/**
 * A letter about a member of staff (a relieving letter): issued as a letter
 * about them, by whoever holds "Issue relieving letters", which only the
 * admin holds until the school gives it to someone (migration
 * 20261221230000; start_issue() refuses anyone else, the principal
 * included), so the panel asks for that tick rather than who may issue for
 * children.
 */
async function readStaffLetterStart(db: Db, r: { schoolId: string; staffId: string }): Promise<IssueStart> {
  const [admin, person] = await Promise.all([
    db.rpc("documents_may_issue_kind", { s: r.schoolId, p_student: null, p_kind: "letter", p_about_staff: true }),
    db.from("staff").select("id, full_name, email").eq("id", r.staffId).eq("school_id", r.schoolId).maybeSingle(),
  ]);
  const p = readData(person) as { id: string; full_name: string | null; email: string | null } | null;
  return {
    mayIssue: readData(admin) === true,
    kinds: readData(admin) === true ? ["letter"] : [],
    kind: "letter",
    layoutName: null,
    child: null,
    staff: p ? { id: p.id, name: p.full_name?.trim() || p.email || "" } : null,
  };
}
