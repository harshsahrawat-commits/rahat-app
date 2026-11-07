import type { Metadata } from "next";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { CALENDAR_WORDS } from "@/lib/my-calendar/words";
import FamilyCalendar from "../../FamilyCalendar";
import FamilyMyCalendar from "../../FamilyMyCalendar";
import { PARENT_COPY } from "../../copy";

/**
 * The parent's Calendar (the My calendar plan, pull request 4; question 3,
 * answer (a), 7 November 2026): one row in the side menu, "Calendar", with
 * two tabs, as on the staff side. My calendar, which opens first, is the
 * family's own week or month (../../FamilyMyCalendar.tsx); School calendar
 * is their children's Classes' year, as before (../../FamilyCalendar.tsx).
 * The address carries the tab (?tab=school), the view (?view=month) and the
 * day (?on=2026-11-12). A thin server shell, for the reason
 * app/parent/page.tsx gives: every fact about the family arrives in the
 * browser, through GET /api/parent/my-calendar and GET /api/parent/calendar.
 * Behind the family gate, so a parent who hasn't said yes yet is sent to the
 * question first.
 */

type Search = { tab?: string | string[]; view?: string | string[]; on?: string | string[] };
type Tab = "mine" | "school";

const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

const tabOf = (s: Search): Tab => (s.tab === "school" ? "school" : "mine");
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  return { title: CALENDAR_WORDS.tabTitle[tabOf(await searchParams)] };
}

function Tabs({ tab }: { tab: Tab }) {
  const words = PARENT_COPY.calendar.tabs;
  const tabs = [
    { id: "mine", href: "/parent/calendar", words: words.mine },
    { id: "school", href: "/parent/calendar?tab=school", words: words.school },
  ] as const;
  return (
    <nav aria-label={words.label} className="mt-6 border-b border-border">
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

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Search> }) {
  const asked = await searchParams;
  const tab = tabOf(asked);
  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{PARENT_COPY.calendar.heading}</h1>
      <Tabs tab={tab} />
      {tab === "school" ? <FamilyCalendar /> : <FamilyMyCalendar view={one(asked.view)} on={one(asked.on)} />}
    </section>
  );
}
