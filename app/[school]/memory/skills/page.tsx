import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ScrollToHash from "@/components/app/ScrollToHash";
import { SKILLS_PAGE_COPY as COPY, skillsPage, type SkillCard } from "@/lib/agent/skills-page";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSkillsPage } from "./read";
import SkillItem from "./SkillItem";

// "Your skills" (the Rahat bar plan, pull request 20; mock-up 4), reached
// from My memory: the person's own skills and the school's, each with its
// steps, its version and how often the person used it, and, where they may
// change it, Edit the steps, Older versions and Stop using it. The admin
// also answers the skills a member of staff proposed for the whole school;
// whoever proposed one sees it here while it waits. A skill is kept from the
// Rahat bar ("keep this as a skill"), never from here.
//
// Every read is under the person's own sign-in (app/[school]/memory/skills/
// read.ts), so the database decides what they find, and every press goes
// through the skill functions that decide whose skill it is
// (app/actions/skills.ts). The [school] layout above has already turned away
// anyone not of the school.
export const metadata: Metadata = { title: `${COPY.title} — Rahat` };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

function List({ slug, id, heading, hint, cards, mode }: { slug: string; id: string; heading: string; hint?: string; cards: SkillCard[]; mode: "change" | "answer" | "read" }) {
  if (cards.length === 0) return null;
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="mt-10 scroll-mt-8">
      <h2 id={`${id}-heading`} className={H2}>
        {heading}
      </h2>
      {hint ? <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{hint}</p> : null}
      <ul className="mt-5 flex flex-col gap-4">
        {cards.map((c) => (
          <SkillItem key={c.skillId} slug={slug} card={c} mode={mode === "change" && !c.mayChange ? "read" : mode} />
        ))}
      </ul>
    </section>
  );
}

export default async function SkillsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) notFound();
  const admin = isAdminRole(actor.role);
  const reads = await readSkillsPage(actor.supabase, actor.schoolId, user.id);
  const page = skillsPage({ ...reads, me: user.id, admin });
  const none = page.yours.length + page.school.length + page.toAnswer.length + page.proposed.length === 0;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      {/* The admin's "Waiting for you" leads here at #to-answer; bring that part into view once the page is in. */}
      <ScrollToHash />
      <p>
        {/* A plain link: Next.js 15.5 stalls an in-app move to a long page such as My memory (#252). */}
        <a href={`/${school}/memory`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {COPY.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>

      {none ? <p className={`mt-8 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.none}</p> : null}

      <List slug={school} id="to-answer" heading={COPY.toAnswer} hint={COPY.toAnswerHint} cards={page.toAnswer} mode="answer" />
      <List slug={school} id="yours" heading={COPY.yours} cards={page.yours} mode="change" />
      <List slug={school} id="school" heading={COPY.school} hint={admin ? undefined : COPY.schoolHint} cards={page.school} mode="change" />
      <List slug={school} id="proposed" heading={COPY.proposed} hint={COPY.proposedHint} cards={page.proposed} mode="read" />
    </div>
  );
}
