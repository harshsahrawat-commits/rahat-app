/**
 * Who may act on a school's case file, asked once for every server action
 * that touches one (docs/adapting-plan.md, section 5.1; pull requests A2 and
 * A3). Moved out of app/actions/case-file.ts so the actions that read a
 * case's files (app/actions/case-reading.ts) ask the same question the same
 * way: a "use server" file may export only actions, and a check kept in two
 * places is a check that drifts.
 *
 * WHO. The signed-in person is read again and the database is asked whether
 * they are on the Rahat team (is_rahat_team()) and, once they are, whether
 * they typed the authenticator app's code after the password (#1003,
 * onTeamWithCode()); the school is then found
 * through team_schools(), which answers nothing for anyone else. Anyone not
 * on the team is told the page doesn't exist, the words the page itself gives
 * them, so nobody at a school learns a case file is there (the owner's
 * decisions 8 and 18). The team's own functions refuse them again.
 *
 * For the server only (it reads the session's cookies).
 */

import { revalidatePath } from "next/cache";
import { CASE_COPY, caseSchool } from "@/app/team/[school]/case-view";
import { createClient } from "@/lib/supabase/server";
import { onTeamWithCode } from "@/lib/supabase/team-code-step";

const words = CASE_COPY;

/** A refusal in the screen's words, beside the field it is about when there is one. */
export type CaseRefusal<F extends string = string> = { ok: false; error: string; field?: F };

export function refuse<F extends string = string>(error: string, field?: F): CaseRefusal<F> {
  return field ? { ok: false, error, field } : { ok: false, error };
}

/** A failure nobody at the screen can do anything about: logged, and answered as "try again". */
export function failed(where: string, error: unknown): CaseRefusal<never> {
  console.error(`[case-file] ${where} failed:`, error);
  return refuse(words.refusals.tryAgain);
}

export type CaseMember = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  school: { id: string; slug: string; name: string; caseId: string | null };
};

/** The signed-in member of the Rahat team, and the school the page is for. */
export async function caseMember(slug: unknown): Promise<({ ok: true } & CaseMember) | CaseRefusal<never>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return refuse(words.refusals.signIn);
  const onTeam = await onTeamWithCode(supabase);
  if (onTeam.error) return failed("asking who is on the team", onTeam.error);
  if (onTeam.data !== true) return refuse(words.refusals.notFound);
  const schools = await supabase.rpc("team_schools");
  if (schools.error) return failed("reading the schools", schools.error);
  const school = caseSchool(schools.data ?? [], typeof slug === "string" ? slug : "");
  if (!school) return refuse(words.refusals.notFound);
  return { ok: true, supabase, school: { id: school.id, slug: school.slug, name: school.name, caseId: school.caseId } };
}

/** The same, for a school whose case file is open. */
export async function caseMemberOfCase(slug: unknown): Promise<({ ok: true; caseId: string } & CaseMember) | CaseRefusal<never>> {
  const m = await caseMember(slug);
  if (!m.ok) return m;
  if (!m.school.caseId) return refuse(words.refusals.noCase);
  return { ...m, caseId: m.school.caseId };
}

/** Draws the team's list and the school's case file again after a change. */
export function refreshCase(slug: string) {
  revalidatePath("/team");
  revalidatePath(`/team/${slug}`);
}
