/**
 * The server's half of the office's entry-level cards (./entry-level.ts holds
 * the pure half): each carried out by the Claims, Lists or Questions page's
 * own action, or the application page's, under the person's own sign-in in
 * the school of the address, so the database decides exactly as for the page
 * (only whoever holds "admit children" decides; the admin only sees).
 *
 * - Rahat's checks go through checkClaims(), which settles every unchecked
 *   claim its records answer and never changes a decision already made. Many
 *   claims at once, so Undo says each can be put back on the Claims page.
 * - One claim goes through decideClaim(), from the status the card was
 *   proposed at, so a claim someone decided since is refused, not decided
 *   twice. Undo decides it back to how it stood, from the status Rahat left
 *   it at; a claim decided again since is left as it is.
 * - A list is built through buildList(), which replaces the draft before it:
 *   that draft cannot come back, so Undo says so.
 * - An offer is ended through endOffer(), which emails the family unless they
 *   turned the seat down; an ended offer has no way back, and Undo says so.
 * - An answer goes through answerQuestion(), which emails the family; a
 *   question is answered once, and Undo says so.
 *
 * The actions are handed in, so the tests run without a database.
 */

import type { answerQuestion } from "@/app/actions/admission-questions";
import type { checkClaims, decideClaim } from "@/app/actions/entry-claims";
import type { buildList } from "@/app/actions/entry-lists";
import type { endOffer } from "@/app/actions/entry-offers";
import { claimsCopy } from "@/app/[school]/admissions/entry-level/claims/copy";
import { isClaimStatus, isReason } from "@/lib/admissions/entry-claim-checks";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { ChangeRuntime } from "./carry-out";
import {
  answerSummary,
  buildListSummary,
  checkClaimsSummary,
  claimSummary,
  ClaimChecks,
  ClaimDecision,
  endOfferSummary,
  ListBuild,
  OfferEnding,
  QuestionAnswer,
} from "./entry-level";

export type EntryActions = {
  checkClaims: typeof checkClaims;
  decideClaim: typeof decideClaim;
  buildList: typeof buildList;
  endOffer: typeof endOffer;
  answerQuestion: typeof answerQuestion;
};

// Loaded when a card is carried out, as the office's other actions are.
const REAL: EntryActions = {
  checkClaims: async (...args) => (await import("@/app/actions/entry-claims")).checkClaims(...args),
  decideClaim: async (...args) => (await import("@/app/actions/entry-claims")).decideClaim(...args),
  buildList: async (...args) => (await import("@/app/actions/entry-lists")).buildList(...args),
  endOffer: async (...args) => (await import("@/app/actions/entry-offers")).endOffer(...args),
  answerQuestion: async (...args) => (await import("@/app/actions/admission-questions")).answerQuestion(...args),
};

/** The action's word for a claim someone decided since: the card's undo leaves it as it is. */
const MOVED = claimsCopy(DEFAULT_TERMS).errors.moved;

export const ENTRY_WORDS = {
  refused: (why: string) => `Rahat couldn't do it: ${why}`,
  lost: "Rahat can't find what it changed.",
  noChecksUndo: "Rahat's checks settled many claims at once, so they aren't undone from here. Put any one back to unchecked on the Claims page.",
  noListUndo: "A list built replaces the draft before it, which can't come back. Build it again on the Lists page once the claims are as they should be.",
  noOfferUndo: "An ended offer can't be taken back from here. Open the application to see where the child stands.",
  noAnswerUndo: "An answer can't be called back: it is on the family's page and was emailed to them. A question is answered once.",
} as const;

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function checkClaimsRuntime(actions: EntryActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ClaimChecks.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "That is not a scheme Rahat can check." };
      const c = parsed.data;
      const done = await actions.checkClaims(ctx.slug, c.schemeId);
      if (!done.ok) return { ok: false, reason: "refused", words: ENTRY_WORDS.refused(done.error) };
      const counts = { accepted: done.accepted, refused: done.refused, left: done.left };
      return { ok: true, summary: checkClaimsSummary(c, counts), before: { unchecked: c.unchecked }, after: { schemeId: c.schemeId, ...counts }, undoWith: { schemeId: c.schemeId } };
    },
    async undo() {
      return { ok: false, words: ENTRY_WORDS.noChecksUndo };
    },
  };
}

export function decideClaimRuntime(actions: EntryActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ClaimDecision.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "That decision doesn't fit this claim." };
      const d = parsed.data;
      const done = await actions.decideClaim(ctx.slug, d.claimId, d.from, d.to, d.reason, d.note ?? "", d.bandId);
      if (!done.ok) return { ok: false, reason: "refused", words: ENTRY_WORDS.refused(done.error) };
      return {
        ok: true,
        summary: claimSummary(d),
        before: { status: d.from, reason: d.fromReason, note: d.fromNote, bandId: d.fromBandId },
        after: { claimId: d.claimId, status: d.to, reason: d.reason, note: d.note, bandId: d.bandId },
        undoWith: { claimId: d.claimId, from: d.to, to: d.from, reason: d.fromReason, note: d.fromNote, bandId: d.fromBandId },
      };
    },

    async undo(change, ctx) {
      const u = change.undoWith;
      const claimId = str(u?.claimId);
      const from = str(u?.from);
      const to = str(u?.to);
      if (!claimId || !isClaimStatus(from) || !isClaimStatus(to)) return { ok: false, words: ENTRY_WORDS.lost };
      const reason = str(u?.reason);
      // Back to how it stood: a refusal with its reason, an acceptance with its band, a note only with a decision.
      const back = await actions.decideClaim(
        ctx.slug,
        claimId,
        from,
        to,
        to === "refused" && isReason(reason) ? reason : null,
        to === "unchecked" ? "" : (str(u?.note) ?? ""),
        to === "accepted" ? str(u?.bandId) : null,
      );
      if (back.ok) return { ok: true, outcome: "undone" };
      // Decided again since: left as it is.
      if (back.error === MOVED) return { ok: true, outcome: "changed_since" };
      return { ok: false, words: back.error };
    },
  };
}

export function buildListRuntime(actions: EntryActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ListBuild.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "That is not a list Rahat can build." };
      const l = parsed.data;
      const done = await actions.buildList(ctx.slug, l.schemeId, l.classLevelId);
      if (!done.ok) return { ok: false, reason: "refused", words: ENTRY_WORDS.refused(done.error) };
      return {
        ok: true,
        summary: buildListSummary(l),
        before: { draft: l.replacesDraft },
        after: { schemeId: l.schemeId, classLevelId: l.classLevelId, round: l.round },
        undoWith: { schemeId: l.schemeId, classLevelId: l.classLevelId },
      };
    },
    async undo() {
      return { ok: false, words: ENTRY_WORDS.noListUndo };
    },
  };
}

export function endOfferRuntime(actions: EntryActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = OfferEnding.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "That is not how an offer ends." };
      const o = parsed.data;
      const done = await actions.endOffer(ctx.slug, o.applicationId, o.reason, o.claimKind, o.note ?? "");
      if (!done.ok) return { ok: false, reason: "refused", words: ENTRY_WORDS.refused(done.error) };
      return {
        ok: true,
        summary: endOfferSummary(o, done),
        before: { offered: o.round },
        after: { applicationId: o.applicationId, ended: o.reason, claimKind: o.claimKind, emailedTo: done.emailedTo, emailFailed: done.emailFailed },
        undoWith: { applicationId: o.applicationId },
      };
    },
    async undo() {
      return { ok: false, words: ENTRY_WORDS.noOfferUndo };
    },
  };
}

export function answerRuntime(actions: EntryActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = QuestionAnswer.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "Keep the answer to 2,000 characters." };
      const q = parsed.data;
      const done = await actions.answerQuestion(ctx.slug, q.questionId, q.answer);
      if (!done.ok) return { ok: false, reason: "refused", words: ENTRY_WORDS.refused(done.error) };
      return {
        ok: true,
        summary: answerSummary(q, done.emailed),
        before: { answered: false },
        after: { questionId: q.questionId, emailed: done.emailed },
        undoWith: { questionId: q.questionId },
      };
    },
    async undo() {
      return { ok: false, words: ENTRY_WORDS.noAnswerUndo };
    },
  };
}
