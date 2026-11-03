/**
 * The pieces the "How a Section is doing" pages share (Harsh, 3 November
 * 2026; the approved mock-up): a wine bar for an average, and the opening
 * lines of a page. The term chips (TermChips.tsx) and the list of children
 * below the pass mark (ChildList.tsx) hold links, so each lives in its own
 * file and the product map finds them only on the pages that show them. The
 * bars are drawn for the eye and hidden from screen readers, since the
 * number beside each says the same.
 */

/** A bar for a percentage, wine on a light track (the design system's progress bar). */
export function Bar({ percent }: { percent: number }) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-border">
      <span className="block h-full rounded-full bg-primary" style={{ width: `${width}%` }} />
    </span>
  );
}

/** A page's opening: the big average, the stretch it covers, and how many are below the pass mark. */
export function Glance({ label, lead, scope, below }: { label: string; lead: string; scope: string; below: string | null }) {
  return (
    <section aria-label={label} className="mt-8 flex flex-col gap-1.5">
      <p className="text-[26px] leading-[1.2] font-semibold text-text tabular-nums">{lead}</p>
      <p className="text-[18px] leading-[1.55] text-muted tabular-nums">{scope}</p>
      {below ? <p className="text-[18px] leading-[1.55] text-text tabular-nums">{below}</p> : null}
    </section>
  );
}
