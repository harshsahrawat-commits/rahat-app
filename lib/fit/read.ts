/**
 * What Fit my school's page shows (app/[school]/fit/page.tsx): the admin's
 * requests at her school, newest first, each with where it stands, Rahat's
 * words on how it understood it, its cards, and the Rahat team's answers and
 * hers. Read under her own sign-in: the row rules let only the school's admin
 * read a request and its answers (migration 20261223010000), and only the
 * person a card was proposed to reads that card, so a request an earlier
 * admin sent shows without the card she was shown. A failed read throws
 * (readData), so the page shows "couldn't load", never an empty list.
 */

import { CARD_COLUMNS, type CardRow, type ShownCard } from "@/lib/agent/cards";
import { withChanges } from "@/lib/agent/chat-read";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import { readData } from "@/lib/supabase/read-guard";
import { answerDueBy, dueWords, isFitRule, sentDay, shownState, waitsForHerAnswer, withTheTeam } from "./rules";
import { FIT_WORDS, type FitRule, type FitState } from "./words";

/** The newest requests the page shows. */
export const REQUESTS_SHOWN = 100;

export type FitAnswer = { id: string; side: "team" | "school"; kind: string; words: string; at: string };

export type FitRequestView = {
  id: string;
  words: string;
  sentOn: string;
  /** The state as the database keeps it, and as she reads it. */
  state: FitState;
  shown: Exclude<FitState, "to_prepare">;
  /** "With the Rahat team. You'll have an answer by 8 AM on 10 December." while it is with the team, or that it is late once that time has passed. */
  due: string | null;
  /** The Rahat team asked Rahat to prepare it: the page has Rahat read it again, under her sign-in, when she opens it. */
  preparing: boolean;
  rahatWords: string | null;
  rule: FitRule | null;
  cards: ShownCard[];
  answers: FitAnswer[];
  canWithdraw: boolean;
  canAnswer: boolean;
};

type RequestRow = {
  id: string;
  words: string;
  state: string;
  sent_at: string;
  card_ids: string[];
  not_possible: string | null;
  rahat_words: string | null;
};

export async function readFitRequests(db: ServerSupabase, schoolId: string, now: Date = new Date()): Promise<FitRequestView[]> {
  const rows = (readData(
    await db
      .from("fit_requests")
      .select("id, words, state, sent_at, card_ids, not_possible, rahat_words")
      .eq("school_id", schoolId)
      .order("sent_at", { ascending: false })
      .limit(REQUESTS_SHOWN),
  ) ?? []) as RequestRow[];
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const cardIds = [...new Set(rows.flatMap((r) => r.card_ids ?? []))];
  const [answerRead, cardRead] = await Promise.all([
    db.from("fit_request_answers").select("id, request_id, side, kind, words, written_at").eq("school_id", schoolId).in("request_id", ids).order("written_at", { ascending: true }),
    cardIds.length === 0 ? null : db.from("rahat_cards").select(CARD_COLUMNS).in("id", cardIds),
  ]);
  const answers = readData(answerRead) ?? [];
  const cards = cardRead ? await withChanges(db, (readData(cardRead) ?? []) as CardRow[], now) : [];
  const cardById = new Map(cards.map((c) => [c.id, c]));
  return rows.map((r) => {
    const state = r.state as FitState;
    const open = withTheTeam(state);
    const said = answers
      .filter((a) => a.request_id === r.id)
      .map((a) => ({ id: a.id, side: a.side === "team" ? ("team" as const) : ("school" as const), kind: a.kind, words: a.words, at: a.written_at }));
    // Back with the team after her answer to its question: due the morning after that answer.
    const lastSent = said.filter((a) => a.side === "school").at(-1)?.at ?? r.sent_at;
    const due = answerDueBy(new Date(lastSent));
    return {
      id: r.id,
      words: r.words,
      sentOn: sentDay(r.sent_at),
      state,
      shown: shownState(state),
      due: open ? (now.getTime() < due.getTime() ? FIT_WORDS.dueBy(dueWords(due)) : FIT_WORDS.late) : null,
      preparing: state === "to_prepare",
      rahatWords: r.rahat_words,
      rule: isFitRule(r.not_possible) ? r.not_possible : null,
      cards: (r.card_ids ?? []).flatMap((id) => {
        const c = cardById.get(id);
        return c ? [c] : [];
      }),
      answers: said,
      canWithdraw: open,
      canAnswer: waitsForHerAnswer(state),
    };
  });
}
