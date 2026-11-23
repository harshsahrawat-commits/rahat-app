/**
 * Why a page is not for the person looking at it, in plain words (#228; the
 * owner, 3 October 2026): when the page exists but isn't theirs, Rahat says
 * who it is for and who they are signed in as, with a button to their own
 * home, instead of pretending the page doesn't exist. Only an address that
 * names nothing still says "This page doesn't exist." (NotFoundView).
 *
 * Pure: the guards decide the reason; this turns it into the two sentences
 * RefusalView shows. The product map's screenshot tool recognises a refusal
 * by these sentences (scripts/product-map/capture.mjs, outcomeOf), so a change
 * here changes what it looks for in the same pull request.
 */

/** Who is signed in, as a refusal names them. */
export type SignedInAs =
  /** A member of staff somewhere: their name and their kind of account here or at their school. */
  | { as: "staff"; name: string; kind: string | null }
  | { as: "parent" }
  | { as: "unknown" };

export type RefusalReason =
  /** A school's page, opened by someone who is not on its staff. */
  | { why: "staff_only" }
  /** A school's page, opened by staff of another school. */
  | { why: "other_school" }
  /** School set-up, opened by staff who are not the school's admin. */
  | { why: "admin_only" }
  /**
   * A Section's attendance register, opened by staff who do not take that
   * Section's attendance: by default everyone but teachers; since #64 an
   * ability can give a register to anyone, or take one away.
   */
  | { why: "register_takers_only" }
  /**
   * Admitting a child (docs/admissions.md), opened by staff who do not hold
   * "admit children" (pupils.admit): by default everyone but the office.
   */
  | { why: "admitters_only" }
  /**
   * Admissions settings (docs/admissions.md, step 2), opened by staff who are
   * neither the school's admin nor hold "admit children".
   */
  | { why: "admissions_only" }
  /**
   * Notices (docs/build-plan.md, decision 6), opened by staff who may write a
   * notice to no one: no "Send notices to parents" and no staff they lead.
   */
  | { why: "notice_senders_only" }
  /**
   * The letter to a child's family about an attendance rule
   * (docs/attendance-rules.md), opened by staff who are not the child's
   * Class teacher, the principal or the admin.
   */
  | { why: "warning_writers_only" }
  /** A member of staff whose last day has passed. */
  | { why: "left_school"; school: string; lastDay: string };

export type RefusalWords = { title: string; body: string };

function who(signedIn: SignedInAs): string {
  switch (signedIn.as) {
    case "parent":
      return "You're signed in as a parent.";
    case "staff":
      return signedIn.kind ? `You're signed in as ${signedIn.name} (${signedIn.kind}).` : `You're signed in as ${signedIn.name}.`;
    default:
      return "";
  }
}

export function refusalWords(reason: RefusalReason, signedIn: SignedInAs): RefusalWords {
  switch (reason.why) {
    case "staff_only":
      return { title: "This page is for the school's staff.", body: who(signedIn) };
    case "other_school":
      return { title: "This page belongs to a school you don't work at.", body: who(signedIn) };
    case "admin_only":
      return { title: "This page is for the school's admin.", body: who(signedIn) };
    case "register_takers_only":
      return { title: "This page is for the staff who take this class's attendance.", body: who(signedIn) };
    case "admitters_only":
      return { title: "This page is for the staff who admit children.", body: who(signedIn) };
    case "admissions_only":
      return { title: "This page is for the staff who run admissions.", body: who(signedIn) };
    case "notice_senders_only":
      return { title: "This page is for the staff who send notices.", body: who(signedIn) };
    case "warning_writers_only":
      return { title: "This page is for the child's Class teacher, the principal and the admin.", body: who(signedIn) };
    case "left_school":
      return {
        title: `Your time at ${reason.school} ended on ${reason.lastDay}.`,
        body: "Rahat no longer shows you this school's pages. If this is a mistake, ask the school's admin.",
      };
  }
}

/** The patterns the screenshot tool reads a refusal by: one per title above. */
export const REFUSAL_PATTERN =
  /this page is for (the school['’]s staff|the school['’]s admin|the staff who take this class['’]s attendance|the staff who admit children|the staff who run admissions|the staff who send notices|the child['’]s Class teacher, the principal and the admin)\.|this page belongs to a school you don['’]t work at\.|your time at .+ ended on /i;
