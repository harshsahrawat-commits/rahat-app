"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { ADMIN_COPY } from "./copy";

/**
 * The set-up area's menu. On a wide screen it is a column beside the side
 * menu that stays in view, the page's own list of areas as on GitHub's
 * settings pages (the owner, 26 October 2026), the current page raised on a
 * deeper wine tint (no coloured bar: the owner, 7 October 2026); on a phone it
 * becomes one row that scrolls sideways, like the class tabs, so the page
 * below keeps the full width. On a wide screen the areas sit under the five
 * group headings of the Overview (copy.ts, setUpGroups; audit F-254); the
 * sideways row on a phone leaves the headings out, so it stays one line.
 */
export default function AdminRail({
  school,
  groups,
}: {
  school: string;
  /** The set-up groups in order, each with its areas, titled in the school's own words. */
  groups: readonly { title: string; areas: readonly { slug: string; title: string }[] }[];
}) {
  const pathname = usePathname();
  const listRef = useRef<HTMLUListElement>(null);
  const base = `/${school}/admin`;

  // On a phone the menu is one sideways row; on a laptop window the column
  // with its group headings is held 10rem short of the window (the Rahat bar
  // and the page's top margin sit above it as the page opens), so on a
  // 1440 x 900 window it scrolls by itself. Either way, bring the current
  // page's item into view after each move, without scrolling the page itself.
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !current) return;
    if (list.scrollWidth > list.clientWidth) {
      list.scrollTo({ left: current.offsetLeft - (list.clientWidth - current.clientWidth) / 2 });
    } else if (list.scrollHeight > list.clientHeight) {
      list.scrollTo({ top: current.offsetTop - (list.clientHeight - current.clientHeight) / 2 });
    }
  }, [pathname]);
  const items: ({ heading: string } | { href: string; label: string })[] = [
    { href: base, label: ADMIN_COPY.overviewLink },
    ...groups.flatMap((g) => [
      { heading: g.title },
      ...g.areas.map((a) => ({ href: `${base}/${a.slug}`, label: a.title })),
    ]),
  ];

  return (
    <nav
      aria-label={ADMIN_COPY.railLabel}
      // A page that needs the whole screen sets School set-up's list aside (components/app/wide-page.ts).
      className="lg:sticky lg:top-12 lg:self-start -mx-1 lg:mx-0 [html[data-wide-page]_&]:hidden"
    >
      <ul
        ref={listRef}
        className="relative flex gap-1 overflow-x-auto border-b border-border lg:flex-col lg:gap-0.5 lg:overflow-x-hidden lg:overflow-y-auto lg:max-h-[calc(100vh-10rem)] lg:-mx-1 lg:px-1 lg:py-1 lg:border-b-0"
      >
        {items.map((item) => {
          if ("heading" in item) {
            return (
              <li
                key={`heading:${item.heading}`}
                className="hidden lg:block px-3 pt-4 pb-1 text-[13px] leading-[1.2] font-semibold uppercase tracking-[0.08em] text-muted"
              >
                {item.heading}
              </li>
            );
          }
          const active =
            item.href === base
              ? pathname === base || pathname === `${base}/`
              : pathname === item.href || pathname?.startsWith(`${item.href}/`);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`block whitespace-nowrap px-3 py-3 font-medium text-[18px] leading-[1.2] transition-colors border-b-2 -mb-px lg:mb-0 lg:border-b-0 lg:rounded-lg lg:py-2.5 ${
                  active
                    ? "text-text border-primary lg:bg-current-page lg:shadow-current-page lg:font-semibold"
                    : "text-muted border-transparent hover:text-text lg:hover:bg-text/[0.06]"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
