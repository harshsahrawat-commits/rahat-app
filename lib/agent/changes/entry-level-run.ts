/**
 * The server's half of the office's entry-level cards (./entry-level.ts holds
 * the pure half): each carried out by the Claims, Lists or Questions page's
 * own action, or the application page's, under the person's own sign-in in
 * the school of the address, so the database decides exactly as for the page
 * (only whoever holds "admit children" decides, the admin among them since
 * #1025).
 *
 * - Rahat's checks go through checkClaims(), which settles every unchecked
 *   claim its records answer and never changes a decision already made. Many
 *   claims at once, so Undo says each can be put back on the Claims page.
 * - One claim goes through decideClaim(), from the status the card was
 *   proposed at, so a claim someone decided since is refused, not decided
 *   twice. Undo decides it back to how it stood, once the claim still holds
 *   what Rahat left (its status, reason, band and note); a claim changed
 *   since in any of them is left as it is.
 * - A list is built through buildList(), which replaces the draft before it:
 *   that draft cannot come back, so Undo says so. The database builds the
 *   next list of the Class, so a card whose list was published since is
 *   refused rather than building the one after it.
 * - An offer is ended through endOffer(), which emails the family unless they
 *   turned the seat down; an ended offer has no way back, and Undo says so.
 *   The database ends the child's latest open offer, so a card whose offer
 *   ended since, or whose child is on a later list since, is refused.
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
import type { Round } from "@/lib/admissions/entry-lists";
import { readOffer } from "@/lib/admissions/entry-offers";
import { todayInIndia } from "@/lib/attendance/register";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { ServerSupabase } from "../tools/context";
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
  ROUND_WORDS,
} from "./entry-level";

export type EntryActions = {
  checkClaims: typeof checkClaims;
  decideClaim: typeof decideClaim;
  buildList: typeof buildList;
  endOffer: typeof endOffer;
  answerQuestion: typeof answerQuestion;
  /** A claim's decision as it is now; null when the claim is gone. */
  claimNow(db: ServerSupabase, claimId: string): Promise<{ status: string; reason: string | null; note: string | null; bandId: string | null } | null>;
  /** Whether the Class's list of this round is published already. */
  listPublished(db: ServerSupabase, schemeId: string, classLevelId: string, round: Round): Promise<boolean>;
  /** The application's offer as its page shows it now; null when it has none. */
  offerNow(db: ServerSupabase, applicationId: string): Promise<{ round: Round; open: boolean } | null>;
};

// Loaded when a card is carried out, as the office's other actions are.
const REAL: EntryActions = {
  checkClaims: async (...args) => (await import("@/app/actions/entry-claims")).checkClaims(...args),
  decideClaim: async (...args) => (await import("@/app/actions/entry-claims")).decideClaim(...args),
  buildList: async (...args) => (await import("@/app/actions/entry-lists")).buildList(...args),
  endOffer: async (...args) => (await import("@/app/actions/entry-offers")).endOffer(...args),
  answerQuestion: async (...args) => (await import("@/app/actions/admission-questions")).answerQuestion(...args),
  async claimNow(db, claimId) {
    const row = readData(await db.from("admission_application_claims").select("status, reason, note, placed_option_id").eq("id", claimId).maybeSingle());
    return row ? { status: row.status, reason: row.reason, note: row.note, bandId: row.placed_option_id } : null;
  },
  async listPublished(db, schemeId, classLevelId, round) {
    const rows = readData(
      await db.from("entry_lists").select("id").eq("scheme_id", schemeId).eq("class_level_id", classLevelId).eq("round", round).eq("status", "published").limit(1),
    );
    return (rows ?? []).length > 0;
  },
  async offerNow(db, applicationId) {
    const app = readData(await db.from("admission_applications").select("id, status, entry_scheme_id, class_level_id").eq("id", applicationId).maybeSingle());
    if (!app) return null;
    const view = await readOffer(db, app, todayInIndia());
    return view ? { round: view.round, open: view.open } : null;
  },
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
  listMovedOn: (className: string, round: Round) =>
    `${className}'s ${ROUND_WORDS[round]} was published since this card was made, so Rahat hasn't built anything. Ask Rahat again for the list to build next.`,
  offerMovedOn: (child: string) =>
    `The seat this card was about is no longer open: it ended, or ${child} is on a later list since. Rahat hasn't changed anything. Open the application to see where ${child} stands.`,
} as const;

const str = (v: unknown) => (typeof v === "string" ? v : null);
/** A note as the claim keeps it: trimmed, spaces folded, none when empty (decideClaim and decide_entry_claim). */
const tidy = (note: string | null) => (note ?? "").trim().replace(/\s+/g, " ") || null;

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
      // The database refuses only a changed status; a reason, band or note changed since also means it is no longer what Rahat left.
      const left = change.after;
      const now = await actions.claimNow(ctx.db, claimId);
      if (!now) return { ok: false, words: ENTRY_WORDS.lost };
      if (now.status !== from || now.reason !== str(left?.reason) || now.bandId !== str(left?.bandId) || tidy(now.note) !== tidy(str(left?.note))) {
        return { ok: true, outcome: "changed_since" };
      }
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
      if (await actions.listPublished(ctx.db, l.schemeId, l.classLevelId, l.round)) {
        return { ok: false, reason: "changed_since", words: ENTRY_WORDS.listMovedOn(l.className, l.round) };
      }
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
      const now = await actions.offerNow(ctx.db, o.applicationId);
      if (!now || !now.open || now.round !== o.round) return { ok: false, reason: "changed_since", words: ENTRY_WORDS.offerMovedOn(o.child) };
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
