/**
 * The two kinds of account whose sign-in opens only their own bus: Driver and
 * Marshal (Harsh, 22 December 2026; docs/transport.md, "Driver and Marshal").
 *
 * In the database both keep no_sign_in, because nothing of the school's own
 * pages is theirs, and their account is held in staff.bus_user_id, never in
 * user_id (migration 20261223130000). So a screen that asks "does this kind
 * sign in" asks this as well, or it would say a driver never signs in.
 */
export const BUS_KINDS = ["driver", "marshal"] as const;

export type BusKind = (typeof BUS_KINDS)[number];

/** Whether a kind, by Rahat's key for it (staff_kinds.built_in_key), signs in to its own bus. */
export function isBusKind(key: string | null | undefined): key is BusKind {
  return (BUS_KINDS as readonly string[]).includes(key ?? "");
}
