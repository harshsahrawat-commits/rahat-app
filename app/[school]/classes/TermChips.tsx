/**
 * The terms of a session to choose from, and the whole session, as chips, on
 * a Section's "How it is doing" page in Classes (Harsh, 3 November 2026; the
 * approved mock-up), and the days remarks were shared on its Remarks page.
 * The one shown is filled with ink and is not a link; the others are plain
 * links (#252) with the design system's chip edge.
 */

export default function TermChips({ label, items }: { label: string; items: { key: string; text: string; href: string; current: boolean }[] }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {items.map((i) => (
        <li key={i.key}>
          {i.current ? (
            <span
              aria-current="page"
              className="inline-flex min-h-11 items-center rounded-[6px] border border-text bg-text px-4 text-[15px] font-medium text-bg"
            >
              {i.text}
            </span>
          ) : (
            <a
              href={i.href}
              className="inline-flex min-h-11 items-center rounded-[6px] border border-edge bg-bg px-4 text-[15px] font-medium text-text transition-colors duration-150 hover:border-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              {i.text}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
