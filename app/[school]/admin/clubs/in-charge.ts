/**
 * Who the "Add in-charge" form of a house, club or team offers, and whom it
 * holds: the person picked while still offered, else the first one offered.
 * The card's rows change beside the open form, and a box shows its first name
 * when the one it held is gone, so Save must send that same person.
 */
export function whoCanLead<S extends { id: string }>(
  staff: readonly S[],
  inCharge: readonly { staffId: string; to: string | null }[],
  picked: string | null,
): { offered: S[]; staffId: string } {
  // Whoever is in charge with no last day has nothing to be given again.
  const offered = staff.filter((s) => !inCharge.some((p) => p.staffId === s.id && p.to === null));
  const staffId = picked !== null && offered.some((s) => s.id === picked) ? picked : (offered[0]?.id ?? "");
  return { offered, staffId };
}
