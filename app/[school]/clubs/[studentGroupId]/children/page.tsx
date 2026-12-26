/**
 * Choose children (docs/school-architecture.md, "Houses, clubs and teams"):
 * the admin, or the teacher in charge of a club or a team, ticks who is in it,
 * one Section (?section=) at a time. Which house a child is in is the
 * admin's alone, on Give houses; so a house, a closed group and anyone who
 * may not change it go to the group's own page. Changes are made by
 * ChildrenManager.tsx through app/actions/clubs.ts; this page only reads.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MoveOn from "@/components/app/MoveOn";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { schoolWords } from "../../../admin/school-words";
import { todayInIndia } from "../../../admin/subjects/logic";
import { groupCopy } from "../../copy";
import { readGroup } from "../read";
import ChildrenManager from "./ChildrenManager";
import { readChooseChildren } from "./read";

type Params = { params: Promise<{ school: string; studentGroupId: string }> };

/** The club or team when this person may choose its children, else null. */
async function changeable(school: string, groupId: string) {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(groupId)) return { actor: null, group: null };
  return { actor, group: await readGroup(actor, groupId) };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { school, studentGroupId } = await params;
  const { group } = await changeable(school, studentGroupId);
  return group ? { title: `${groupCopy().choose.title(group.name)} — Rahat` } : {};
}

/** After a save the page loads afresh with how many children it changed. */
const savedCount = (value: unknown) => (typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : null);

export default async function ChooseChildrenPage({
  params,
  searchParams,
}: Params & { searchParams: Promise<{ section?: string | string[]; saved?: string | string[] }> }) {
  const { school, studentGroupId } = await params;
  const { section, saved } = await searchParams;
  const { actor, group } = await changeable(school, studentGroupId);
  if (!actor || !group) notFound();
  if (group.kind === "house" || !group.mayChange) return <MoveOn href={`/${school}/clubs/${group.id}`} />;
  const [{ terms }, { sessionId, sections, shown }] = await Promise.all([schoolWords(actor.schoolId), readChooseChildren(actor, group.id, section, todayInIndia())]);
  // An open page is read again by itself (components/app/ReminderBar.tsx).
  // With no Section in the address it would choose afresh each time, and the
  // ticks not saved yet would go. So the address names it from the start.
  if (shown && shown.id !== section) return <MoveOn href={`/${school}/clubs/${group.id}/children?section=${encodeURIComponent(shown.id)}`} />;
  const copy = groupCopy(terms).choose;

  return (
    <section className={`${PAGE_GUTTER} @container py-10 md:py-14`}>
      <p className="mb-3">
        <a href={`/${school}/clubs/${group.id}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {group.name}
        </a>
      </p>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title(group.name)}</h1>
      {shown ? (
        <>
          <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
          <ChildrenManager school={school} terms={terms} group={{ id: group.id, name: group.name }} sections={sections} shown={shown} saved={savedCount(saved)} />
        </>
      ) : (
        <p className="mt-8 text-[18px] text-muted">{sessionId === null ? copy.noSession : copy.noSections}</p>
      )}
    </section>
  );
}
