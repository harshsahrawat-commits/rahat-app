/**
 * Who the "Add in-charge" form of a house, club or team offers, and whom it
 * shows: the person it showed last while still offered, first shown or picked
 * by the admin, else the first one offered. The card's rows change beside the
 * open form, and someone whose time ends there comes back into the list,
 * maybe first: that never changes the person shown, whom Save sends.
 */
export function whoCanLead<S extends { id: string }>(
  staff: readonly S[],
  inCharge: readonly { staffId: string; to: string | null }[],
  shown: string,
): { offered: S[]; staffId: string } {
  // Whoever is in charge with no last day has nothing to be given again.
  const offered = staff.filter((s) => !inCharge.some((p) => p.staffId === s.id && p.to === null));
  const staffId = offered.some((s) => s.id === shown) ? shown : (offered[0]?.id ?? "");
  return { offered, staffId };
}
