import Link from "next/link";
import SignOutButton from "./SignOutButton";
import { PAGE_GUTTER } from "@/lib/page-frame";

type AppHeaderProps = {
  email: string;
  school: string;
  /** Show the Tasks link (the exceptions queue) — office and principal only;
   * the page itself 404s for everyone else, this is just visibility. */
  showTasks?: boolean;
  /** The signed-in person is the school's admin: a "School set-up" link
   * appears. The wordmark still leads to the school's home, so the admin can
   * reach every page a principal can. */
  isAdmin?: boolean;
};

// Full width, inside the same gutters as the pages (lib/page-frame.ts): the web
// version uses the whole screen (owner's rule, 2026-09-21). The staff home and
// the class pages beneath still sit in centred columns until step 5 rebuilds
// them on Sections (docs/school-architecture.md part 13).
export default function AppHeader({
  email,
  school,
  showTasks = false,
  isAdmin = false,
}: AppHeaderProps) {
  // 44px tall, like every button in the pages, so a link is easy to hit with
  // a thumb (issue #123). The height comes from the box, not the text.
  const linkClass =
    "inline-flex items-center min-h-[44px] text-text text-[15px] font-medium hover:text-primary whitespace-nowrap";
  return (
    <header className="sticky top-0 z-50 bg-bg/95 backdrop-blur-sm border-b border-border">
      <div className={`${PAGE_GUTTER} h-16 flex items-center justify-between gap-4`}>
        <Link
          href={`/${school}`}
          aria-label="Rahat — dashboard"
          className="inline-flex items-center min-h-[44px] font-heading font-semibold text-[22px] md:text-[24px] text-text leading-none tracking-tight"
        >
          Rahat
        </Link>

        <div className="flex items-center gap-2.5 sm:gap-5">
          {isAdmin ? (
            <Link href={`/${school}/admin`} className={linkClass}>
              <span className="sm:hidden">Set-up</span>
              <span className="hidden sm:inline">School set-up</span>
            </Link>
          ) : null}
          <Link href={`/${school}/students`} className={linkClass}>
            Students
          </Link>
          {showTasks ? (
            <Link href={`/${school}/tasks`} className={linkClass}>
              Tasks
            </Link>
          ) : null}
          <span
            className={`hidden ${isAdmin ? "md:inline" : "sm:inline"} text-muted text-[14px] truncate max-w-[260px]`}
            title={email}
          >
            {email}
          </span>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
