"use client";

/**
 * The current session's Sections, one under another, each opening the page on
 * its children: Give houses (../admin/clubs/houses/) and Choose children
 * ([studentGroupId]/children/). Side by side while the page is narrow.
 *
 * Plain links: Next.js 15.5 stalls its Link on long pages (#252).
 */

export type SectionLine = {
  id: string;
  label: string;
  /** What is said beside it, such as "7 with no house". */
  state: string;
  /** Said in the full text colour, for a Section with something to see to. */
  marked: boolean;
};

export default function SectionLinks({
  label,
  sections,
  shown,
  href,
  onPress,
}: {
  /** Read aloud for the whole list. */
  label: string;
  sections: readonly SectionLine[];
  /** The id of the one on screen. */
  shown: string;
  href: (id: string) => string;
  /** May keep the page where it is, while something on it is not saved. */
  onPress: (event: React.MouseEvent) => void;
}) {
  return (
    <nav aria-label={label}>
      <ul className="grid max-h-[14rem] gap-1.5 overflow-y-auto @min-[36rem]:grid-cols-3 @min-[56rem]:max-h-none @min-[56rem]:grid-cols-1">
        {sections.map((s) => (
          <li key={s.id}>
            <a
              href={href(s.id)}
              onClick={onPress}
              aria-current={s.id === shown ? "true" : undefined}
              className={`flex min-h-[44px] items-center justify-between gap-3 rounded-md border px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 ${
                s.id === shown ? "border-text bg-text text-bg" : "border-border text-text hover:bg-surface"
              }`}
            >
              <span className="font-medium">{s.label}</span>
              <span className={`text-right ${s.id === shown ? "text-bg/85" : s.marked ? "text-text" : "text-muted"}`}>{s.state}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
