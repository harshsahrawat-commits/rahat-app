import Link from "next/link";
import Parts from "@/app/[school]/admin/ui/Parts";
import { caseRows } from "@/lib/adapting/case-db";
import { isCaseId } from "@/lib/adapting/case-entry";
import { PROSE } from "@/lib/page-frame";
import { hasTypedTeamCode, isRahatTeam } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { caseSchool, sourcesView } from "../../case-view";
import { findingsOf } from "../../findings-view";
import { READ_COPY } from "../../reading-copy";
import { readerChoices, readingsOf } from "../../reading-view";
import Findings from "./Findings";
import ListAnswers from "./ListAnswers";
import ProposalMarks from "./ProposalMarks";
import ReadFile from "./ReadFile";
import Reading from "./Reading";
import SalaryColumns from "./SalaryColumns";

// Reading a planner, a report card or a handbook into findings is one model
// call that can run for a minute or more, and "Read it" on this page waits
// for it: the page's time on Vercel (route segment config, maxDuration), as
// School set-up's Calendar and report card pages give their own readers.
export const maxDuration = 300;

const words = READ_COPY;

/**
 * One document or photo of a school's case file, with what Rahat read in it
 * (docs/adapting-plan.md, section 5.2, step 1; pull request A3): the
 * original as it was handed over on one side, and on the other each reading
 * kept as proposed set-up, for a member of the Rahat team to check against
 * the file. Here the member says what the file is (a year planner, a
 * timetable sheet, a report card, a certificate or a letter, a letterhead, a
 * salary sheet, and since A4 a staff list or a student list) and Rahat reads
 * it the way School set-up does; a list is read again with the member's
 * answers, and its records are downloaded in the import format. Since A5
 * anything else (a handbook, a circular, a rota, a register's page, photos
 * of one paper) is read into findings, which the member corrects or strikes
 * out beside the original. Nothing is saved to the school.
 *
 * FOR THE TEAM ONLY, as the layout says: the check is repeated here because
 * Next builds this page whether or not the layout renders it, and for
 * anyone else team_schools() answers nothing and the case's functions
 * refuse (the owner's decisions 8 and 18).
 *
 * Laid out across a wide screen: the original beside what was read, so the
 * two are checked against each other without leaving the page.
 */
export default async function CaseSourcePage({ params }: { params: Promise<{ school: string; source: string }> }) {
  if (!(await isRahatTeam())) return null;
  // The password alone shows nothing: the authenticator app's code comes
  // first (#1003); the layout sends the member to type it.
  if (!(await hasTypedTeamCode())) return null;

  const { school: slug, source: sourceParam } = await params;
  const supabase = await createClient();
  const school = caseSchool(readData(await supabase.rpc("team_schools")) ?? [], slug);

  if (!school || !school.caseId || !isCaseId(sourceParam)) {
    return (
      <>
        <p className="text-[15px]">
          {/* Written out, not TEAM_HOME, so the product map reads where it leads. */}
          <Link href="/team" className="text-muted underline decoration-muted/40 decoration-1 underline-offset-4 hover:text-text">
            <span aria-hidden="true">← </span>
            Schools
          </Link>
        </p>
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{words.noSource}</p>
      </>
    );
  }
  const caseId = school.caseId;
  const sourceId = sourceParam.toLowerCase();

  // Through the team's own functions: nobody holds a right on a case table.
  const [sourcesRead, filesRead, peopleRead, proposalsRead, findingsRead, readingsRead] = await Promise.all([
    caseRows(supabase, "case_sources", caseId),
    caseRows(supabase, "case_files", caseId),
    caseRows(supabase, "case_people", caseId),
    caseRows(supabase, "case_proposals", caseId),
    caseRows(supabase, "case_findings", caseId),
    caseRows(supabase, "case_readings", caseId),
  ]);
  const files = readData(filesRead) ?? [];
  const row = (readData(sourcesRead) ?? []).find((s) => s.id === sourceId);

  const back = (
    <p className="text-[15px]">
      <Link href={`/team/${school.slug}`} className="text-muted underline decoration-muted/40 decoration-1 underline-offset-4 hover:text-text">
        <span aria-hidden="true">← </span>
        {words.back(school.name)}
      </Link>
    </p>
  );
  if (!row) {
    return (
      <>
        {back}
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{words.noSource}</p>
      </>
    );
  }

  const listed = sourcesView([row], files, readData(peopleRead) ?? [], caseId);
  const source = (listed.kept[0] ?? listed.removed[0])!;
  const own = files.filter((f) => f.source_id === row.id).sort((a, b) => (a.part_no ?? 0) - (b.part_no ?? 0));
  const readable = row.removed_at === null && (row.kind === "document" || row.kind === "photo");
  const readings = readingsOf(row.id, readData(proposalsRead) ?? [], files, caseId);
  const { choices, hint } = readerChoices(own);
  const found = findingsOf(row.id, readData(findingsRead) ?? [], readData(readingsRead) ?? []);

  const h2 = "font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text";
  const lead = `${PROSE} mt-2 text-[18px] leading-[1.55] text-muted`;
  return (
    <>
      {back}
      <p className="mt-4 text-[15px] leading-[1.5] text-muted">
        <Parts parts={[source.kind, source.day, source.from]} />
      </p>
      <h1 className="mt-1 font-heading text-[32px] font-semibold leading-[1.2] tracking-tight text-text [overflow-wrap:anywhere]">{source.title}</h1>
      {row.removed_at !== null ? <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-text`}>{words.removed}</p> : null}

      <div className="mt-10 grid gap-x-16 gap-y-14 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="source-original">
          <h2 id="source-original" className={h2}>
            {words.original.title}
          </h2>
          <p className={lead}>{words.original.lead}</p>
          {source.body !== null ? <p className="mt-5 max-w-[80ch] whitespace-pre-wrap text-[18px] leading-[1.55] text-text [overflow-wrap:anywhere]">{source.body}</p> : null}
          {own.length === 0 && source.body === null ? <p className="mt-5 text-[18px] leading-[1.55] text-text">{words.original.none}</p> : null}
          <ul className="mt-5 flex flex-col gap-6">
            {source.files.map((f, i) => (
              <li key={f.id}>
                <p className="flex flex-wrap items-baseline gap-x-3 text-[15px] leading-[1.5]">
                  <a
                    href={f.href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={words.original.openAria(f.name)}
                    className="font-medium text-text underline decoration-muted/40 decoration-1 underline-offset-4 [overflow-wrap:anywhere] hover:decoration-muted"
                  >
                    {source.files.length > 1 ? `${words.original.part(i + 1)}: ${f.name}` : f.name}
                  </a>
                  <span className="text-muted">{f.size}</span>
                </p>
                {own[i]?.content_type.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a ten-minute private link, not an optimisable image
                  <img src={f.href} alt={words.original.pictureAlt(f.name)} className="mt-3 max-h-[80vh] w-auto max-w-full rounded-md border border-border" />
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="source-read">
          <h2 id="source-read" className={h2}>
            {words.read.title}
          </h2>
          {row.kind !== "document" && row.kind !== "photo" ? (
            <p className={lead}>{words.note}</p>
          ) : (
            <>
              <p className={lead}>{words.read.lead}</p>
              {readings.inUse.length === 0 && !found.asked ? <p className="mt-6 text-[18px] leading-[1.55] text-text">{words.read.empty}</p> : null}
              {found.asked ? <Findings slug={school.slug} view={found} editable={readable} /> : null}
              {readings.inUse.map((p) => (
                <article key={p.id} aria-labelledby={`reading-${p.id}`} className="mt-8 rounded-md border border-border p-5 sm:p-6">
                  <h3 id={`reading-${p.id}`} className="text-[20px] font-semibold leading-[1.3] text-text [overflow-wrap:anywhere]">
                    {p.title}
                  </h3>
                  <p className="mt-1 text-[15px] leading-[1.5] text-muted">
                    <Parts parts={[p.readOn, p.checkedWords]} />
                  </p>
                  <Reading reading={p} />
                  {readable ? <ProposalMarks slug={school.slug} proposalId={p.id} what={p.title} checked={p.checked} removed={false} /> : null}
                  {readable && p.download ? (
                    <p className="mt-6 max-w-[80ch] text-[15px] leading-[1.5] text-muted">
                      {/* A new tab, not the download attribute: a refusal comes back as plain words, which the member reads there. */}
                      <a href={p.download.href} target="_blank" rel="noreferrer" className="font-medium text-text underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted">
                        {words.download.link}
                      </a>
                      <span className="ml-2">{p.download.lead}</span>
                    </p>
                  ) : null}
                  {readable && p.salaryColumns ? <SalaryColumns slug={school.slug} sourceId={row.id} columns={p.salaryColumns} /> : null}
                  {readable && p.listAnswers ? <ListAnswers slug={school.slug} sourceId={row.id} answers={p.listAnswers} /> : null}
                </article>
              ))}

              {readable ? (
                <div className="mt-8 rounded-md border border-border p-5 sm:p-6">
                  <h3 className="text-[18px] font-semibold text-text">{readings.inUse.length > 0 || found.asked ? words.ask.again : words.ask.title}</h3>
                  <p className={`${PROSE} mt-2 text-[15px] leading-[1.5] text-muted`}>{words.ask.lead}</p>
                  {hint ? <p className={`${PROSE} mt-3 text-[15px] leading-[1.5] text-text`}>{hint}</p> : null}
                  {choices.length > 0 ? (
                    <div className="mt-5">
                      <ReadFile slug={school.slug} sourceId={row.id} choices={choices} replaces={readings.inUse.map((p) => p.kind)} hasFindings={found.standing.length > 0} />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {readings.earlier.length > 0 ? (
                <>
                  <h3 className="mt-12 text-[18px] font-semibold text-text">{words.read.earlier}</h3>
                  <p className="mt-1 text-[15px] leading-[1.5] text-muted">{words.read.earlierLead}</p>
                  <ul className="mt-3 border-t border-border">
                    {readings.earlier.map((p) => (
                      <li key={p.id} className="border-b border-border py-3 text-[15px] leading-[1.5] text-muted">
                        <p className="[overflow-wrap:anywhere]">{p.line}</p>
                        <p>
                          <Parts parts={[p.readOn, p.removedWords ?? ""]} />
                        </p>
                        {readable ? <ProposalMarks slug={school.slug} proposalId={p.id} what={p.title} checked={p.checked} removed /> : null}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          )}
        </section>
      </div>
    </>
  );
}
