/**
 * Checking entry-level claims, the pure part (docs/admissions.md, step 15):
 * what a claim's decision can be, the reasons for refusing one, which reasons
 * fit which claim, and the points that count once claims are checked. The
 * claims page and the application's page use these; the database
 * (check_entry_claims and decide_entry_claim, migration 20261006240000) holds
 * the same rules and has the last word.
 *
 * The owner decided (6 October 2026): no AI in this step; Rahat settles what
 * its own records can (girl child, a brother or sister at the school, a parent
 * on its staff, a missing proof) and the office reads the uploaded proofs and
 * places a typed locality in a band. Originals are seen only at admission.
 */

import { PROOF } from "./entry-claims";

export const CLAIM_STATUSES = ["unchecked", "accepted", "refused"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const REASONS = [
  "no_proof",
  "unreadable",
  "name_mismatch",
  "address_mismatch",
  "not_accepted_document",
  "not_found",
  "outside_bands",
  "other",
  // At admission: the original paper didn't match its upload (step 21a). Never offered when checking claims.
  "original_mismatch",
] as const;
export type Reason = (typeof REASONS)[number];

/** What Rahat's records showed when it last checked a claim. */
export type Finding = "girl" | "sibling_found" | "sibling_other_family" | "sibling_not_found" | "staff_found" | "staff_not_found" | "no_proof";

/** A claim as the pages read it. */
export type CheckedClaim = {
  id: string;
  kind: string;
  status: ClaimStatus;
  reason: Reason | null;
  /** The points of the option claimed; null for a group-only claim or a typed locality. */
  points: number | null;
  /** A typed locality's band once the office placed it, and its points. */
  placedPoints: number | null;
  typedLocality: string | null;
};

/** The points a claim adds: its option's, or its placed band's, once accepted. */
export function claimPoints(c: Pick<CheckedClaim, "status" | "points" | "placedPoints">): number {
  if (c.status !== "accepted") return 0;
  return c.points ?? c.placedPoints ?? 0;
}

/**
 * An application's points as checked so far: what its accepted claims add,
 * how many claims are still to be checked, and the most it could still reach
 * if every one of those were accepted (a typed locality counts nothing until
 * placed, so it adds nothing to that).
 */
export function checkedPoints(claims: readonly Pick<CheckedClaim, "status" | "points" | "placedPoints">[]): {
  points: number;
  toCheck: number;
  couldReach: number;
} {
  const points = claims.reduce((sum, c) => sum + claimPoints(c), 0);
  const open = claims.filter((c) => c.status === "unchecked");
  return { points, toCheck: open.length, couldReach: points + open.reduce((sum, c) => sum + (c.points ?? 0), 0) };
}

/** The reasons the office can give for refusing a claim, in the order the page offers them. */
export function reasonsFor(c: Pick<CheckedClaim, "kind" | "typedLocality">): Reason[] {
  if (c.kind === "distance" && c.typedLocality) {
    return ["outside_bands", "no_proof", "unreadable", "name_mismatch", "address_mismatch", "not_accepted_document", "other"];
  }
  const proof = PROOF[c.kind];
  if (proof === "school_records") return ["not_found", "other"];
  if (proof === "birth_certificate") return ["no_proof", "unreadable", "other"];
  if (c.kind === "distance") return ["no_proof", "unreadable", "name_mismatch", "address_mismatch", "not_accepted_document", "other"];
  return ["no_proof", "unreadable", "name_mismatch", "not_accepted_document", "other"];
}

export const isReason = (r: unknown): r is Reason => typeof r === "string" && (REASONS as readonly string[]).includes(r);
export const isClaimStatus = (s: unknown): s is ClaimStatus => typeof s === "string" && (CLAIM_STATUSES as readonly string[]).includes(s);

/** The longest note the office may write on a decision, the same as the database's. */
export const MAX_NOTE = 300;

/** The claims page's filters: what is left for the office, then what is decided. */
export const CLAIM_FILTERS = ["to_check", "refused", "accepted"] as const;
export type ClaimFilter = (typeof CLAIM_FILTERS)[number];
export const filterStatus: Record<ClaimFilter, ClaimStatus> = { to_check: "unchecked", refused: "refused", accepted: "accepted" };

/** Claims shown on one page of the claims page. */
export const PAGE_SIZE = 20;
