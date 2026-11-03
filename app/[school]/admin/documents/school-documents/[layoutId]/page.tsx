import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { isAdminOf, requireAdminSchool } from "@/app/[school]/admin/guard";
import { todayInIndia } from "@/lib/attendance/register";
import { readCardTerms } from "@/lib/documents/card-records";
import { dayInWords, readDocumentLayout, readSchoolDocuments } from "@/lib/documents/layouts";
import { readDocumentLook } from "@/lib/documents/look-read";
import { isUuid } from "@/lib/school/sessions";
import { createClient } from "@/lib/supabase/server";
import CardEditor, { type CardVersion, type Shown } from "../../report-cards/[stage]/CardEditor";

// One of the school's other documents ("Show Rahat your document", after
// the documents' core pull request 9): a certificate, a letter, a circular
// or a form the school showed Rahat, opened at any of its versions. The page
// shows the document's draft, else the version in use, else the version
// named; ?version= shows another. It is the report card's page (CardEditor)
// with the document's words: the school's own document beside Rahat's page,
// Make changes, Put these changes in use, Versions, and the page filled in
// for a child, or with the school's records alone when it names no child.
// This server page only reads; CardEditor saves through
// app/actions/setup-layouts.ts and app/actions/setup-school-documents.ts,
// and reads a new copy through app/actions/setup-examples.ts.

// Reading a new copy is one model call that can take a few minutes, within
// the page's time on Vercel (maxDuration), as on a stage's page.
export const maxDuration = 300;

export async function generateMetadata({ params }: { params: Promise<{ school: string; layoutId: string }> }): Promise<Metadata> {
  const { school } = await params;
  if (!(await isAdminOf(school))) return {};
  return { title: ADMIN_COPY.titles.forArea(documentsCopy().schoolDocuments.heading) };
}

export default async function SchoolDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; layoutId: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const { school, layoutId } = await params;
  const { version } = await searchParams;
  const found = await requireAdminSchool(school);
  if (!isUuid(layoutId)) notFound();
  const copy = documentsCopy().schoolDocuments;
  const words = copy.editor;
  const supabase = await createClient();

  const named = await readDocumentLayout(supabase, found.id, layoutId.toLowerCase());
  if (!named) notFound();
  const [look, docs, terms] = await Promise.all([
    readDocumentLook(supabase, found.id),
    readSchoolDocuments(supabase, found.id),
    readCardTerms(supabase, found.id, todayInIndia()),
  ]);
  const mine = docs.find((d) => d.kind === named.kind && d.name === named.name);
  if (!mine) notFound();
  const asked = typeof version === "string" ? mine.versions.find((v) => v.id === version) : undefined;
  const open = asked ?? mine.draft ?? mine.active ?? mine.versions.find((v) => v.id === named.id)!;
  const opened = open.id === named.id ? named : await readDocumentLayout(supabase, found.id, open.id);
  if (!opened) notFound();

  const shown: Shown = {
    kind: opened.status === "draft" ? "draft" : opened.status === "active" ? "active" : "retired",
    layoutId: opened.id,
    label: opened.status === "draft" ? words.shownDraft : opened.status === "active" ? words.shownInUse : words.shownVersion(dayInWords(opened.madeAt)),
  };
  const versions: CardVersion[] = mine.versions.map((v) => ({
    id: v.id,
    status: v.status,
    made: dayInWords(v.madeAt),
    until: v.retiredAt ? dayInWords(v.retiredAt) : null,
    source: v.source,
    changed: false,
  }));

  return (
    <CardEditor
      school={found.slug}
      target={{ type: "document", kind: mine.kind, kindLabel: copy.kinds[mine.kind], href: `/${found.slug}/admin/documents/school-documents/${layoutId.toLowerCase()}` }}
      name={mine.name}
      shown={shown}
      body={opened.body}
      hasActive={mine.active !== null}
      hasDraft={mine.draft !== null}
      versions={versions}
      unplaced={opened.status === "draft" ? opened.unplaced : []}
      example={opened.exampleFileId !== null}
      terms={terms.terms}
      firstTerm={terms.first}
      font={look.font}
      letterhead={look.letterhead}
    />
  );
}
