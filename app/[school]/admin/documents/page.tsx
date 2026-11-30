import type { Metadata } from "next";
import { dayInWords, readReportCardLayouts, readSchoolDocuments } from "@/lib/documents/layouts";
import { fontStack } from "@/lib/documents/fonts";
import { readDocumentLook } from "@/lib/documents/look-read";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { documentsCopy } from "./copy";
import LookManager from "./LookManager";
import SlidesLook from "./SlidesLook";
import ReportCards, { type StageCard } from "./ReportCards";
import SchoolDocuments, { type SchoolDocumentCard } from "./SchoolDocuments";

// School set-up › Documents (the documents' core, pull request 7; the
// owner's choices of 2 November 2026): the school's letterhead, in one of
// three layouts taken from real school paper, its logos, the font of its
// documents and the prefix of its issue numbers, with a page beside them
// that shows the result as it is typed; and, below, the report card layout
// each stage uses (pull request 7, part 2); and the school's other documents
// it has shown Rahat ("Show Rahat your document"); between them, the colour
// of titles in the school's own slide theme (the slides plan, pull request
// 3) and which presentation is the school's slide template (pull request 7).
// This server page only
// reads; the client components save through app/actions/setup-documents.ts,
// app/actions/setup-layouts.ts and app/actions/setup-examples.ts.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(documentsCopy().title) : ADMIN_COPY.titles.refused,
  };
}

export default async function DocumentsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const copy = documentsCopy();
  const supabase = await createClient();

  const [look, layouts, docs, schoolRes, issuedRes, templateRes] = await Promise.all([
    readDocumentLook(supabase, found.id, { bothLogos: true }),
    readReportCardLayouts(supabase, found.id),
    readSchoolDocuments(supabase, found.id),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
    // Once anything is issued, the prefix stays (set_document_settings() refuses a new one).
    supabase.from("issued_documents").select("id", { count: "exact", head: true }).eq("school_id", found.id),
    // The school's slide template, by its title (the slides plan, pull request 7).
    supabase.rpc("school_slides_template", { p_school_id: found.id }).select("document_id, title"),
  ]);
  const template = readData(templateRes)?.[0] ?? null;
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const session = currentId
    ? readData(await supabase.from("academic_sessions").select("name").eq("id", currentId).maybeSingle())
    : null;

  const cards = copy.cards;
  const stages: StageCard[] = layouts.map((l) => ({
    stage: l.stage,
    name: l.name,
    classes: l.classes,
    status: [
      l.active ? cards.inUse(dayInWords(l.active.activatedAt ?? l.active.madeAt)) : cards.notChosen,
      l.draft ? cards.draftWaiting(dayInWords(l.draft.madeAt)) : null,
    ]
      .filter((part): part is string => !!part)
      // "Not chosen yet. Rahat's card is ready." already ends a sentence: no second full stop.
      .reduce((said, part) => (said === "" ? part : `${said}${said.endsWith(".") ? "" : "."} ${part}`), ""),
    hasActive: l.active !== null,
  }));

  const own = copy.schoolDocuments;
  const documents: SchoolDocumentCard[] = docs.map((d) => ({
    id: d.id,
    name: d.name,
    kind: d.kind,
    status: [d.active ? own.inUse(dayInWords(d.active.activatedAt ?? d.active.madeAt)) : own.notInUse, d.draft && d.active ? own.draftWaiting(dayInWords(d.draft.madeAt)) : null]
      .filter((part): part is string => !!part)
      .join(". "),
  }));

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <LookManager
        school={found.slug}
        saved={{
          preset: look.settings.preset,
          name: look.settings.name ?? "",
          lines: look.settings.lines,
          logo: look.logoFileId && look.logos.logo ? { fileId: look.logoFileId, src: look.logos.logo } : null,
          boardLogo:
            look.settings.boardLogoFileId && look.logos.boardLogo ? { fileId: look.settings.boardLogoFileId, src: look.logos.boardLogo } : null,
          font: look.font,
          prefix: look.prefix ?? "",
        }}
        schoolName={look.schoolName}
        sessionName={session?.name ?? null}
        prefixFixed={readCount(issuedRes) > 0}
      />
      <SlidesLook
        school={found.slug}
        saved={look.headingColour}
        brand={{ name: look.letterhead.name, logo: look.letterhead.logo }}
        font={fontStack(look.font)}
        template={template ? { documentId: template.document_id, title: template.title } : null}
      />
      <ReportCards school={found.slug} stages={stages} />
      <SchoolDocuments school={found.slug} documents={documents} />
    </div>
  );
}
