/**
 * Skills from habits, the pure half (the Rahat bar plan, step 21; the agent
 * plan, decision 6): the habits engine's nightly count finds a job a member
 * of staff does with Rahat the same way ("3 of the last 4 Fridays"), four
 * weeks steady, and Rahat offers to keep it as a skill once it has done that
 * job again (migration 20261105120000, `rahat_skill_offers`).
 *
 * Here: which offers belong to today's questions (a Friday routine on a
 * Friday, an every-day one on any day), what Rahat is told about them, and
 * the words the card says about one. Shared by the card in the browser and
 * the server, so it imports nothing that runs only on the server
 * (./skill-offers-read.ts reads the rows).
 *
 * The model only notices that the question is the routine and writes the
 * skill's name and steps from what it just did; the offer, its key and the
 * evidence come from the database, never from the model.
 */

/** An open offer, as the person's own read of `rahat_skill_offers` finds it. */
export type SkillOffer = {
  /** The routine's tools joined by "+", then "|" and its weekday or "*". */
  key: string;
  tools: string[];
  /** 1 for Monday to 7 for Sunday, as Postgres's isodow counts; null for every day. */
  weekday: number | null;
  /** Done on `days` of `outOf`: of the window's days, or of that weekday's. */
  days: number;
  outOf: number;
};

/** An offer's key, as `rahat_skill_offers_key_check` allows. */
export const OFFER_KEY = /^[a-z][a-z0-9_.]*(\+[a-z][a-z0-9_.]*)*\|[1-7*]$/;
export const OFFER_KEY_MAX = 1000;

const WEEKDAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"] as const;

/** A day's weekday, 1 for Monday to 7 for Sunday (Postgres's isodow), from its date "2026-11-06". */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** "on 3 of the last 4 Fridays", "on 14 of the last 20 days you used Rahat". */
export function offerEvidence(o: { weekday: number | null; days: number; outOf: number }): string {
  if (o.weekday === null) return `on ${o.days} of the last ${o.outOf} days you used Rahat`;
  return `on ${o.days} of the last ${o.outOf} ${WEEKDAYS[o.weekday - 1] ?? "weeks"}`;
}

/** The offers for a question asked on a day: its weekday's, and the every-day ones. */
export function todaysOffers(offers: readonly SkillOffer[], day: string): SkillOffer[] {
  const weekday = isoWeekday(day);
  return offers.filter((o) => o.weekday === null || o.weekday === weekday);
}

/**
 * What Rahat is told about today's offers, after the person's line: the
 * routine's tools and when, and to offer the skill only once it has done that
 * job in this chat. Null when there is none.
 */
export function offersNote(offers: readonly SkillOffer[]): string | null {
  if (offers.length === 0) return null;
  const lines = [
    "The person often does the same job with you, and has not kept it as a skill yet:",
    ...offers.map((o) => `- with ${o.tools.join(", ")}, ${offerEvidence(o)} (offer "${o.key}")`),
    "If this chat is that job, do it as usual. Once you have proposed its last card, also propose keeping it as a skill with keep_as_skill, passing that offer, with a short name they would say and steps written from what you just did, in their words and never a tool's name. Say in one sentence that you noticed they do this often. Otherwise, say nothing about it.",
  ];
  return lines.join("\n");
}

/** The card's line about the offer, under its steps. */
export function offerLine(o: { weekday: number | null; days: number; outOf: number }): string {
  return `You did this the same way ${offerEvidence(o)}. Decline, and Rahat won't offer it again for four weeks.`;
}
