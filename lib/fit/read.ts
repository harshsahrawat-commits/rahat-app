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
import { idBatches } from "@/lib/requests/read";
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
  /** "With the Rahat team. You'll have an answer by 8 AM on 10 December." while it waits for the team's answer, or that it is late once that time has passed; none once the team has answered. */
  due: string | null;
  /** The Rahat team asked Rahat to prepare it: the page has Rahat read it again, under her sign-in, when she opens it. */
  preparing: boolean;
  /** When the request last changed, as the database wrote it: the page reads a request to prepare again each time it changes. */
  updatedAt: string;
  /**
   * Rahat's words on how it understood the request, once it reached Ready (and later Done or Not now) or
   * Not possible, whether or not its cards can still be read here: a second admin does not read the first
   * one's cards, and a decided card is removed after 30 days. None while it is with the team.
   */
  rahatWords: string | null;
  /** A card of hers still waits for Approve here, so the page says that Not now leaves everything as it is. */
  offersNotNow: boolean;
  rule: FitRule | null;
  cards: ShownCard[];
  answers: FitAnswer[];
  canWithdraw: boolean;
  canAnswer: boolean;
};

/**
 * The states a request reaches through Rahat's reading, whose words on how it
 * understood her stay with it. Not possible counts only when Rahat answered it
 * with a rule that protects people: when the Rahat team answered Not possible,
 * Rahat's earlier words were about passing it on to the team, and the team's
 * own words say why.
 */
const UNDERSTOOD: ReadonlySet<FitState> = new Set(["ready", "done", "not_now"]);

type RequestRow = {
  id: string;
  words: string;
  state: string;
  sent_at: string;
  updated_at: string;
  card_ids: string[];
  not_possible: string | null;
  rahat_words: string | null;
};

export async function readFitRequests(db: ServerSupabase, schoolId: string, now: Date = new Date()): Promise<FitRequestView[]> {
  const rows = (readData(
    await db
      .from("fit_requests")
      .select("id, words, state, sent_at, updated_at, card_ids, not_possible, rahat_words")
      .eq("school_id", schoolId)
      .order("sent_at", { ascending: false })
      .limit(REQUESTS_SHOWN),
  ) ?? []) as RequestRow[];
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const cardIds = [...new Set(rows.flatMap((r) => r.card_ids ?? []))];
  // Fifty ids to a read: a request names every id in its address, and about 205 are refused (#442, #456).
  const [answerReads, cardReads] = await Promise.all([
    Promise.all(
      idBatches(ids).map((batch) =>
        db.from("fit_request_answers").select("id, request_id, side, kind, words, written_at").eq("school_id", schoolId).in("request_id", batch).order("written_at", { ascending: true }),
      ),
    ),
    Promise.all(idBatches(cardIds).map((batch) => db.from("rahat_cards").select(CARD_COLUMNS).in("id", batch))),
  ]);
  const answers = answerReads.flatMap((read) => readData(read) ?? []).sort((a, b) => a.written_at.localeCompare(b.written_at));
  // Each read's cards, at most fifty, get their changes read on their own, since
  // withChanges() names every approved card and every run in one read.
  const cardBatches = cardReads.map((read) => (readData(read) ?? []) as CardRow[]).filter((batch) => batch.length > 0);
  const cards = (await Promise.all(cardBatches.map((batch) => withChanges(db, batch, now)))).flat();
  const cardById = new Map(cards.map((c) => [c.id, c]));
  return rows.map((r) => {
    const state = r.state as FitState;
    const open = withTheTeam(state);
    const said = answers
      .filter((a) => a.request_id === r.id)
      .map((a) => ({ id: a.id, side: a.side === "team" ? ("team" as const) : ("school" as const), kind: a.kind, words: a.words, at: a.written_at }));
    // Due the morning after it came to the team: when she sent it, answered its question, or Rahat's
    // preparing broke off and it came back (the database moves updated_at only with the state).
    // Once the team has answered "prepare" it is Rahat's turn, so no time is promised.
    const waitsForTeam = state === "sent";
    const shownCards = (r.card_ids ?? []).flatMap((id) => {
      const c = cardById.get(id);
      return c ? [c] : [];
    });
    const due = answerDueBy(new Date(r.updated_at));
    return {
      id: r.id,
      words: r.words,
      sentOn: sentDay(r.sent_at),
      state,
      shown: shownState(state),
      due: waitsForTeam ? (now.getTime() < due.getTime() ? FIT_WORDS.dueBy(dueWords(due)) : FIT_WORDS.late) : null,
      preparing: state === "to_prepare",
      updatedAt: r.updated_at,
      rahatWords: UNDERSTOOD.has(state) || (state === "not_possible" && isFitRule(r.not_possible)) ? r.rahat_words : null,
      offersNotNow: shownCards.some((c) => c.state === "waiting"),
      rule: isFitRule(r.not_possible) ? r.not_possible : null,
      cards: shownCards,
      answers: said,
      canWithdraw: open,
      canAnswer: waitsForHerAnswer(state),
    };
  });
}
