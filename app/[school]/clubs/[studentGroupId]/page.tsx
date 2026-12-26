/**
 * The page of one house, club or team (docs/school-architecture.md, "Houses,
 * clubs and teams"): who is in charge, its captains, and its children Class by
 * Class, each name opening the child's page. Every member of staff may read
 * it, as they may see who is in which Section; the admin and whoever is in
 * charge name the captains (Captains.tsx). A house's points this year are
 * there for the admin, the principal and whoever is in charge of it alone.
 * Whoever may write a notice to its families opens the form on it from here.
 * The teacher in charge opens it from "Your responsibilities" on her home page,
 * the admin from the group's card in School set-up.
 *
 * Plain links, because Next.js 15.5 stalls its Link on long pages (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { mayWriteToGroup, noticesCopy } from "@/lib/notices/compose";
import { isAdminRole } from "@/lib/roles";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { childPageFrom } from "@/lib/school/child-back";
import { dayInWords } from "@/lib/school/dates";
import { totalInWords } from "@/lib/school/house-points";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import ColourSpot from "../../admin/clubs/ColourSpot";
import { clubsCopy } from "../../admin/clubs/copy";
import { schoolWords } from "../../admin/school-words";
import { todayInIndia } from "../../admin/subjects/logic";
import Parts from "../../admin/ui/Parts";
import { readAudienceKinds } from "../../notices/read";
import { groupCopy, type GroupCopy } from "../copy";
import Captains from "./Captains";
import { readGroupPage, type GroupChild } from "./read";

// Not "groupId", which Rahat's record of the screens a person opens reads as a teaching group (lib/habits/screens.ts).
type Params = { params: Promise<{ school: string; studentGroupId: string }> };

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";
const CHANGE = `inline-flex min-h-[44px] items-center text-[17px] ${LINK}`;
const day = (iso: string) => dayInWords(iso) ?? iso;
const said = (...parts: (string | null)[]) => parts.filter((p): p is string => p !== null);

/** With more children than this, each Class opens with a press, so a house of two hundred is not one long list. */
const OPEN_UP_TO = 60;

async function groupName(actor: StaffActor, groupId: string): Promise<string | null> {
  if (!isUuid(groupId)) return null;
  const { data } = await actor.supabase.from("student_groups").select("name").eq("school_id", actor.schoolId).eq("id", groupId).maybeSingle();
  return data?.name ?? null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { school, studentGroupId: groupId } = await params;
  const actor = await staffForPage(school);
  const name = actor ? await groupName(actor, groupId) : null;
  return name ? { title: `${name} — Rahat` } : {};
}

export default async function StudentGroupPage({ params }: Params) {
  const { school, studentGroupId: groupId } = await params;
  const actor = await staffForPage(school);
  if (!actor || !isUuid(groupId)) notFound();
  const [{ terms }, group, audiences] = await Promise.all([schoolWords(actor.schoolId), readGroupPage(actor, groupId, todayInIndia()), readAudienceKinds(actor)]);
  if (!group) notFound();
  const copy = groupCopy(terms);
  const students = group.classes.flatMap((c) => c.children);
  const open = students.length <= OPEN_UP_TO;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {isAdminRole(actor.role) ? (
        <p className="mb-3">
          <a href={`/${school}/admin/clubs`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
            ← {clubsCopy(terms).title}
          </a>
        </p>
      ) : null}
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {group.colour ? <ColourSpot colour={group.colour} /> : null}
        {group.name}
      </h1>
      <p className="mt-3 text-[18px] leading-[1.55] text-muted [overflow-wrap:anywhere]">
        <Parts parts={said(copy.kinds[group.kind], group.note, group.closedOn ? null : copy.count(group.today))} />
      </p>
      <p className="mt-1 text-[18px] leading-[1.55] text-text">{group.closedOn ? copy.closed(day(group.closedOn)) : copy.inCharge(group.inCharge)}</p>
      {group.points === null ? null : (
        <p className="mt-1 flex flex-wrap items-center gap-x-4 text-[18px] leading-[1.55] text-text">
          {copy.points(totalInWords(group.points))}
          {isAdminRole(actor.role) ? (
            <a href={`/${school}/admin/clubs/points`} className={CHANGE}>
              {clubsCopy(terms).points.title}
            </a>
          ) : null}
        </p>
      )}
      {mayWriteToGroup(audiences, group.id) ? (
        <p className="mt-2">
          <a href={`/${school}/notices/new?to=${group.id}`} className={CHANGE}>
            {noticesCopy(terms).write}
          </a>
        </p>
      ) : null}

      {students.length > 0 && (group.mayChange || students.some((c) => c.post)) ? (
        <Captains school={school} terms={terms} group={group.name} students={students} mayChange={group.mayChange} />
      ) : null}

      {group.closedOn ? null : (
        <section aria-labelledby="children" className="mt-10">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <h2 id="children" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
              {copy.children.heading}
            </h2>
            {group.kind === "house" ? (
              // Which house a child is in is the admin's alone.
              isAdminRole(actor.role) ? (
                <a href={`/${school}/admin/clubs/houses`} className={CHANGE}>
                  {clubsCopy(terms).houses.link}
                </a>
              ) : null
            ) : group.mayChange ? (
              <a href={`/${school}/clubs/${group.id}/children`} className={CHANGE}>
                {copy.choose.link}
              </a>
            ) : null}
          </div>
          {students.length === 0 ? <p className="mt-4 text-[18px] text-muted">{copy.children.none}</p> : null}
          {group.classes.map((c) => (
            <details key={c.name ?? "none"} open={open} className="mt-4 border-t border-border pt-3">
              <summary className="cursor-pointer text-[18px] font-medium text-text">
                {c.name ?? copy.children.noSection} <span className="ml-1 font-normal tabular-nums text-muted">{c.children.length}</span>
              </summary>
              <ul className="mt-2 grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3 min-[120rem]:grid-cols-4">
                {c.children.map((child) => (
                  <li key={child.memberId} className="flex min-h-[44px] flex-wrap items-center gap-x-3 text-[17px]">
                    <ChildLine copy={copy} child={child} href={childPageFrom(school, child.studentId, `/${school}/clubs/${group.id}`, group.name)} />
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      )}
    </section>
  );
}

function ChildLine({ copy, child: c, href }: { copy: GroupCopy; child: GroupChild; href: string }) {
  return (
    <>
      <a href={href} className={LINK}>
        {c.name}
      </a>
      <span className="text-[15px] text-muted">
        <Parts parts={said(c.section, c.post ? copy.captains.posts[c.post] : null, c.from ? copy.children.from(day(c.from)) : null)} />
      </span>
    </>
  );
}
