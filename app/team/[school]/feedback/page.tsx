import Link from "next/link";
import FeedbackPictureLink from "@/components/app/FeedbackPictureLink";
import { readFeedbackPictures } from "@/lib/feedback/pictures-read";
import { TEAM_FEEDBACK_WORDS as W } from "@/lib/feedback/words";
import { PROSE } from "@/lib/page-frame";
import { hasTypedTeamCode, isRahatTeam } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { dayInIndia } from "../../team-view";
import { CASE_COPY, caseSchool } from "../case-view";

/**
 * A school's Feedback and ideas, for the Rahat team (docs/adapting-plan.md,
 * section 5.8, pull request F1; the owner, 28 November 2026): everything the
 * school's staff and parents sent the Rahat team from their own Feedback and
 * ideas page, newest first, with who sent it and, until its last day, the
 * picture of the page they were on (row F1b). The team reads it all together
 * every two weeks (F2) and proposes to the school only what it chooses to.
 *
 * FOR THE TEAM ONLY, as the case's own pages: the check is repeated here
 * because Next builds this page whether or not the layout renders it, and
 * team_feedback() refuses anyone not on the team before it reads anything.
 * Nobody at the school reads any of it, the admin and the principal included:
 * no feedback goes straight to the school (the owner, 28 November 2026).
 *
 * It is the school's, not the case's: feedback arrives after go-live, when a
 * case may never have been opened, so it is read whether or not one is open.
 */
export default async function TeamFeedbackPage({ params }: { params: Promise<{ school: string }> }) {
  if (!(await isRahatTeam())) return null;
  // The password alone shows nothing: the authenticator app's code comes
  // first (#1003); the layout sends the member to type it.
  if (!(await hasTypedTeamCode())) return null;

  const { school: slug } = await params;
  const supabase = await createClient();
  const school = caseSchool(readData(await supabase.rpc("team_schools")) ?? [], slug);

  if (!school) {
    return (
      <>
        <p className="text-[15px]">
          <Link href="/team" className="text-muted underline decoration-muted/40 decoration-1 underline-offset-4 hover:text-text">
            <span aria-hidden="true">← </span>
            {CASE_COPY.back}
          </Link>
        </p>
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{W.noSchool}</p>
      </>
    );
  }

  const rows = readData(await supabase.rpc("team_feedback", { p_school: school.id })) ?? [];
  const pictures = await readFeedbackPictures(supabase, rows.map((r) => r.id));

  return (
    <>
      <p className="text-[15px]">
        <Link href={`/team/${school.slug}`} className="text-muted underline decoration-muted/40 decoration-1 underline-offset-4 hover:text-text">
          <span aria-hidden="true">← </span>
          {W.back}
        </Link>
      </p>
      <h1 className="mt-4 font-heading text-[32px] font-semibold leading-[1.2] tracking-tight text-text">{W.heading}</h1>
      <p className="mt-2 text-[18px] leading-[1.45] text-muted">{school.name}</p>
      <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{W.lead}</p>
      {rows.length === 0 ? (
        <p className="mt-10 text-[18px] leading-[1.55] text-text">{W.none}</p>
      ) : (
        <ul className="mt-10 grid gap-5 xl:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id} className="rounded-md border border-border p-5 sm:p-6">
              <p className="text-[15px] text-muted">
                <span className="font-semibold text-text">{W.from(r.writer_name, r.writer_role)}</span>
                {` · ${dayInIndia(r.sent_at)}`}
              </p>
              <p className="mt-3 whitespace-pre-line text-[18px] leading-[1.55] text-text">{r.words}</p>
              {pictures.get(r.id) ? <FeedbackPictureLink picture={pictures.get(r.id)!} /> : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
