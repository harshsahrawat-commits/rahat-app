import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { currentSchoolId, requireRole } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import {
  isExtractableIdentityType,
  type ExtractedField,
  type FieldKey,
  type FieldsPayload,
  FIELD_KEYS,
} from "@/lib/ingestion/fields";
import { pageRotate, type OcrPayload } from "@/lib/ingestion/ocr";
import { fieldLabel, queueCount, queueTotal, reasonLine } from "./task-copy";
import { buildReviewItems, taskStudentIds } from "./review-items";
import TaskGroup, { type GroupCandidate, type GroupField, type GroupTask } from "./TaskGroup";
import RerunCheck from "./RerunCheck";
import ReviewedTask from "./ReviewedTask";
import RetryReading from "./RetryReading";
import ScanCrop from "./ScanCrop";
import {
  UNREAD_AFTER_MS,
  UNREAD_LINES,
  savedOnLine,
  unreadStage,
  type UnreadStage,
} from "@/lib/ingestion/unread";
import { TASKS_HEADING_ID } from "./focus-after-resolve";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";

export const metadata = { title: "Tasks — Rahat" };

/**
 * The exceptions queue (parent program P1.5, ADR 0012): every routed doubt,
 * grouped by document, each beside the scan region it was read from — plus the
 * "unfinished" list, staged identity forms whose background check never
 * concluded (a died chain), each one re-runnable with a tap — plus documents
 * Rahat couldn't read at all, or didn't recognise as a form (issue #107), each
 * with "Try again". Office and principal only: this is the clerk's desk, not a
 * review gate — clean forms never appear here.
 */
export default async function TasksPage({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  // The clerk's desk: office + principal (plan 1.5). RLS additionally gates
  // task updates to privileged roles — this is the friendly layer.
  if (!(await requireRole(["principal", "office"]))) notFound();

  const tasks =
    readData(
      await supabase
        .from("verification_tasks")
        .select("id, document_id, student_id, field, reason, details, created_at")
        .eq("school_id", schoolId)
        .eq("status", "open")
        .order("created_at", { ascending: true }),
    ) ?? [];

  // Staged identity docs — those with open tasks render as groups; those
  // without are "unfinished" (their chain died before triage concluded).
  const stagedDocs =
    readData(
      await supabase
        .from("documents")
        .select("id, doc_type, extraction_status, storage_path, mime, extraction, updated_at, uploaded_at")
        .eq("school_id", schoolId)
        .eq("extraction_status", "staged")
        .order("updated_at", { ascending: true }),
    ) ?? [];

  const taskedDocIds = new Set(tasks.map((t) => t.document_id).filter(Boolean));
  const docsById = new Map(stagedDocs.map((d) => [d.id, d]));
  const unfinished = stagedDocs.filter(
    (d) => isExtractableIdentityType(d.doc_type) && !taskedDocIds.has(d.id),
  );

  // Documents Rahat couldn't finish reading (issue #107): a page never read
  // or details never read (saved longer ago than the few minutes capture takes,
  // so a form being read right now is not called a failure), and a staged
  // document the reader judged not to be a form. Nothing retries these by
  // itself. The wait counts from the SAVE, not the last change: a failed "Try
  // again" touches the row, and must not hide it for the next few minutes.
  const unreadCutoff = new Date(Date.now() - UNREAD_AFTER_MS).toISOString();
  const earlyDocs =
    readData(
      await supabase
        .from("documents")
        .select("id, doc_type, extraction_status, storage_path, mime, uploaded_at")
        .eq("school_id", schoolId)
        .in("extraction_status", ["pending", "extracted"])
        .lt("uploaded_at", unreadCutoff),
    ) ?? [];
  const unread = [...earlyDocs, ...stagedDocs.filter((d) => !taskedDocIds.has(d.id))]
    .map((d) => ({ ...d, stage: unreadStage(d) }))
    .filter((d): d is typeof d & { stage: UnreadStage } => d.stage !== null)
    .sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at));

  // Candidate students named by any doubt — hydrated school-wide (ADR 0011)
  // so the clerk sees who a contradiction points at. The same fallback also
  // hydrates a crop_mismatch task's committed student for the review section.
  const candidateIds = [...new Set(tasks.flatMap((t) => taskStudentIds(t)))];
  const candidates =
    (candidateIds.length > 0
      ? readData(
          await supabase
            .from("students")
            .select("id, full_name, admission_no, date_of_birth")
            .eq("school_id", schoolId)
            .in("id", candidateIds),
        )
      : []) ?? [];
  const candidatesById = new Map(candidates.map((c) => [c.id, c]));

  // A new child from a form joins a Class the office chooses (step 5a, #84),
  // in the school's own order and its own word for Class.
  const [classes, settings] = await Promise.all([
    supabase
      .from("class_levels")
      .select("id, name")
      .eq("school_id", schoolId)
      .order("sort_order", { ascending: true }),
    readSchoolSettings(supabase, schoolId),
  ]);
  const classOptions = readData(classes) ?? [];
  const classWord = termsFor(settings).Class;

  // Assemble one group per document, in first-doubt order.
  const groups: {
    documentId: string;
    docLabel: string;
    mime: string | null;
    storagePath: string;
    pageRotations: Record<number, 0 | 90 | 180 | 270>;
    tasks: GroupTask[];
    fields: Partial<Record<FieldKey, GroupField>>;
    candidates: GroupCandidate[];
  }[] = [];
  for (const t of tasks) {
    if (!t.document_id) continue;
    const doc = docsById.get(t.document_id);
    if (!doc) continue; // its document left 'staged' meanwhile — tasks resolve with it
    let group = groups.find((g) => g.documentId === t.document_id);
    if (!group) {
      const extraction = doc.extraction as
        | { fields?: FieldsPayload; ocr?: OcrPayload }
        | null;
      const payload = extraction?.fields;
      const fields: Partial<Record<FieldKey, GroupField>> = {};
      for (const key of FIELD_KEYS) {
        const f: ExtractedField | undefined = payload?.fields?.[key];
        if (!f) continue;
        fields[key] = { value: f.value, grounded: f.grounded, region: f.source_region };
      }
      // Each page's measured rotation (Phase D) so every clerk crop shows its
      // region upright even on a sideways photo, matched to the page that
      // region actually sits on. One entry per distinct page; a legacy payload
      // without a rotate resolves to 0 (today's behavior).
      const pageRotations: Record<number, 0 | 90 | 180 | 270> = {};
      for (const key of FIELD_KEYS) {
        const page = payload?.fields?.[key]?.source_region?.page;
        if (page != null && pageRotations[page] === undefined) {
          pageRotations[page] = pageRotate(extraction?.ocr, page);
        }
      }
      group = {
        documentId: t.document_id,
        docLabel: doc.doc_type === "admission_form" ? "Admission form" : "ID card form",
        mime: doc.mime,
        storagePath: doc.storage_path,
        pageRotations,
        tasks: [],
        fields,
        candidates: [],
      };
      groups.push(group);
    }
    group.tasks.push({ id: t.id, reason: t.reason, field: t.field as FieldKey | null });
    const ids = (t.details as { candidate_student_ids?: string[] } | null)
      ?.candidate_student_ids;
    for (const id of ids ?? []) {
      const c = candidatesById.get(id);
      if (c && !group.candidates.some((x) => x.id === c.id)) {
        group.candidates.push({
          id: c.id,
          fullName: c.full_name,
          admissionNo: c.admission_no,
          dateOfBirth: c.date_of_birth,
        });
      }
    }
  }

  // Open tasks whose document has already LEFT 'staged' — chiefly the
  // crop_mismatch doubts the post-commit fidelity check raises (the document is
  // 'committed' by then, so it never appears in the staged groups above), plus
  // any task orphaned by a crash between commit and resolution. Load their
  // documents and keep only the COMMITTED ones, so a task stranded on a
  // rejected form is never surfaced as "on the register" (invariant 7b — the
  // doubt is still never invisible; a rejected-form orphan is cleaned by the
  // crash-recovery path, not shown here).
  const nonStagedTaskDocIds = [
    ...new Set(
      tasks
        .map((t) => t.document_id)
        .filter((id): id is string => !!id && !docsById.has(id)),
    ),
  ];
  const nonStagedDocs =
    (nonStagedTaskDocIds.length > 0
      ? readData(
          await supabase
            .from("documents")
            .select("id, doc_type, extraction_status")
            .eq("school_id", schoolId)
            .in("id", nonStagedTaskDocIds),
        )
      : []) ?? [];
  const committedDocsById = new Map(
    nonStagedDocs
      .filter((d) => d.extraction_status === "committed")
      .map((d) => [d.id, { id: d.id, doc_type: d.doc_type }] as const),
  );

  const stagedDocIds = new Set(stagedDocs.map((d) => d.id));
  const reviewItems = buildReviewItems({
    tasks,
    stagedDocIds,
    committedDocsById,
    studentsById: new Map(candidates.map((c) => [c.id, { id: c.id, full_name: c.full_name }])),
  });

  // The whole width (owner's rule, 21 September 2026; issue #94): on a wide
  // screen the forms to check sit two to a row, each with the scan beside its
  // values, and sentences keep a readable measure.
  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <div>
        <h1
          id={TASKS_HEADING_ID}
          tabIndex={-1}
          className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight rounded-sm focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-4"
        >
          Tasks
        </h1>
        <p className="mt-2 text-muted text-[17px]">
          {queueCount(
            queueTotal({
              groups: groups.length,
              reviewItems,
              unfinished: unfinished.length,
              unread: unread.length,
            }),
          )}
        </p>

        {groups.length > 0 ? (
          <ul className="mt-8 grid gap-6 xl:grid-cols-2 items-start">
            {groups.map((g) => (
              <li key={g.documentId}>
                <TaskGroup {...g} classes={classOptions} classWord={classWord} />
              </li>
            ))}
          </ul>
        ) : null}

        {reviewItems.length > 0 ? (
          <div className="mt-12">
            <h2 className="font-heading font-semibold text-text text-[22px] leading-[1.2]">
              Committed forms to double-check
            </h2>
            <p className={`mt-2 text-muted text-[15px] ${PROSE}`}>
              These forms are already on the register, but a later check
              wasn&apos;t sure about a value. Open the student to compare it with
              the form, then mark it reviewed.
            </p>
            <ul className="mt-4 divide-y divide-border border border-border rounded-md overflow-hidden">
              {reviewItems.map((item) => (
                <li
                  key={item.taskId}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-bg"
                >
                  <div className="text-[14px] text-text">
                    <span className="font-medium">{item.docLabel}</span>
                    {item.field ? (
                      <span className="text-muted">
                        {" · "}
                        {fieldLabel(item.field)}
                      </span>
                    ) : null}
                    <p className="mt-1 text-muted text-[13px]">{reasonLine(item.reason)}</p>
                    {item.student ? (
                      <Link
                        href={`/${school}/students/${item.student.id}`}
                        className="mt-1 inline-block text-[14px] text-primary-hover underline underline-offset-2"
                      >
                        {item.student.fullName}
                      </Link>
                    ) : null}
                  </div>
                  <ReviewedTask taskId={item.taskId} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {unfinished.length > 0 ? (
          <div className="mt-12">
            <h2 className="font-heading font-semibold text-text text-[22px] leading-[1.2]">
              Unfinished checks
            </h2>
            <p className={`mt-2 text-muted text-[15px] ${PROSE}`}>
              These forms were saved but their register check didn&apos;t finish.
              Run it again — clean ones will file themselves.
            </p>
            <ul className="mt-4 divide-y divide-border border border-border rounded-md overflow-hidden">
              {unfinished.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-4 px-4 py-3 bg-bg">
                  <span className="text-[15px] text-text">
                    {d.doc_type === "admission_form" ? "Admission form" : "ID card form"}
                  </span>
                  <RerunCheck documentId={d.id} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {unread.length > 0 ? (
          <div className="mt-12">
            <h2 className="font-heading font-semibold text-text text-[22px] leading-[1.2]">
              Documents Rahat couldn&apos;t read
            </h2>
            <p className={`mt-2 text-muted text-[15px] ${PROSE}`}>
              These were saved, but Rahat couldn&apos;t read them, or they
              don&apos;t look like an admission or ID-card form. Try again, or
              keep a document that isn&apos;t a form on file.
            </p>
            <ul className="mt-4 divide-y divide-border border border-border rounded-md overflow-hidden">
              {unread.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-bg"
                >
                  <div className="text-[14px] text-text">
                    <span className="font-medium">
                      {d.doc_type === "admission_form"
                        ? "Admission form"
                        : d.doc_type === "id_card_form"
                          ? "ID card form"
                          : "Document"}
                    </span>
                    <span className="text-muted">
                      {" · "}
                      {savedOnLine(d.uploaded_at)}
                    </span>
                    <p className="mt-1 text-muted text-[13px]">{UNREAD_LINES[d.stage]}</p>
                    <ScanCrop storagePath={d.storage_path} mime={d.mime} region={null} />
                  </div>
                  <RetryReading documentId={d.id} stage={d.stage} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {groups.length === 0 &&
        unfinished.length === 0 &&
        reviewItems.length === 0 &&
        unread.length === 0 ? (
          <p className="mt-8 text-text text-[17px]">
            All caught up. New doubts from captured forms will appear here.
          </p>
        ) : null}
      </div>
    </section>
  );
}
