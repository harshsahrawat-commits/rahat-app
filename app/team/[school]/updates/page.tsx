import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { hasTypedTeamCode, isRahatTeam } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { TEAM_UPDATES_WORDS as W } from "@/lib/updates/words";
import { dayInIndia } from "../../team-view";
import { CASE_COPY, caseSchool } from "../case-view";
import { ReleaseForm } from "./ReleaseForm";
import { ThankSenders } from "./ThankSenders";

/**
 * A school's New updates in Rahat, for the Rahat team (Harsh's answer F-285,
 * 5 December 2026; docs/adapting-plan.md, section 5.8, row F3): once a change
 * is built, tested and released, the team writes what is new here, as a Beta
 * or a Full version, and the school's users read it under For your
 * information and on their own updates page. Everyone at the school reads it
 * unless the team narrows one update to the staff or the families (the
 * coordinator, 22 December 2026). Beside the form, everything already
 * released for this school, newest first. A released update is never changed.
 * Under each, the feedback it answers (b68): the groups of feedback the
 * team chose to build, built yet or not, with somebody here to thank, each with how
 * many people here it thanks and never who, and Thank senders, which links the
 * group so those people read a thank-you on the update (migration
 * 20261224140000, team_update_feedback() and team_thank_for_update()).
 *
 * FOR THE TEAM ONLY, as the case's own pages: the check is repeated here
 * because Next builds this page whether or not the layout renders it, and
 * team_rahat_updates() and team_release_update() refuse anyone not on the
 * team before they read or write anything.
 */
export default async function TeamUpdatesPage({ params }: { params: Promise<{ school: string }> }) {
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

  const released = readData(await supabase.rpc("team_rahat_updates", { p_school: school.id })) ?? [];
  // The feedback each update answers or may answer, read for every update at once.
  const answers = await Promise.all(
    released.map(async (u) => readData(await supabase.rpc("team_update_feedback", { p_update: u.id })) ?? []),
  );
  const T = W.thanks;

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
      <div className="mt-10 grid gap-x-16 gap-y-12 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <section aria-label={W.heading} className="min-w-0">
          <ReleaseForm schoolId={school.id} />
        </section>
        <section aria-labelledby="updates-released" className="min-w-0">
          <h2 id="updates-released" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
            {W.releasedTitle}
          </h2>
          {released.length === 0 ? (
            <p className="mt-4 text-[18px] leading-[1.55] text-muted">{W.none}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-4">
              {released.map((u, i) => (
                <li key={u.id} className="rounded-md border border-border p-5 sm:p-6">
                  <p className="text-[15px] text-muted">
                    {`${dayInIndia(u.released_at)} · ${W.releases[u.release === "beta" ? "beta" : "full"]} · ${W.forWhom(u.for_whom)}`}
                  </p>
                  <p className="mt-2 font-semibold text-[18px] leading-[1.4] text-text">{u.title}</p>
                  <p className="mt-2 whitespace-pre-line text-[18px] leading-[1.55] text-text">{u.words}</p>
                  <section aria-labelledby={`answers-${u.id}`} className="mt-5 border-t border-border pt-4">
                    <h3 id={`answers-${u.id}`} className="font-semibold text-[16px] leading-[1.4] text-text">
                      {T.title}
                    </h3>
                    <p className="mt-1 text-[15px] leading-[1.5] text-muted">{T.lead}</p>
                    {answers[i]!.length === 0 ? (
                      <p className="mt-3 text-[15px] leading-[1.5] text-muted">{T.none}</p>
                    ) : (
                      <ul className="mt-3 flex flex-col gap-3">
                        {answers[i]!.map((g) => (
                          <li key={g.group_id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                            <div className="min-w-0">
                              <p className="text-[16px] leading-[1.45] text-text">{g.title}</p>
                              <p className="text-[14px] text-muted">{`${T.answers(g.answer)} · ${T.senders(g.senders)}`}</p>
                            </div>
                            {g.linked ? (
                              <p className="text-[15px] text-muted">{T.thanked}</p>
                            ) : (
                              <ThankSenders updateId={u.id} groupId={g.group_id} title={g.title} />
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
