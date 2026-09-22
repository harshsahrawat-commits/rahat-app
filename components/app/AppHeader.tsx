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
// version uses the whole screen (owner's rule, 2026-09-21). The staff pages
// beneath still sit in their own centred columns until each is worked on.
export default function AppHeader({
  email,
  school,
  showTasks = false,
  isAdmin = false,
}: AppHeaderProps) {
  const linkClass = "text-text text-[15px] font-medium hover:text-primary whitespace-nowrap";
  return (
    <header className="sticky top-0 z-50 bg-bg/95 backdrop-blur-sm border-b border-border">
      <div className={`${PAGE_GUTTER} h-16 flex items-center justify-between gap-4`}>
        <Link
          href={`/${school}`}
          aria-label="Rahat — dashboard"
          className="font-heading font-semibold text-[22px] md:text-[24px] text-text leading-none tracking-tight"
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
