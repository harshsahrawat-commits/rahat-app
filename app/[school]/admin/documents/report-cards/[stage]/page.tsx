import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { isAdminOf, requireAdminSchool } from "@/app/[school]/admin/guard";
import { todayInIndia } from "@/lib/attendance/register";
import { readCardTerms } from "@/lib/documents/card-records";
import type { Unplaced } from "@/lib/documents/example-layout";
import { readSchoolGrades } from "@/lib/documents/grade-bands";
import { HPC_STAGE_INFO, hpcLayoutBody, isHpcStage } from "@/lib/documents/hpc";
import { sameDocument } from "@/lib/documents/editor/schema";
import { dayInWords, readLayout, readLayoutBodies, readReportCardLayouts } from "@/lib/documents/layouts";
import { readDocumentLook } from "@/lib/documents/look-read";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import CardEditor, { type CardVersion, type Shown } from "./CardEditor";

// One stage's report card (the documents' core, pull request 7, part 2):
// the A4 page in the school's letterhead and font, with what the admin can
// do beside it. Without changes in progress it shows the card in use, or
// Rahat's card until one is chosen; with a draft it opens the draft to
// change, saved as the admin types; ?version= shows an earlier version. The
// Versions list says which versions from Rahat's card carry the school's
// changes. The page can also show the card filled in for a child and a term
// of the current session (pull request 9, part 2), whose records CardFill
// asks for through app/actions/setup-card-fill.ts. Beside it the stage's
// grades (#512): CBSE's eight until the admin sets the school's own.
// This server page only reads; CardEditor saves through
// app/actions/setup-layouts.ts, and "Show Rahat your card" reads the
// school's own card through app/actions/setup-examples.ts.

// Reading a card is one model call that can take a few minutes, and a server
// action runs within its page's time on Vercel (the route segment config,
// maxDuration): five minutes, Vercel's default limit, as for the Calendar
// page's planner.
export const maxDuration = 300;
export async function generateMetadata({ params }: { params: Promise<{ school: string; stage: string }> }): Promise<Metadata> {
  const { school, stage } = await params;
  if (!isHpcStage(stage) || !(await isAdminOf(school))) return {};
  return { title: ADMIN_COPY.titles.forArea(`${documentsCopy().cards.heading}: ${HPC_STAGE_INFO[stage].name}`) };
}

export default async function ReportCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; stage: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const { school, stage } = await params;
  const { version } = await searchParams;
  const found = await requireAdminSchool(school);
  if (!isHpcStage(stage)) notFound();
  const words = documentsCopy().cards;
  const supabase = await createClient();

  const [look, layouts, terms, grades] = await Promise.all([
    readDocumentLook(supabase, found.id),
    readReportCardLayouts(supabase, found.id),
    readCardTerms(supabase, found.id, todayInIndia()),
    readSchoolGrades(supabase, found.id),
  ]);
  const mine = layouts.find((l) => l.stage === stage)!;
  const asked = typeof version === "string" ? mine.versions.find((v) => v.id === version) : undefined;

  // What the page shows: the version asked for, the draft, the card in use, or Rahat's card.
  let shown: Shown;
  let body: Json;
  let unplaced: Unplaced[] = [];
  let example = false;
  const open = asked ?? mine.draft ?? mine.active;
  if (open) {
    const opened = await readLayout(supabase, found.id, open.id);
    if (!opened || opened.stage !== stage) notFound();
    body = opened.body;
    unplaced = opened.status === "draft" ? opened.unplaced : [];
    example = opened.exampleFileId !== null;
    shown = {
      kind: opened.status === "draft" ? "draft" : opened.status === "active" ? "active" : "retired",
      layoutId: opened.id,
      label:
        opened.status === "draft" ? words.shownDraft : opened.status === "active" ? words.shownInUse : words.shownVersion(dayInWords(opened.madeAt)),
    };
  } else {
    body = hpcLayoutBody(stage) as Json;
    shown = { kind: "rahat", layoutId: null, label: words.rahats };
  }

  // Which versions from Rahat's card carry the school's changes, so two versions don't read the same.
  const rahats = hpcLayoutBody(stage);
  const bodies = await readLayoutBodies(
    supabase,
    found.id,
    mine.versions.filter((v) => v.source === "cbse_hpc").map((v) => v.id),
  );
  const versions: CardVersion[] = mine.versions.map((v) => ({
    id: v.id,
    status: v.status,
    made: dayInWords(v.madeAt),
    until: v.retiredAt ? dayInWords(v.retiredAt) : null,
    source: v.source,
    changed: v.source === "cbse_hpc" && !sameDocument(bodies.get(v.id), rahats),
  }));

  return (
    <CardEditor
      school={found.slug}
      target={{ type: "stage", stage, classes: mine.classes }}
      name={mine.name}
      shown={shown}
      body={body}
      hasActive={mine.active !== null}
      hasDraft={mine.draft !== null}
      versions={versions}
      unplaced={unplaced}
      example={example}
      terms={terms.terms}
      firstTerm={terms.first}
      font={look.font}
      letterhead={look.letterhead}
      grades={grades[stage]}
    />
  );
}
