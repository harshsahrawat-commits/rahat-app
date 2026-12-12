/**
 * Who a line of a school's rulebook can be for (audit F-045): the school's
 * kinds of staff account in use and the responsibilities, by name, as
 * school_who_for() and case_who_for() answer them (migration
 * 20261209180000). Kept apart from the plan so the case's database helpers
 * can read it without loading the plan.
 *
 * Pure: no Supabase, no React.
 */

/** The school's kinds of staff account in use and the responsibilities, by name, that a rulebook line can be for. */
export type WhoFor = { kinds: readonly { id: string; name: string }[]; responsibilities: readonly { code: string; name: string }[] };

/**
 * The list as school_who_for() and case_who_for() answer it, read safely:
 * anything that is not a kind with an id and a name, or a responsibility
 * with a code and a name, is left out; a value that is not the list is an
 * empty one.
 */
export function whoForOf(value: unknown): WhoFor {
  const v = value as { kinds?: unknown; responsibilities?: unknown } | null;
  const list = (x: unknown) => (Array.isArray(x) ? (x as Record<string, unknown>[]) : []);
  const text = (x: unknown) => typeof x === "string" && x.trim() !== "";
  return {
    kinds: list(v?.kinds).filter((k) => text(k?.id) && text(k?.name)).map((k) => ({ id: k.id as string, name: k.name as string })),
    responsibilities: list(v?.responsibilities)
      .filter((r) => text(r?.code) && text(r?.name))
      .map((r) => ({ code: r.code as string, name: r.name as string })),
  };
}
