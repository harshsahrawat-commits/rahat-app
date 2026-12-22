/**
 * The files of a piece of homework, to open: the teacher's worksheets, and the
 * photos and PDFs a family handed in. `at` gives the address a file opens at,
 * which differs between staff and a family. Each opens in a tab of its own, so
 * the page stays where it was. A file of its own because the teacher's page
 * for one piece draws these without the list.
 */

/** A link inside a list of homework, as tall as a finger needs. */
export const HOMEWORK_LINK =
  "inline-flex min-h-[44px] items-center rounded text-[15px] underline decoration-1 underline-offset-4 hover:decoration-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/** Files to open, side by side, each in a tab of its own; nothing for none. */
export function HomeworkFileLinks({ label, files, at }: { label: string; files: readonly { id: string; name: string }[]; at: (fileId: string) => string }) {
  if (files.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-5">
      {files.map((f) => (
        <li key={f.id} className="min-w-0">
          <a href={at(f.id)} target="_blank" rel="noreferrer" className={`${HOMEWORK_LINK} max-w-full [overflow-wrap:anywhere] text-text decoration-muted/60`}>
            {f.name}
          </a>
        </li>
      ))}
    </ul>
  );
}
