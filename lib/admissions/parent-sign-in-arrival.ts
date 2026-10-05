/**
 * How accepting tells the application's page what happened to the parent's
 * sign-in (docs/admissions.md, step 9): one word in the address (?signIn=),
 * so the page can say it after the move, such as "the welcome email couldn't
 * be sent", which nothing stored can tell it. Pure, for the form and the page.
 */

export type Arrival = "created" | "existing" | "not-emailed" | "failed";

type Outcome = { ok: true; kind: "created" | "existing"; emailed: boolean } | { ok: false };

export function signInArrival(outcome: Outcome): Arrival {
  if (!outcome.ok) return "failed";
  if (!outcome.emailed) return "not-emailed";
  return outcome.kind;
}

/** The word read back from the address, or null for anything that isn't one. */
export function arrivalFrom(value: string | string[] | undefined): Arrival | null {
  return value === "created" || value === "existing" || value === "not-emailed" || value === "failed" ? value : null;
}
