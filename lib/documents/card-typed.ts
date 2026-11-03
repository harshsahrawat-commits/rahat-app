/**
 * The places on a report card that the Class teacher types (the documents'
 * core, pull request 11, part b; the owner's answer 1a of 3 November 2026),
 * and how long what is typed may be. Kept apart from card-journey.ts, which
 * reads the database, so a screen can use them without the server's code.
 */

/** The places on a card the Class teacher types, in the order a card prints them. */
export const TYPED_FIELDS = ["words.child", "words.parent", "words.result"] as const;
export type TypedField = (typeof TYPED_FIELDS)[number];

export const isTypedField = (v: unknown): v is TypedField => (TYPED_FIELDS as readonly unknown[]).includes(v);

/** The longest a typed place may be (report_card_entries_body_check). */
export const TYPED_MAX = 2000;
/** The longest a note with the cards, or a note sending one back, may be. */
export const CARD_NOTE_MAX = 1000;
