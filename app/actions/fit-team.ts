"use server";

/**
 * The Rahat team's answer to a Fit my school request (docs/fit-my-school.md;
 * the plan, section 5): a question back to the school's admin, planned, not
 * possible, or Ready, which asks Rahat to read the request again under the
 * admin's own sign-in and propose the change as cards the admin approves.
 * Who is asking is read again from their sign-in and the database is asked
 * whether they are on the team; team_answer_fit_request() (migration
 * 20261223010000) asks the same before anything is read or changed, refuses
 * anyone else, and never changes a school's setting.
 */

import { revalidatePath } from "next/cache";
import { FIT_TEAM_COPY, teamAnswerOf } from "@/app/team/fit-view";
import { isReviewId } from "@/app/team/review-view";
import { FIT_MAX } from "@/lib/fit/words";
import { createClient } from "@/lib/supabase/server";
import { onTeamWithCode } from "@/lib/supabase/team-code-step";

const r = FIT_TEAM_COPY.refusals;

export type FitTeamField = "kind" | "words";
export type FitTeamResult = { ok: true; value: undefined } | { ok: false; error: string; field?: FitTeamField };

const refuse = (error: string, field?: FitTeamField): FitTeamResult => (field ? { ok: false, error, field } : { ok: false, error });

/** A refusal from team_answer_fit_request(), in the team's words, by its hint. */
function refusal(error: { code?: string; hint?: string; message?: string }): FitTeamResult {
  switch (error.hint) {
    case "fit_team_only":
      return refuse(r.notFound);
    case "fit_no_request":
      return refuse(r.gone);
    case "fit_kind":
      return refuse(r.kind, "kind");
    case "fit_not_open":
      return refuse(r.notOpen);
    case "fit_empty":
      return refuse(r.empty, "words");
    case "fit_too_long":
      return refuse(r.tooLong, "words");
    default:
      console.error("[fit-team] answering a request failed:", error.code, error.message);
      return refuse(r.tryAgain);
  }
}

/** The team answers one request with one of its four answers and its message. */
export async function answerFitRequestAsTeam(input: { requestId?: unknown; kind?: unknown; words?: unknown }): Promise<FitTeamResult> {
  if (!isReviewId(input?.requestId)) return refuse(r.gone);
  const kind = teamAnswerOf(input.kind);
  if (kind === null) return refuse(r.kind, "kind");
  const words = typeof input.words === "string" ? input.words.trim() : "";
  if (words === "") return refuse(r.empty, "words");
  if (words.length > FIT_MAX) return refuse(r.tooLong, "words");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return refuse(r.signIn);
  const onTeam = await onTeamWithCode(supabase);
  if (onTeam.error) {
    console.error("[fit-team] asking who is on the team failed:", onTeam.error.code, onTeam.error.message);
    return refuse(r.tryAgain);
  }
  if (onTeam.data !== true) return refuse(r.notFound);

  const answered = await supabase.rpc("team_answer_fit_request", {
    p_request: input.requestId.toLowerCase(),
    p_kind: kind,
    p_words: words,
  });
  if (answered.error) return refusal(answered.error);
  revalidatePath("/team");
  return { ok: true, value: undefined };
}
