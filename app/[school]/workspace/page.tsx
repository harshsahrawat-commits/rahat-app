/**
 * The Workspace (docs/documents-plan.md; the documents' core brief, pull
 * request 4): every member of staff's own documents and files, those
 * colleagues share with them, and what they deleted in the last 30 days, as
 * one list with three tabs (the owner's answer 1a, 2 November 2026). A row of
 * its own in the side menu, after School calendar.
 *
 * Each row says when the document last changed and by whom, who is editing
 * it now, and who it is shared with (or whose it is). New document makes an
 * empty A4 page and opens it, or first asks whether to start from one of
 * the person's templates or one of the school's documents in use (the
 * owner's answer 2a, 3 November 2026); New presentation likewise offers the
 * school's slide template when there is one (the slides plan, pull request
 * 7); Share opens the document with its sharing box;
 * Delete asks once; Restore restores. Upload files, or files dropped on
 * the list, go into My documents (pull request 6).
 *
 * Below the list, for whoever issues the school's relieving letters (the
 * admin, and whoever holds "Issue relieving letters"), "Relieving letters":
 * the staff whose last day is saved, each with Make letter, or Open, or who
 * else is writing their letter (audit F-062; RelievingLetters.tsx).
 *
 * Row-level security decides what the person sees (document_access()); a
 * read that fails reaches the "couldn't load" screen, never an empty list.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { readCardTerms } from "@/lib/documents/card-records";
import { readLeaversToRelieve } from "@/lib/leaving/relieving-letter-read";
import { readSchoolFormats } from "@/lib/documents/layouts";
import { listWorkspace, readSlidesTemplateId } from "@/lib/documents/reads";
import { WORKSPACE_WORDS as w } from "@/lib/documents/words";
import { rowsFor, workspaceTab, WORKSPACE_TABS } from "@/lib/documents/workspace-view";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import RelievingLetters from "./RelievingLetters";
import WorkspaceList, { type TemplateChoice } from "./WorkspaceList";

export const metadata: Metadata = { title: "Workspace — Rahat" };

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { school } = await params;
  const { tab: asked } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) notFound();

  const tab = workspaceTab(asked);
  // Whoever issues relieving letters makes them (audit F-062): the tick the database checks, as my_codes() answers it.
  const relieves = actor.codes.includes("documents.issue_relieving");
  const [workspace, formats, slidesTemplate, leavers] = await Promise.all([
    listWorkspace(actor.supabase, { schoolId: actor.schoolId, userId: user.id }),
    readSchoolFormats(actor.supabase, actor.schoolId),
    readSlidesTemplateId(actor.supabase, actor.schoolId),
    relieves
      ? readLeaversToRelieve(actor.supabase, actor.schoolId, todayInIndia(), { staffId: actor.staffId, isAdmin: isAdminRole(actor.role) })
      : Promise.resolve([]),
  ]);
  // The term picker, only when one of the school's documents names a term's records.
  const terms = formats.some((f) => f.needs.term) ? await readCardTerms(actor.supabase, actor.schoolId, todayInIndia()) : { terms: [], first: null };
  const now = new Date();
  // The templates New document can start from: the person's own, then those shared with them.
  const templates: TemplateChoice[] = [
    ...workspace.mine.filter((d) => d.isTemplate && d.kind === "document").map((d) => ({ id: d.id, title: d.title, owner: null })),
    ...workspace.shared.filter((d) => d.isTemplate && d.kind === "document").map((d) => ({ id: d.id, title: d.title, owner: d.ownerName })),
  ];
  const counts = Object.fromEntries(WORKSPACE_TABS.map((t) => [t, workspace[t].length])) as Record<(typeof WORKSPACE_TABS)[number], number>;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{w.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{w.intro}</p>
      <WorkspaceList school={school} tab={tab} counts={counts} rows={rowsFor(workspace, tab, now)} templates={templates} formats={formats} terms={terms} slidesTemplate={slidesTemplate !== null} />
      {relieves ? <RelievingLetters school={school} leavers={leavers} /> : null}
      <p className={`mt-6 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{w.footnote}</p>
    </section>
  );
}
