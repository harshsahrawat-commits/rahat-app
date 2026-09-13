/**
 * The show-with-mark chip (parent program decision 1 / ADR 0012 invariant 7a):
 * a value nobody has verified yet is SHOWN, never hidden — with this quiet
 * mark beside it. Deliberately calm: muted on surface, not the primary color
 * (which doubles as the error color in this product) — unverified is the
 * normal state of a fresh record, not an alarm. The mark clears as
 * confirmations arrive (a person's explicit act; Phase 2 adds parents).
 */
export default function UnconfirmedChip() {
  return (
    <span className="inline-block shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] leading-none text-muted whitespace-nowrap">
      unconfirmed
    </span>
  );
}
