"use server";

/**
 * The Rahat team's hand on the fortnightly review of Feedback and ideas
 * (docs/adapting-plan.md, section 5.8, F2): answering a group, keeping the
 * address of the GitHub issue a group the team chose to build became, and
 * placing a piece in a group by hand or taking it out. Who is asking is read
 * again from their sign-in and the database is asked whether they are on the
 * team; the team's functions (migration 20261202150000) ask the same before
 * anything is read or changed, and refuse anyone else.
 */

import { revalidatePath } from "next/cache";
import { ANSWERS, REVIEW_COPY } from "@/app/team/review-copy";
import { isReviewId } from "@/app/team/review-view";
import { createClient } from "@/lib/supabase/server";
import { onTeamWithCode } from "@/lib/supabase/team-code-step";

const r = REVIEW_COPY.refusals;

export type ReviewField = "answer" | "school" | "url" | "group";
export type ReviewActionResult = { ok: true; value: undefined } | { ok: false; error: string; field?: ReviewField };

const done: ReviewActionResult = { ok: true, value: undefined };
const refuse = (error: string, field?: ReviewField): ReviewActionResult => (field ? { ok: false, error, field } : { ok: false, error });

/** The signed-in member of the Rahat team, or why not. */
async function teamMember() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, refusal: refuse(r.signIn) };
  const onTeam = await onTeamWithCode(supabase);
  if (onTeam.error) {
    console.error("[feedback-review] asking who is on the team failed:", onTeam.error.code, onTeam.error.message);
    return { ok: false as const, refusal: refuse(r.tryAgain) };
  }
  if (onTeam.data !== true) return { ok: false as const, refusal: refuse(r.notFound) };
  return { ok: true as const, supabase };
}

/** A refusal from the team's functions, in the screen's words. */
function refusal(where: string, error: { code?: string; hint?: string; message?: string }): ReviewActionResult {
  switch (error.hint) {
    case "feedback_team_only":
      return refuse(r.notFound);
    case "feedback_group_none":
    case "feedback_piece_none":
      return refuse(r.gone);
    case "feedback_answer":
      return refuse(r.gone, "answer");
    case "feedback_answer_school":
      return refuse(r.school, "school");
    case "feedback_issue_not_build":
      return refuse(r.notBuild, "url");
    case "feedback_issue_url":
      return refuse(r.url, "url");
    case "feedback_group_closed":
      return refuse(r.closed, "group");
    default:
      console.error(`[feedback-review] ${where} failed:`, error.code, error.message);
      return refuse(r.tryAgain);
  }
}

/** Answers a group, or takes its answer back with null; "build it for one school" names the school. */
export async function answerFeedbackGroup(input: { groupId?: unknown; answer?: unknown; schoolId?: unknown }): Promise<ReviewActionResult> {
  if (!isReviewId(input?.groupId)) return refuse(r.gone);
  const answer = input.answer === null ? null : ANSWERS.find((a) => a === input.answer);
  if (answer === undefined) return refuse(r.gone, "answer");
  const schoolId = answer === "build_for_this_school" ? input.schoolId : null;
  if (answer === "build_for_this_school" && !isReviewId(schoolId)) return refuse(r.school, "school");
  const m = await teamMember();
  if (!m.ok) return m.refusal;
  const answered = await m.supabase.rpc("team_feedback_answer", {
    p_group: input.groupId.toLowerCase(),
    p_answer: answer,
    p_school: typeof schoolId === "string" ? schoolId.toLowerCase() : null,
  });
  if (answered.error) return refusal("answering a group", answered.error);
  revalidatePath("/team");
  return done;
}

/** Keeps the address of the GitHub issue a group became, or clears it with an empty address. */
export async function keepFeedbackIssue(input: { groupId?: unknown; url?: unknown }): Promise<ReviewActionResult> {
  if (!isReviewId(input?.groupId)) return refuse(r.gone);
  if (typeof input.url !== "string" || input.url.length > 400) return refuse(r.url, "url");
  const url = input.url.trim();
  if (url !== "" && !/^https:\/\/github\.com\/[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}\/issues\/[0-9]{1,9}$/.test(url)) return refuse(r.url, "url");
  const m = await teamMember();
  if (!m.ok) return m.refusal;
  const kept = await m.supabase.rpc("team_feedback_issue", { p_group: input.groupId.toLowerCase(), p_url: url === "" ? null : url });
  if (kept.error) return refusal("keeping an issue's address", kept.error);
  revalidatePath("/team");
  return done;
}

/** Places a piece in a group by hand, or takes it out of every group with a null group. */
export async function placeFeedbackPiece(input: { pieceId?: unknown; groupId?: unknown }): Promise<ReviewActionResult> {
  if (!isReviewId(input?.pieceId)) return refuse(r.gone);
  if (input.groupId !== null && !isReviewId(input.groupId)) return refuse(r.gone, "group");
  const m = await teamMember();
  if (!m.ok) return m.refusal;
  const placed = await m.supabase.rpc("team_feedback_place", {
    p_piece: input.pieceId.toLowerCase(),
    p_group: typeof input.groupId === "string" ? input.groupId.toLowerCase() : null,
  });
  if (placed.error) return refusal("placing a piece", placed.error);
  revalidatePath("/team");
  return done;
}
