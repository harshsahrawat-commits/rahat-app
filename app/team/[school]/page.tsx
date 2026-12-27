import Link from "next/link";
import { caseRows } from "@/lib/adapting/case-db";
import { todayInIndia } from "@/lib/attendance/register";
import { TEAM_FEEDBACK_WORDS } from "@/lib/feedback/words";
import { TEAM_UPDATES_WORDS } from "@/lib/updates/words";
import { PROSE } from "@/lib/page-frame";
import { hasTypedTeamCode, isRahatTeam } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { dayInIndia } from "../team-view";
import AddNote from "./AddNote";
import LastNight from "./LastNight";
import OpenCaseButton from "./OpenCaseButton";
import PeopleChosen from "./PeopleChosen";
import SourceList from "./SourceList";
import UploadFiles from "./UploadFiles";
import { CASE_COPY, caseSchool, peopleView, sourcesView } from "./case-view";
import { emailsView } from "./emails-view";
import { findingsLines } from "./findings-view";
import { nightView, type NightStatus } from "./night-view";
import { PLAN_COPY } from "./plan/plan-copy";
import { readLines } from "./reading-view";

/**
 * A school's case file, for the Rahat team (docs/adapting-plan.md, section
 * 5.1; pull request A2): the one private place that holds everything learned
 * about the school while it is being set up. Here a member opens the case,
 * names the people the owner chose, adds a note of what was said on a visit
 * and uploads the documents and photos the school handed over. Under each
 * document and photo is what Rahat has read in it so far, with the way to
 * its own page (sources/[source]/page.tsx), where a member has Rahat read
 * it and checks the reading. Above them is last night's reading (A6): the
 * owner's brief, this morning's questions, approved and emailed from here
 * (A9), and the contradictions found. The week-two plan has its own page
 * (plan/page.tsx, A11), linked under the lead, and so does the school's
 * Feedback and ideas (feedback/page.tsx, F1), linked whether or not a case is
 * open, since feedback arrives after go-live, and so does New updates
 * (updates/page.tsx, F3), where the team tells the school what is new.
 *
 * FOR THE TEAM ONLY, as the layout says: the check is repeated here because
 * Next builds this page whether or not the layout renders it, and for anyone
 * else team_schools() answers nothing and the case's functions refuse. Nobody at
 * the school, the admin and the principal included, learns a case exists
 * (the owner's decisions 8 and 18).
 *
 * Laid out across a wide screen: the notes and documents, which a member
 * adds to on every visit, take the wider column, and the people chosen sit
 * beside them.
 */
export default async function CasePage({ params }: { params: Promise<{ school: string }> }) {
  if (!(await isRahatTeam())) return null;
  // The password alone shows nothing: the authenticator app's code comes
  // first (#1003); the layout sends the member to type it.
  if (!(await hasTypedTeamCode())) return null;

  const { school: slug } = await params;
  const supabase = await createClient();
  const school = caseSchool(readData(await supabase.rpc("team_schools")) ?? [], slug);

  const back = (
    <p className="text-[15px]">
      {/* Written out, not TEAM_HOME, so the product map reads where it leads. */}
      <Link href="/team" className="text-muted underline decoration-muted/40 decoration-1 underline-offset-4 hover:text-text">
        <span aria-hidden="true">← </span>
        {CASE_COPY.back}
      </Link>
    </p>
  );

  if (!school) {
    return (
      <>
        {back}
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{CASE_COPY.noSchool}</p>
      </>
    );
  }

  const heading = (
    <>
      {back}
      <h1 className="mt-4 font-heading text-[32px] font-semibold leading-[1.2] tracking-tight text-text">{school.name}</h1>
      <p className="mt-2 text-[18px] leading-[1.45] text-muted">
        {CASE_COPY.kicker}
        {school.openedAt ? `, ${CASE_COPY.openSince(dayInIndia(school.openedAt))}` : ""}
      </p>
    </>
  );

  if (!school.caseId) {
    return (
      <>
        {heading}
        <p className="mt-10 text-[18px] leading-[1.55] text-text">{CASE_COPY.notOpen.lead}</p>
        <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{CASE_COPY.notOpen.explain}</p>
        <OpenCaseButton slug={school.slug} />
        <p className="mt-4 text-[18px] leading-[1.55]">
          <Link href={`/team/${school.slug}/feedback`} className="font-semibold text-text underline decoration-1 underline-offset-4 hover:text-primary-hover">
            {TEAM_FEEDBACK_WORDS.toFeedback}
          </Link>
          <span className="text-muted">{`: ${TEAM_FEEDBACK_WORDS.toFeedbackLead}`}</span>
        </p>
        <p className="mt-4 text-[18px] leading-[1.55]">
          <Link href={`/team/${school.slug}/updates`} className="font-semibold text-text underline decoration-1 underline-offset-4 hover:text-primary-hover">
            {TEAM_UPDATES_WORDS.link}
          </Link>
          <span className="text-muted">{`: ${TEAM_UPDATES_WORDS.linkLead}`}</span>
        </p>
      </>
    );
  }

  // Through the team's own functions: nobody holds a right on a case table.
  const [peopleRead, sourcesRead, filesRead, proposalsRead, findingsRead, readingsRead, nightsRead, questionsRead, contradictionsRead, linksRead, statusRead, emailsRead, emailLinksRead] =
    await Promise.all([
      caseRows(supabase, "case_people", school.caseId),
      caseRows(supabase, "case_sources", school.caseId),
      caseRows(supabase, "case_files", school.caseId),
      caseRows(supabase, "case_proposals", school.caseId),
      caseRows(supabase, "case_findings", school.caseId),
      caseRows(supabase, "case_readings", school.caseId),
      caseRows(supabase, "case_nights", school.caseId),
      caseRows(supabase, "case_questions", school.caseId),
      caseRows(supabase, "case_contradictions", school.caseId),
      caseRows(supabase, "case_contradiction_findings", school.caseId),
      supabase.rpc("case_night_status", { p_case: school.caseId }),
      caseRows(supabase, "case_emails", school.caseId),
      caseRows(supabase, "case_email_questions", school.caseId),
    ]);
  const peopleRows = readData(peopleRead) ?? [];
  const people = peopleView(peopleRows);
  const sourceRows = readData(sourcesRead) ?? [];
  const sources = sourcesView(sourceRows, readData(filesRead) ?? [], peopleRows, school.caseId);
  // What Rahat has read in each document and photo: a line for each reading in use, and one for what it found (A5).
  const proposalLines = readLines(sourceRows, readData(proposalsRead) ?? []);
  const foundLines = findingsLines(sourceRows, readData(findingsRead) ?? [], readData(readingsRead) ?? []);
  const read = Object.fromEntries([...proposalLines].map(([id, lines]) => [id, [...(foundLines.has(id) ? [{ line: foundLines.get(id)!, checked: null }] : []), ...lines]]));
  const findingRows = readData(findingsRead) ?? [];
  // Last night's reading (A6): where the latest night stands, and the latest one saved into the case.
  const night = nightView({
    status: (readData(statusRead) ?? []) as unknown as NightStatus[],
    nights: readData(nightsRead) ?? [],
    people: peopleRows.filter((p) => p.removed_at === null),
    sources: sourceRows,
    questions: readData(questionsRead) ?? [],
    findings: findingRows,
    contradictions: readData(contradictionsRead) ?? [],
    links: readData(linksRead) ?? [],
  });
  // Who has approved questions to send by email, and how their last email went (A9).
  const emails = emailsView({
    people: peopleRows,
    questions: readData(questionsRead) ?? [],
    emails: readData(emailsRead) ?? [],
    links: readData(emailLinksRead) ?? [],
  });
  const cut = sources.all > sources.shown ? CASE_COPY.sources.cut(sources.shown, sources.all) : null;
  const askable = people.chosen.map((p) => ({ id: p.id, name: p.name }));
  // The server's moment this page was drawn: the forms work out today from it on a page left open past midnight.
  const drawnAt = Date.now();
  const today = todayInIndia(new Date(drawnAt));

  const box = "rounded-md border border-border p-5 sm:p-6";
  const h2 = "font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text";
  const h3 = "text-[18px] font-semibold text-text";
  const lead = `${PROSE} mt-2 text-[15px] leading-[1.5] text-muted`;
  return (
    <>
      {heading}
      <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{CASE_COPY.lead}</p>
      <p className="mt-4 text-[18px] leading-[1.55]">
        <Link href={`/team/${school.slug}/plan`} className="font-semibold text-text underline decoration-1 underline-offset-4 hover:text-primary-hover">
          {PLAN_COPY.toPlan}
        </Link>
        <span className="text-muted">{`: ${PLAN_COPY.toPlanLead}`}</span>
      </p>
      <p className="mt-4 text-[18px] leading-[1.55]">
        <Link href={`/team/${school.slug}/feedback`} className="font-semibold text-text underline decoration-1 underline-offset-4 hover:text-primary-hover">
          {TEAM_FEEDBACK_WORDS.toFeedback}
        </Link>
        <span className="text-muted">{`: ${TEAM_FEEDBACK_WORDS.toFeedbackLead}`}</span>
      </p>
      <p className="mt-4 text-[18px] leading-[1.55]">
        <Link href={`/team/${school.slug}/updates`} className="font-semibold text-text underline decoration-1 underline-offset-4 hover:text-primary-hover">
          {TEAM_UPDATES_WORDS.link}
        </Link>
        <span className="text-muted">{`: ${TEAM_UPDATES_WORDS.linkLead}`}</span>
      </p>

      <LastNight view={night} slug={school.slug} emails={emails} />

      <div className="mt-12 grid gap-x-16 gap-y-14 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section aria-labelledby="case-sources">
          <h2 id="case-sources" className={h2}>
            {CASE_COPY.sources.title}
          </h2>
          <p className={`${PROSE} mt-2 text-[18px] leading-[1.55] text-muted`}>{CASE_COPY.sources.lead}</p>
          <div className="mt-6 grid gap-6 min-[1800px]:grid-cols-2">
            <div className={box}>
              <h3 className={h3}>{CASE_COPY.note.title}</h3>
              <p className={lead}>{CASE_COPY.note.lead}</p>
              <div className="mt-5">
                <AddNote slug={school.slug} people={askable} today={today} drawnAt={drawnAt} />
              </div>
            </div>
            <div className={box}>
              <h3 className={h3}>{CASE_COPY.upload.title}</h3>
              <p className={lead}>{CASE_COPY.upload.lead}</p>
              <div className="mt-5">
                <UploadFiles slug={school.slug} people={askable} today={today} drawnAt={drawnAt} />
              </div>
            </div>
          </div>
          <SourceList slug={school.slug} kept={sources.kept} removed={sources.removed} cut={cut} read={read} />
        </section>

        <section aria-labelledby="case-people">
          <h2 id="case-people" className={h2}>
            {CASE_COPY.people.title}
          </h2>
          <p className={`${PROSE} mt-2 text-[18px] leading-[1.55] text-muted`}>{CASE_COPY.people.lead}</p>
          <PeopleChosen slug={school.slug} chosen={people.chosen} removed={people.removed} />
        </section>
      </div>
    </>
  );
}
