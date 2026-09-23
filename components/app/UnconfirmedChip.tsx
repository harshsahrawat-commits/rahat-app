/**
 * The show-with-mark chip (parent program decision 1 / ADR 0012 invariant 7a):
 * a value nobody has verified yet is SHOWN, never hidden — with this quiet
 * mark beside it. Deliberately calm: muted on surface, not the primary color
 * (which doubles as the error color in this product) — unverified is the
 * normal state of a fresh record, not an alarm. The mark clears as
 * confirmations arrive (a person's explicit act; Phase 2 adds parents).
 *
 * Used today beside single details that came from a form (the student page).
 * Beside a child's NAME it is hidden (issue #106): that tag reads
 * students.verified_at, which nothing sets yet, so it would sit on every child
 * for good. It returns there when a parent's confirmation sets it (#112).
 */
export default function UnconfirmedChip() {
  return (
    <span className="inline-block shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] leading-none text-muted whitespace-nowrap">
      unconfirmed
    </span>
  );
}
