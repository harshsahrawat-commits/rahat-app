/**
 * Keeps a member of staff's typed answer to a parent's question as a
 * standing answer (capability 3, R13; lib/requests/standing.ts says which
 * answer, for whom and until when). Called by the reply action after the
 * reply is written (app/actions/requests.ts, replyToRequest).
 *
 * The conversation, its recipient and the school's window are read through
 * the person's own client, which row-level security lets read the
 * conversations they are a side of. The row is written with the secret key,
 * because only Rahat's server writes standing answers
 * (request_standing_answers grants insert to service_role alone, migration
 * 20261110150000). A second press of Send, which writes no second message,
 * keeps no second answer.
 *
 * A failure is the caller's to log: the reply has gone either way, and a
 * standing answer is a help to other parents, never part of the reply.
 */

import type { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readSchoolSettings } from "@/lib/settings/read";
import { standingAudience, standingUntil, standingWords, type StandingMessage } from "./standing";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;
type AdminSupabase = ReturnType<typeof createAdminClient>;

/** What happened: kept, or why not. */
export type KeepResult = "kept" | "already_kept" | "not_a_standing_answer" | "school_keeps_none";

export async function keepStandingAnswer(
  db: ServerSupabase,
  admin: AdminSupabase,
  at: { schoolId: string; requestId: string; messageId: string },
): Promise<KeepResult> {
  const [requestRead, recipientRead, messagesRead] = await Promise.all([
    db.from("requests").select("school_id, asker_kind, kind").eq("id", at.requestId).maybeSingle(),
    db
      .from("request_recipients")
      .select("kind, via, via_section_id, via_teaching_group_id")
      .eq("request_id", at.requestId)
      .eq("current", true)
      .maybeSingle(),
    db
      .from("request_messages")
      .select("id, side, body, choice, drafted, sent_at, author_staff_id, author_name")
      .eq("request_id", at.requestId)
      .order("sent_at"),
  ]);
  const request = readData(requestRead);
  const recipient = readData(recipientRead);
  const messages = readData(messagesRead) ?? [];
  if (!request || request.school_id !== at.schoolId || !recipient) return "not_a_standing_answer";

  const audience = standingAudience({
    kind: recipient.kind,
    via: recipient.via,
    viaSectionId: recipient.via_section_id,
    viaGroupId: recipient.via_teaching_group_id,
  });
  const words = standingWords(
    { askerKind: request.asker_kind, kind: request.kind },
    messages.map(
      (m): StandingMessage => ({
        id: m.id,
        side: m.side as StandingMessage["side"],
        body: m.body,
        choice: m.choice,
        drafted: m.drafted,
        sentAt: m.sent_at,
      }),
    ),
    at.messageId,
  );
  const reply = messages.find((m) => m.id === at.messageId);
  if (!audience || !words || !reply?.author_name) return "not_a_standing_answer";

  const until = standingUntil(words.answeredAt, (await readSchoolSettings(db, at.schoolId)).standingAnswerHours);
  if (!until) return "school_keeps_none";

  const already = readData(
    await admin.from("request_standing_answers").select("id").eq("school_id", at.schoolId).eq("message_id", at.messageId).limit(1),
  );
  if ((already ?? []).length > 0) return "already_kept";

  const { error } = await admin.from("request_standing_answers").insert({
    school_id: at.schoolId,
    request_id: at.requestId,
    message_id: at.messageId,
    author_staff_id: reply.author_staff_id,
    author_name: reply.author_name,
    audience: audience.audience,
    section_id: audience.audience === "section" ? audience.sectionId : null,
    teaching_group_id: audience.audience === "group" ? audience.groupId : null,
    question: words.question,
    answer: words.answer,
    answered_at: words.answeredAt,
    until_at: until,
  });
  if (error) throw new Error(`couldn't keep the standing answer: ${error.message}`);
  return "kept";
}
