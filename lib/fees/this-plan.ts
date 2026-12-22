/**
 * A child's fee choices and concessions as one session's page shows them:
 * only those of that session's plan. The tables hold every session's rows
 * for the child (Kabir on last year's Band 2 too), and a row of another
 * plan has no name on this page, so showing it would list a nameless row
 * with a button (#1505's review).
 */

type HasChoices = { choices: { headId: string }[]; concessions: { concessionId: string }[] };
type PlanIds = { heads: { id: string }[]; concessions: { id: string }[] };

/** The child's rows of this plan only; none while the session has no plan. */
export function onlyThisPlan<T extends HasChoices>(child: T, plan: PlanIds | null): T {
  const heads = new Set((plan?.heads ?? []).map((h) => h.id));
  const concessions = new Set((plan?.concessions ?? []).map((c) => c.id));
  return {
    ...child,
    choices: child.choices.filter((c) => heads.has(c.headId)),
    concessions: child.concessions.filter((c) => concessions.has(c.concessionId)),
  };
}
