/**
 * The trail at the top of a page in Classes (Harsh, 3 November 2026):
 * "Classes › Class 4 › 4-A › Children", each step but the last a plain link
 * back (#252), so the principal always sees where the page sits and returns
 * one level in one click.
 */

export type Crumb = { label: string; href?: string };

export default function Crumbs({ trail }: { trail: readonly Crumb[] }) {
  return (
    <nav aria-label="You are here" className="text-[15px] text-muted">
      <ol className="flex flex-wrap items-center gap-2">
        {trail.map((c, i) => (
          <li key={`${i}:${c.label}`} className="flex items-center gap-2">
            {i > 0 ? <span aria-hidden="true">›</span> : null}
            {c.href ? (
              <a href={c.href} className="text-primary underline-offset-4 hover:underline">
                {c.label}
              </a>
            ) : (
              <span aria-current="page">{c.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
