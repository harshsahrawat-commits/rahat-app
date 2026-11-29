"use server";

/**
 * The morning's questions, worked on by the Rahat team and sent by email
 * (docs/adapting-plan.md, section 5.4; capability 6, A9): approving a
 * question, changing its words, withdrawing it, and sending one chosen person
 * the approved ones, a few at a time, from Rahat's own address.
 *
 * WHO. As every case action: the signed-in member is read again and asked of
 * the database whether they are on the Rahat team, and the school is found
 * through team_schools() (lib/adapting/case-member.ts). Anyone else is told
 * the page doesn't exist.
 *
 * HOW AN EMAIL GOES. The email is written down in the case first, with its
 * words and the token of its reply address, and its questions are put in it;
 * the database refuses a question that is not the person's own approved one
 * still to ask, one already waiting in another email, and anyone who said
 * stop or was taken off the case (migration 20261128010000). Only then is it
 * sent, through Resend, with replies going to reply+<token>@<receiving
 * domain>, so the reply reader (A10) knows which email a reply answers. The
 * email is then marked sent with the provider's id, which marks its
 * questions sent; or failed with why, which leaves them to go in the next
 * one. With no receiving domain set (RAHAT_REPLY_DOMAIN) nothing is written
 * or sent, because a reply would have nowhere to come back to.
 *
 * The member's own sign-in writes every row; no secret key is used here.
 */

import { EMAIL_COPY } from "@/app/team/[school]/emails-view";
import { RAHAT_OWNER_NAME, cleanAskedBy, nextEmail, providerId, replyAddress, replyDomain } from "@/lib/adapting/case-email";
import { isCaseId } from "@/lib/adapting/case-entry";
import { caseAdd, caseChange, caseRows } from "@/lib/adapting/case-db";
import { caseMemberOfCase, failed, refreshCase, refuse, type CaseRefusal } from "@/lib/adapting/case-member";
import { buildQuestionEmail } from "@/lib/adapting/question-email";
import { sendTrackedEmail } from "@/lib/email/resend";

const words = EMAIL_COPY;

export type CaseEmailField = "words" | "askedBy";
export type CaseEmailResult = { ok: true; value: undefined } | CaseRefusal<CaseEmailField>;
const done: CaseEmailResult = { ok: true, value: undefined };

/** Approves a question to go as it is, or takes the approval back. */
export async function approveCaseQuestion(slug: string, input: { questionId: string; approved: boolean }): Promise<CaseEmailResult> {
  if (!isCaseId(input?.questionId) || typeof input.approved !== "boolean") return refuse(words.errors.gone);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const changed = await caseChange(m.supabase, "case_questions", m.caseId, input.questionId.toLowerCase(), {
    approved_at: input.approved ? new Date().toISOString() : null,
  });
  if (changed.error) return questionRefusal("approving a question", changed.error);
  if (changed.data === null) return refuse(words.errors.gone);
  refreshCase(m.school.slug);
  return done;
}

/**
 * Changes a question's words and approves it as changed. A question's words
 * never change while it is approved, so the approval is taken back first and
 * given again with the new words; a question already sent never changes.
 */
export async function changeCaseQuestion(slug: string, input: { questionId: string; body: string }): Promise<CaseEmailResult> {
  if (!isCaseId(input?.questionId)) return refuse(words.errors.gone);
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (body.length < 1 || body.length > 2000) return refuse(words.errors.words, "words");
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const id = input.questionId.toLowerCase();
  // A question that went, was withdrawn or was answered keeps its words: said before anything is changed.
  const questions = await caseRows(m.supabase, "case_questions", m.caseId);
  if (questions.error) return failed("reading a question", questions.error);
  const q = questions.data.find((r) => r.id === id);
  if (!q || q.withdrawn_at !== null || q.answered_by_source_id !== null) return refuse(words.errors.gone);
  if (q.sent_at !== null) return refuse(words.errors.sent);
  for (const change of [{ approved_at: null }, { body }, { approved_at: new Date().toISOString() }]) {
    const changed = await caseChange(m.supabase, "case_questions", m.caseId, id, change);
    if (changed.error) return questionRefusal("changing a question", changed.error);
    if (changed.data === null) return refuse(words.errors.gone);
  }
  refreshCase(m.school.slug);
  return done;
}

/** Withdraws a question: it is kept in the case and never sent. */
export async function withdrawCaseQuestion(slug: string, input: { questionId: string }): Promise<CaseEmailResult> {
  if (!isCaseId(input?.questionId)) return refuse(words.errors.gone);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const changed = await caseChange(m.supabase, "case_questions", m.caseId, input.questionId.toLowerCase(), { withdrawn_at: new Date().toISOString() });
  if (changed.error) return questionRefusal("withdrawing a question", changed.error);
  if (changed.data === null) return refuse(words.errors.gone);
  refreshCase(m.school.slug);
  return done;
}

/** A question the database holds as it is: in an email being sent, or already sent. */
function questionRefusal(where: string, error: { hint?: string | null }): CaseRefusal<never> {
  if (error.hint === "case_question_in_email") return refuse(words.errors.inEmail);
  if (error.hint === "case_row_fixed") return refuse(words.errors.sent);
  return failed(where, error);
}

/** The database's refusals of an email or its questions that mean the case moved underneath the screen. */
const MOVED = new Set(["case_email_question", "case_email_question_taken", "case_email_question_changed", "case_email_person_stopped", "case_email_first_again", "case_email_first_missing", "case_email_full"]);

/**
 * Sends one chosen person their approved questions by email, a few at most.
 * `askedBy` is needed for a person's first email, which names who at the
 * school asked Rahat to learn.
 */
export async function sendCaseEmail(slug: string, input: { personId: string; askedBy?: string }): Promise<CaseEmailResult> {
  if (!isCaseId(input?.personId)) return refuse(words.cannotSend.gone);
  const domain = replyDomain(process.env);
  if (domain === null) return refuse(words.errors.noReplies);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const personId = input.personId.toLowerCase();

  const [people, questions, emails, links] = await Promise.all([
    caseRows(m.supabase, "case_people", m.caseId),
    caseRows(m.supabase, "case_questions", m.caseId),
    caseRows(m.supabase, "case_emails", m.caseId),
    caseRows(m.supabase, "case_email_questions", m.caseId),
  ]);
  for (const read of [people, questions, emails, links]) if (read.error) return failed("reading the case for an email", read.error);
  const next = nextEmail({ personId, people: people.data!, questions: questions.data!, emails: emails.data!, links: links.data! });
  if (!next.ok) return refuse(words.cannotSend[next.reason]);
  const person = people.data!.find((p) => p.id === personId)!;

  const askedBy = next.first ? cleanAskedBy(input.askedBy) : null;
  if (next.first && askedBy === null) return refuse(words.errors.askedBy, "askedBy");
  const written = buildQuestionEmail({
    schoolName: m.school.name,
    personName: person.full_name,
    askedBy: askedBy ?? "",
    ownerName: RAHAT_OWNER_NAME,
    first: next.first,
    questions: next.questions.map((q) => q.body),
  });
  if (!written.ok) return refuse(written.reason === "missing_name" ? words.errors.askedBy : words.errors.changed, written.reason === "missing_name" ? "askedBy" : undefined);

  // Written down first, with its questions: what the case says was asked is what goes.
  const email = await caseAdd(m.supabase, "case_emails", {
    case_id: m.caseId,
    school_id: m.school.id,
    person_id: personId,
    to_address: person.email!,
    first: next.first,
    asked_by: askedBy,
    subject: written.subject,
    body: written.text,
  });
  if (email.error) return MOVED.has(email.error.hint ?? "") ? refuse(words.errors.changed) : failed("writing down an email", email.error);
  const markFailed = (why: string) =>
    caseChange(m.supabase, "case_emails", m.caseId, email.data.id, { failed_at: new Date().toISOString(), failed_why: why });
  for (const q of next.questions) {
    const linked = await caseAdd(m.supabase, "case_email_questions", { email_id: email.data.id, question_id: q.id, case_id: m.caseId, school_id: m.school.id });
    if (linked.error) {
      await markFailed("not_sent");
      refreshCase(m.school.slug);
      return MOVED.has(linked.error.hint ?? "") ? refuse(words.errors.changed) : failed("putting a question in an email", linked.error);
    }
  }

  const sent = await sendTrackedEmail({ to: person.email!, subject: written.subject, text: written.text, replyTo: replyAddress(email.data.reply_token, domain) });
  if (!sent.ok) {
    const marked = await markFailed(sent.skipped ? "no_key" : sent.error.startsWith("resend_") ? "refused" : "network");
    if (marked.error) console.error("[case-emails] marking an email failed failed:", marked.error);
    refreshCase(m.school.slug);
    return refuse(words.errors.notSent);
  }
  // It has gone: recorded as sent, tried twice, so its questions are not asked again and its reply finds its case.
  const sentAt = new Date().toISOString();
  let marked = await caseChange(m.supabase, "case_emails", m.caseId, email.data.id, { sent_at: sentAt, provider_id: providerId(sent.id) });
  if (marked.error) marked = await caseChange(m.supabase, "case_emails", m.caseId, email.data.id, { sent_at: sentAt, provider_id: providerId(sent.id) });
  refreshCase(m.school.slug);
  if (marked.error || marked.data === null) {
    console.error("[case-emails] an email went but was not recorded as sent:", marked.error);
    return refuse(words.errors.notRecorded);
  }
  return done;
}
