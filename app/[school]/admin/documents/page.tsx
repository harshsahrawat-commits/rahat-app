import type { Metadata } from "next";
import { readDocumentLook } from "@/lib/documents/look-read";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { documentsCopy } from "./copy";
import LookManager from "./LookManager";

// School set-up › Documents (the documents' core, pull request 7; the
// owner's choices of 2 November 2026): the school's letterhead, in one of
// three layouts taken from real school paper, its logos, the font of its
// documents and the prefix of its issue numbers, with a page beside them
// that shows the result as it is typed. This server page only reads; the
// client component saves through app/actions/setup-documents.ts.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(documentsCopy().title) : undefined,
  };
}

export default async function DocumentsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const copy = documentsCopy();
  const supabase = await createClient();

  const [look, schoolRes, issuedRes] = await Promise.all([
    readDocumentLook(supabase, found.id, { bothLogos: true }),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
    // Once anything is issued, the prefix stays (set_document_settings() refuses a new one).
    supabase.from("issued_documents").select("id", { count: "exact", head: true }).eq("school_id", found.id),
  ]);
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const session = currentId
    ? readData(await supabase.from("academic_sessions").select("name").eq("id", currentId).maybeSingle())
    : null;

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
    </div>
  );
}
