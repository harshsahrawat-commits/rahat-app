"use server";

/**
 * Answering a family's question about its entry-level points
 * (docs/admissions.md, step 18). Whoever holds "admit children"
 * (pupils.admit) answers, once (the owner, 8 October 2026), the admin among
 * them since #1025 (the owner, 21 November 2026). The database holds the
 * rules (answer_admission_question, migration 20261008140000) and says why it
 * refuses; a refusal arrives here in plain words. Then the answer is emailed
 * to the family's sign-in address, best effort: the answer is saved and shows
 * on the family's own page whatever happens, and whether the email went is
 * recorded with it (note_admission_answer_email), so the Questions page says
 * so. The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { questionsCopy } from "@/app/[school]/admissions/entry-level/questions/copy";
import { sendQuestionAnswered } from "@/lib/email/question-answered";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = questionsCopy(DEFAULT_TERMS).errors;

export type AnswerResult = { ok: true; emailed: boolean } | { ok: false; error: string };

type Gate = { ok: true; actor: StaffActor } | { ok: false; error: string };

async function gate(slug: string): Promise<Gate> {
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "try_again" ? words.tryAgain : g.refusal === "sign_in" ? words.signIn : words.notAllowed };
  if (!can(g.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return g;
}

const HINTS: Record<string, string> = {
  admission_questions_not_allowed: words.notAllowed,
  admission_question_answered: words.answered,
  admission_answer_invalid: words.invalid,
};

/** Answers a question, once, and emails the answer to the family. */
export async function answerQuestion(slug: string, questionId: string, answer: string): Promise<AnswerResult> {
  const text = answer.trim();
  if (!isUuid(questionId)) return { ok: false, error: words.answered };
  if (text.length < 1 || text.length > 2000) return { ok: false, error: words.invalid };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { supabase } = g.actor;
  const { error } = await supabase.rpc("answer_admission_question", { p_question_id: questionId, p_answer: text });
  if (error) {
    if (error.hint && HINTS[error.hint]) return { ok: false, error: HINTS[error.hint]! };
    if (error.code === "42501") return { ok: false, error: words.notAllowed };
    console.error("[admission-questions] answer failed:", error);
    return { ok: false, error: words.couldntSave };
  }
  revalidatePath("/[school]", "layout");

  let emailed = false;
  try {
    const q = await supabase.from("admission_questions").select("application_id, question, answer").eq("id", questionId).single();
    if (q.error) throw q.error;
    const [app, person, school] = await Promise.all([
      supabase.from("admission_applications").select("reference, first_name, last_name, class_levels!inner(name)").eq("id", q.data.application_id).single(),
      supabase.from("admission_application_people").select("full_name, email").eq("application_id", q.data.application_id).eq("for_sign_in", true).limit(1).maybeSingle(),
      supabase.from("schools").select("name").eq("id", g.actor.schoolId).single(),
    ]);
    if (app.error || person.error || school.error) throw new Error("couldn't read the family or the school");
    if (person.data?.email) {
      const sent = await sendQuestionAnswered({
        to: person.data.email,
        parentName: person.data.full_name,
        childName: [app.data.first_name, app.data.last_name].filter(Boolean).join(" "),
        school: school.data.name,
        className: (app.data.class_levels as unknown as { name: string }).name,
        reference: app.data.reference,
        question: q.data.question,
        answer: q.data.answer ?? text,
      });
      emailed = sent.ok;
    }
  } catch (err) {
    console.error("[admission-questions] the answer's email failed (the answer is saved):", err);
  }
  // The register says whether the email went: the form that sent it is gone once the page redraws.
  const noted = await supabase.rpc("note_admission_answer_email", { p_question_id: questionId, p_emailed: emailed });
  if (noted.error) console.error("[admission-questions] couldn't record whether the email went:", noted.error);
  revalidatePath("/[school]", "layout");
  return { ok: true, emailed };
}
