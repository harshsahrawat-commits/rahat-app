import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { hasTypedTeamCode, isRahatTeam } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { FeedbackReview, FeedbackReviews } from "./FeedbackReview";
import { FitRequests } from "./FitRequests";
import { isReviewId } from "./review-view";
import { TEAM_COPY, teamSchools } from "./team-view";

/**
 * The Rahat team's home: every school on Rahat, and whether its onboarding
 * case file is open. A school's name leads to its case file
 * (app/team/[school]/page.tsx), where a case is opened and added to
 * (docs/adapting-plan.md, section 5.1). Under the schools sit the schools'
 * Fit my school requests with the team's answers (docs/fit-my-school.md),
 * then the list of
 * fortnightly reviews of Feedback and ideas, and /team?review=<id> opens one
 * review in the schools' place (docs/adapting-plan.md, section 5.8, F2): an
 * address of its own under /team would be taken for a school's.
 *
 * The check is repeated here because Next builds this page whether or not the
 * layout renders it; for anyone else team_schools() answers nothing anyway.
 */
export default async function TeamHome({ searchParams }: { searchParams: Promise<{ review?: string | string[] }> }) {
  if (!(await isRahatTeam())) return null;
  // The password alone shows nothing: the authenticator app's code comes
  // first (#1003); the layout sends the member to type it.
  if (!(await hasTypedTeamCode())) return null;
  const { review } = await searchParams;
  if (isReviewId(review)) return <FeedbackReview id={review.toLowerCase()} />;

  const supabase = await createClient();
  const schools = teamSchools(readData(await supabase.rpc("team_schools")) ?? []);

  const cell = "border-b border-border px-4 py-3 text-left align-top";
  return (
    <>
      <h1 className="font-heading text-[32px] font-semibold leading-[1.2] tracking-tight text-text">{TEAM_COPY.title}</h1>
      <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{TEAM_COPY.lead}</p>

      {schools.length === 0 ? (
        <p className="mt-10 text-[18px] leading-[1.55] text-text">{TEAM_COPY.empty}</p>
      ) : (
        <table aria-label={TEAM_COPY.tableLabel} className="mt-10 w-full border-collapse text-[18px] leading-[1.45]">
          <thead>
            <tr>
              <th scope="col" className={`${cell} font-medium text-muted`}>
                {TEAM_COPY.columns.school}
              </th>
              <th scope="col" className={`${cell} font-medium text-muted`}>
                {TEAM_COPY.columns.address}
              </th>
              <th scope="col" className={`${cell} font-medium text-muted`}>
                {TEAM_COPY.columns.caseFile}
              </th>
            </tr>
          </thead>
          <tbody>
            {schools.map((s) => (
              <tr key={s.id}>
                <th scope="row" className={`${cell} font-medium text-text`}>
                  <Link href={s.caseHref} className="underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted">
                    {s.name}
                  </Link>
                </th>
                <td className={`${cell} text-muted`}>{s.address}</td>
                <td className={`${cell} ${s.caseOpen ? "text-text" : "text-muted"}`}>{s.caseWords}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <FitRequests />
      <FeedbackReviews />
    </>
  );
}
