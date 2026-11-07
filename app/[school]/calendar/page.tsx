/**
 * The Calendar page on the staff side, one row in the side menu with two
 * tabs (the My calendar plan, question 3, built as answer (a)): My calendar,
 * the person's own week or month (./MyCalendar.tsx; the owner, 6 November
 * 2026), and the School calendar, the whole school's year
 * (./SchoolCalendar.tsx; the owner, 30 October 2026). My calendar opens
 * first; ?tab=school opens the other, and each tab keeps its own address
 * (?view= and ?on= for My calendar, ?session= for the School calendar). An
 * address with a session and no tab opens the School calendar: its session
 * pills, shared with School set-up, add only the session.
 *
 * Answer (b), a menu row of its own for My calendar, would move
 * ./MyCalendar.tsx to a page of its own and add its address to the menu's
 * places (habits_suggest_links(), lib/habits/quick-links.ts MENU_PLACES).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CALENDAR_WORDS as WORDS } from "@/lib/my-calendar/words";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import MyCalendar from "./MyCalendar";
import SchoolCalendar from "./SchoolCalendar";

type Search = { tab?: string | string[]; session?: string | string[]; view?: string | string[]; on?: string | string[] };
type Tab = "mine" | "school";

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/** The tab the address asks for: the School calendar when it says so, or names one of its sessions. */
function tabOf({ tab, session }: Pick<Search, "tab" | "session">): Tab {
  if (tab === "school") return "school";
  return tab === undefined && session !== undefined ? "school" : "mine";
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  return { title: WORDS.tabTitle[tabOf(await searchParams)] };
}

function Tabs({ school, tab }: { school: string; tab: Tab }) {
  const tabs = [
    { id: "mine", href: `/${school}/calendar`, words: WORDS.tabs.mine },
    { id: "school", href: `/${school}/calendar?tab=school`, words: WORDS.tabs.school },
  ] as const;
  return (
    <nav aria-label={WORDS.tabs.label} className="mt-6 border-b border-border">
      <ul className="flex gap-2">
        {tabs.map((t) => (
          <li key={t.id}>
            <a
              href={t.href}
              aria-current={t.id === tab ? "page" : undefined}
              className={`-mb-px inline-flex min-h-[44px] items-center border-b-2 px-3 text-[18px] ${
                t.id === tab ? "border-primary font-medium text-text" : "border-transparent text-muted hover:text-text"
              } ${FOCUS}`}
            >
              {t.words}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default async function CalendarPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<Search> }) {
  const { school } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const tab = tabOf(asked);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className={H1}>{WORDS.title}</h1>
      <Tabs school={school} tab={tab} />
      {tab === "school" ? (
        <SchoolCalendar school={school} actor={actor} asked={asked.session} />
      ) : (
        <MyCalendar school={school} actor={actor} view={asked.view} on={asked.on} />
      )}
    </section>
  );
}
