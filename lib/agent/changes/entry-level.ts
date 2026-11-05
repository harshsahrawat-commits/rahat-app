/**
 * The office's changes on entry-level admissions (the Rahat bar, pull request
 * 12, its third part; docs/admissions.md, steps 15 to 18 and 21a): running
 * Rahat's own checks on a scheme's unchecked claims, accepting or refusing
 * one claim, building an entry Class's next list, ending a seat offered on a
 * list, and answering a family's question about its points. Each is carried
 * out by the page's own action once the person presses Approve
 * (./entry-level-run.ts).
 *
 * Publishing a list and the draw of lots stay on their pages: publishing
 * shows the list to every family and emails them all, and a draw is a
 * witnessed event (the owner is asked whether the bar should do them too).
 *
 * Decision 2 of docs/rahat-bar.md: what emails a family cannot be called back,
 * and the card says so before the tap. An answer and an offer ended are
 * emailed; the checks settle many claims at once; a list built replaces the
 * draft before it. So those cards cannot be undone, and one claim decided
 * can, back to how it stood.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { CLAIM_STATUSES, MAX_NOTE, REASONS } from "@/lib/admissions/entry-claim-checks";
import { ROUNDS } from "@/lib/admissions/entry-lists";
import { dayInWords } from "../cards";
import type { ChangeSpec } from "./spec";

export const CHECK_CLAIMS_TOOL = "check_entry_claims";
export const DECIDE_CLAIM_TOOL = "decide_entry_claim";
export const BUILD_LIST_TOOL = "build_entry_list";
export const END_OFFER_TOOL = "end_entry_offer";
export const ANSWER_TOOL = "answer_admission_question";

const Words = (max: number) => z.string().trim().min(1).max(max);
const Id = z.guid();

/** A refusal's reason as the application's page words it (app/[school]/admissions/[applicationId]/copy.ts). */
export const REASON_WORDS: Record<(typeof REASONS)[number], string> = {
  no_proof: "no proof",
  unreadable: "the proof can't be read",
  name_mismatch: "the name doesn't match",
  address_mismatch: "the address doesn't match",
  original_mismatch: "the original didn't match the upload",
  not_accepted_document: "not an accepted document",
  not_found: "not found in the school's records",
  outside_bands: "outside every distance band",
  other: "another reason",
};

export const ROUND_WORDS: Record<(typeof ROUNDS)[number], string> = { first: "first list", second: "second list", later: "later list" };

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

// ── Running Rahat's checks ─────────────────────────────────────────────────

export const ClaimChecks = z.object({ schemeId: Id, session: Words(40), unchecked: z.number().int().min(1) });
export type ClaimChecks = z.infer<typeof ClaimChecks>;

export const checkClaimsChange: ChangeSpec<ClaimChecks> = {
  tool: CHECK_CLAIMS_TOOL,
  title: "Run Rahat's checks on the claims",
  schema: ClaimChecks,
  lines: (c) => [
    `${c.unchecked === 1 ? "1 claim" : `${c.unchecked} claims`} still to check for ${c.session}`,
    "Rahat settles the ones the school's own records answer: a girl child, a brother or sister at the school, a staff member's child. The rest stay for you to check.",
    "A claim Rahat settles can be put back to unchecked on the Claims page.",
  ],
  fields: [],
};

export const checkClaimsTitle = (session: string) => `Run Rahat's checks on ${session}'s claims`;

export const checkClaimsSummary = (c: Pick<ClaimChecks, "session">, n: { accepted: number; refused: number; left: number }) =>
  cap(`Checked ${c.session}'s claims: ${n.accepted} accepted, ${n.refused} refused, ${n.left} left for the office`);

// ── One claim ──────────────────────────────────────────────────────────────

export const ClaimDecision = z
  .object({
    claimId: Id,
    reference: Words(20),
    child: Words(170),
    className: Words(40),
    /** Rahat's label for the criterion: "A brother or sister studies here". */
    criterion: Words(120),
    /** What the family claimed, in words. */
    claimed: z.string().trim().max(300),
    /** A locality the family typed, not in the school's list: accepted only in a band. */
    typed: z.string().trim().min(1).max(120).nullable(),
    /** How it stood, which the decision must still match, and Undo puts back. */
    from: z.enum(CLAIM_STATUSES),
    fromReason: z.enum(REASONS).nullable(),
    fromNote: z.string().trim().max(MAX_NOTE).nullable(),
    fromBandId: Id.nullable(),
    to: z.enum(CLAIM_STATUSES),
    /** A refusal's reason. */
    reason: z.enum(REASONS).nullable(),
    /** A note kept with the claim, for a parent's question later. */
    note: z.string().trim().max(MAX_NOTE).nullable(),
    /** The band a typed locality is placed in, when accepted. */
    bandId: Id.nullable(),
    /** The scheme's distance bands, for a typed locality. */
    bands: z.array(z.object({ id: Id, label: Words(120), points: z.number().int() })).max(20),
  })
  .refine((d) => d.to !== d.from || d.reason !== d.fromReason || d.bandId !== d.fromBandId || d.note !== d.fromNote, { message: "a change" })
  .refine((d) => (d.to === "refused") === (d.reason !== null), { message: "a refusal, and only a refusal, has a reason" })
  // As decide_entry_claim holds it: a typed locality is accepted with the band it is placed in, and only it takes one.
  .refine((d) => (d.bandId !== null) === (d.to === "accepted" && d.typed !== null), { message: "a typed locality, accepted, in a band" })
  .refine((d) => d.bandId === null || d.bands.some((b) => b.id === d.bandId), { message: "one of the scheme's bands" })
  .refine((d) => d.to !== "unchecked" || d.note === null, { message: "no note when put back" });
export type ClaimDecision = z.infer<typeof ClaimDecision>;

export function claimTitle(d: Pick<ClaimDecision, "child" | "to">): string {
  if (d.to === "accepted") return `Accept a claim on ${d.child}'s application`;
  if (d.to === "refused") return `Refuse a claim on ${d.child}'s application`;
  return `Put a claim on ${d.child}'s application back to unchecked`;
}

export const decideClaimChange: ChangeSpec<ClaimDecision> = {
  tool: DECIDE_CLAIM_TOOL,
  title: "Decide a claim",
  schema: ClaimDecision,
  lines: (d) => {
    const band = d.bands.find((b) => b.id === d.bandId);
    return [
      `${d.child}, ${d.className} (${d.reference}): ${d.criterion}`,
      ...(d.claimed ? [`Claimed: ${d.claimed}`] : []),
      ...(d.typed ? [`${d.typed}, typed by the family: not in the school's list of localities`] : []),
      d.to === "accepted"
        ? `Accept it${band ? `, in the band ${band.label} (${band.points} points)` : ""}`
        : d.to === "refused"
          ? `Refuse it: ${REASON_WORDS[d.reason ?? "other"]}`
          : "Put it back to unchecked",
      ...(d.note ? [`Note: ${d.note}`] : []),
    ];
  },
  fields: (d) => [
    ...(d.to === "refused" ? [{ key: "reason", label: "Why", kind: "choice" as const, options: REASONS.map((r) => ({ value: r, label: REASON_WORDS[r] })) }] : []),
    ...(d.to === "accepted" && d.typed !== null ? [{ key: "bandId", label: "Band", kind: "choice" as const, options: d.bands.map((b) => ({ value: b.id, label: `${b.label} · ${b.points} points` })) }] : []),
    ...(d.to !== "unchecked" ? [{ key: "note", label: "A note", kind: "text" as const, optional: true, hint: "Kept with the claim, for a parent's question later. Leave it empty for none." }] : []),
  ],
};

export function claimSummary(d: Pick<ClaimDecision, "child" | "criterion" | "to" | "reason">): string {
  const did = d.to === "accepted" ? "Accepted" : d.to === "refused" ? "Refused" : "Put back to unchecked";
  return cap(`${did} ${d.child}'s claim "${d.criterion}"${d.to === "refused" ? `: ${REASON_WORDS[d.reason ?? "other"]}` : ""}`);
}

// ── Building a list ────────────────────────────────────────────────────────

export const ListBuild = z.object({
  schemeId: Id,
  classLevelId: Id,
  className: Words(40),
  session: Words(40),
  round: z.enum(ROUNDS),
  /** The list's day in the scheme's schedule. */
  on: z.iso.date(),
  /** A draft of this list was built before, which building again replaces. */
  replacesDraft: z.boolean(),
});
export type ListBuild = z.infer<typeof ListBuild>;

export const buildListChange: ChangeSpec<ListBuild> = {
  tool: BUILD_LIST_TOOL,
  title: "Build a list",
  schema: ListBuild,
  lines: (l) => [
    `${l.className}'s ${ROUND_WORDS[l.round]} for ${l.session}, from the checked points and groups`,
    ...(l.replacesDraft ? ["It replaces the draft built before."] : []),
    "It stays a draft that only the office sees until you publish it on the Lists page.",
  ],
  fields: [],
};

export const buildListTitle = (l: Pick<ListBuild, "className" | "round">) => `Build ${l.className}'s ${ROUND_WORDS[l.round]}`;

export const buildListSummary = (l: Pick<ListBuild, "className" | "round" | "session">) => cap(`Built ${l.className}'s ${ROUND_WORDS[l.round]} for ${l.session}, as a draft`);

// ── Ending an offer ────────────────────────────────────────────────────────

export const OFFER_ENDS = ["turned_down", "lapsed", "original_mismatch"] as const;

/** As the Lists page words them (app/[school]/admissions/entry-level/lists/copy.ts). */
export const OFFER_END_WORDS: Record<(typeof OFFER_ENDS)[number], string> = {
  turned_down: "the family turned the seat down",
  lapsed: "the family didn't complete the admission in time, so the seat passes down",
  original_mismatch: "an original didn't match its upload, so the offer is withdrawn",
};

export const OfferEnding = z
  .object({
    applicationId: Id,
    reference: Words(20),
    child: Words(170),
    className: Words(40),
    round: z.enum(ROUNDS),
    reason: z.enum(OFFER_ENDS),
    /** For an original that didn't match: the claim, by its kind and label. */
    claimKind: z.string().trim().min(1).max(40).nullable(),
    claimLabel: z.string().trim().min(1).max(120).nullable(),
    /** The family's last day to complete the admission. */
    deadline: z.iso.date().nullable(),
    /** Twins go through the lists together, so their offers end together (end_entry_offer). */
    alsoEnds: z.array(Words(170)).max(3),
    note: z.string().trim().max(300).nullable(),
  })
  .refine((o) => (o.reason === "original_mismatch") === (o.claimKind !== null), { message: "the claim, and only for an original that didn't match" });
export type OfferEnding = z.infer<typeof OfferEnding>;

export const endOfferChange: ChangeSpec<OfferEnding> = {
  tool: END_OFFER_TOOL,
  title: "End an offered seat",
  schema: OfferEnding,
  lines: (o) => [
    `${o.child}, ${o.className} (${o.reference}): the seat offered on the ${ROUND_WORDS[o.round]}${o.deadline ? ` (the family's last day: ${dayInWords(o.deadline)})` : ""}`,
    `Ends it: ${OFFER_END_WORDS[o.reason]}${o.claimLabel ? ` (${o.claimLabel})` : ""}`,
    ...(o.alsoEnds.length > 0 ? [`Twins go through the lists together, so this ends ${o.alsoEnds.join(" and ")}'s offer too.`] : []),
    o.reason === "original_mismatch"
      ? "That claim counts no points, and the child stays on the waiting list for the next list."
      : "The application is withdrawn and the seat passes down the waiting list.",
    ...(o.note ? [`Note: ${o.note}`] : []),
    o.reason === "turned_down" ? "No email goes: the family told the school." : "Rahat emails the family at once.",
  ],
  fields: [{ key: "note", label: "Note", kind: "text", optional: true, hint: "Kept with the offer. Leave it empty for none." }],
};

export const endOfferTitle = (child: string) => `End the seat offered to ${child}`;

export function endOfferSummary(o: Pick<OfferEnding, "child" | "reason">, told: { emailedTo: string | null; emailFailed: boolean }): string {
  const mail = o.reason === "turned_down" ? "" : told.emailedTo ? `, and emailed ${told.emailedTo}` : ", but the email couldn't be sent: tell the family yourself";
  return cap(`Ended the seat offered to ${o.child}: ${OFFER_END_WORDS[o.reason]}${mail}`);
}

// ── Answering a family's question ──────────────────────────────────────────

export const QuestionAnswer = z.object({
  questionId: Id,
  reference: Words(20),
  child: Words(170),
  question: Words(2000),
  answer: Words(2000),
});
export type QuestionAnswer = z.infer<typeof QuestionAnswer>;

export const answerChange: ChangeSpec<QuestionAnswer> = {
  tool: ANSWER_TOOL,
  title: "Answer a family's question",
  schema: QuestionAnswer,
  lines: (q) => [`${q.child}'s family (${q.reference}) asked: ${q.question}`, `Your answer: ${q.answer}`, "It shows on the family's page and is emailed to them at once. A question is answered once."],
  fields: [{ key: "answer", label: "Your answer", kind: "long" }],
};

export const answerTitle = (child: string) => `Answer ${child}'s family`;

export const answerSummary = (q: Pick<QuestionAnswer, "child">, emailed: boolean) =>
  cap(`Answered ${q.child}'s family's question${emailed ? ", and emailed it" : ", but the email couldn't be sent: the answer is on their page"}`);
