/**
 * The picture of the screen that goes with a piece of feedback (Harsh, 22
 * December 2026: a screenshot of the page the person is having the issue
 * with; option A: they look at it first and can remove it before sending).
 * docs/adapting-plan.md, section 5.8, row F1b. The rules both sides' screens,
 * the routes (app/api/feedback/picture) and Rahat's clock share, with nothing
 * in them a browser cannot load.
 *
 * Who may open a picture, and until which day, is the database's rule
 * (migration 20261225050000_feedback_carries_a_picture.sql); these only name
 * it and put it into words.
 */

import { FEEDBACK_PICTURE_WORDS } from "./words";

/**
 * How many India days a picture is kept, the day it was sent being the first:
 * one sent on 22 December 2026 opens until 21 March 2027. Change it here
 * alone; a picture already sent keeps the last day its sender was told.
 */
export const FEEDBACK_PICTURE_DAYS = 90;

/** The private bucket: no signed-in person reaches it, only Rahat's server (the migration's §1). */
export const FEEDBACK_PICTURE_BUCKET = "feedback-pictures";

export const FEEDBACK_PICTURE_TYPE = "image/jpeg";

/** The most a picture weighs, as the bucket allows: 2 MB. One of a full desktop screen is about 0.1 MB. */
export const FEEDBACK_PICTURE_MAX_BYTES = 2 * 1024 * 1024;

/** Whether these bytes are a JPEG, by how every JPEG starts and ends, never by what the sender calls them. */
export function isJpeg(bytes: Uint8Array): boolean {
  const n = bytes.length;
  return n > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes[n - 2] === 0xff && bytes[n - 1] === 0xd9;
}

/** A piece's picture as a list shows it: where it opens, and the line that says until when. */
export type SentPicture = { href: string; until: string };

/** Where a piece's picture opens (app/api/feedback/picture/[piece]). */
export function pictureHref(piece: string): string {
  return `/api/feedback/picture/${piece}`;
}

/** A day the database gives ("2027-03-21") as a person reads it ("21 March 2027"). */
function dayInWords(day: string): string {
  const moment = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(moment.getTime())) return day;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(moment);
}

/** The pictures the reader may open today, by piece, from feedback_pictures_to_open()'s rows. */
export function picturesByPiece(rows: readonly { feedback_id: string; last_day: string }[]): Map<string, SentPicture> {
  return new Map(rows.map((r) => [r.feedback_id, { href: pictureHref(r.feedback_id), until: FEEDBACK_PICTURE_WORDS.keptUntil(dayInWords(r.last_day)) }]));
}
