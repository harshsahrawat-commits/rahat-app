/**
 * What the Rahat team typed before it releases a new update in Rahat (Harsh's
 * answer F-285; docs/adapting-plan.md, section 5.8, row F3), checked before
 * the database is asked: a title and what's new, trimmed and within the
 * lengths team_release_update() holds (migration 20261224130000), Full
 * version or Beta, and who reads it, Everyone unless the team narrows it to
 * Staff or Families (the coordinator, 22 December 2026). The press's own key
 * makes a second press of the same form one update, not two (releaseTry).
 *
 * Pure: no Supabase, no React. A refusal names the words' key in
 * TEAM_UPDATES_WORDS.refusals and the box it is about.
 */

import { AUDIENCES, RELEASES, UPDATE_TITLE_MAX, UPDATE_WORDS_MAX, type Audience, type Release } from "./words";

export type ReleaseField = "title" | "words" | "release" | "forWhom";
export type ReleaseRefusal = "empty" | "tooLong" | "release" | "for" | "noSchool" | "tryAgain";

export type ReleaseInput = { schoolId: string; title: string; words: string; release: Release; forWhom: Audience; key: string };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** One press of Release: its key, and what was typed when the key was made. */
export type ReleaseTry = { key: string; what: string };

/**
 * The key for the next press: the last one while nothing typed has changed, so
 * a press repeated after a dropped answer makes one update; a new one once
 * anything has, because the database answers a repeated key with the first
 * update and would drop the correction without a word.
 */
export function releaseTry(last: ReleaseTry | null, typed: object): ReleaseTry {
  const what = JSON.stringify(typed);
  return last?.what === what ? last : { key: crypto.randomUUID(), what };
}

type Checked = { ok: true; value: ReleaseInput } | { ok: false; error: ReleaseRefusal; field?: ReleaseField };

export function releaseInputOf(input: {
  schoolId?: unknown;
  title?: unknown;
  words?: unknown;
  release?: unknown;
  forWhom?: unknown;
  key?: unknown;
}): Checked {
  if (!isId(input?.schoolId)) return { ok: false, error: "noSchool" };
  if (!isId(input.key)) return { ok: false, error: "tryAgain" };
  const title = text(input.title);
  const words = text(input.words);
  if (title === "") return { ok: false, error: "empty", field: "title" };
  if (words === "") return { ok: false, error: "empty", field: "words" };
  if (title.length > UPDATE_TITLE_MAX) return { ok: false, error: "tooLong", field: "title" };
  if (words.length > UPDATE_WORDS_MAX) return { ok: false, error: "tooLong", field: "words" };
  const release = RELEASES.find((r) => r === input.release);
  if (release === undefined) return { ok: false, error: "release", field: "release" };
  const forWhom = input.forWhom === undefined || input.forWhom === "" ? "everyone" : AUDIENCES.find((a) => a === input.forWhom);
  if (forWhom === undefined) return { ok: false, error: "for", field: "forWhom" };
  return { ok: true, value: { schoolId: input.schoolId.toLowerCase(), title, words, release, forWhom, key: input.key.toLowerCase() } };
}

/** Which update and which group of feedback the team links, so the group's senders read a thank-you (b68). */
export type ThankInput = { updateId: string; groupId: string };

export function thankInputOf(input: { updateId?: unknown; groupId?: unknown }): { ok: true; value: ThankInput } | { ok: false } {
  if (!isId(input?.updateId) || !isId(input.groupId)) return { ok: false };
  return { ok: true, value: { updateId: input.updateId, groupId: input.groupId } };
}
