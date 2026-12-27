/**
 * The school years whose lists can be shown, as pills, when there are two:
 * next year, and the current one while a list of its own is still open or
 * was saved late. The one shown is plain text. Plain links (#252).
 */

export default function YearPills({ choices, shownId, href, label }: { choices: readonly { id: string; name: string }[]; shownId: string; href: string; label: string }) {
  if (choices.length < 2) return null;
  const pill = "inline-flex min-h-[44px] items-center rounded-full border px-4 text-[15px]";
  return (
    <nav aria-label={label} className="mt-5">
      <ul className="flex flex-wrap gap-2">
        {choices.map((y) => (
          <li key={y.id}>
            {y.id === shownId ? (
              <span aria-current="true" className={`${pill} border-text bg-text font-medium text-bg`}>
                {y.name}
              </span>
            ) : (
              <a href={`${href}?session=${y.id}`} className={`${pill} border-edge bg-bg text-text transition-colors hover:border-muted`}>
                {y.name}
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
