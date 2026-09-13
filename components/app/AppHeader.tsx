import Link from "next/link";
import SignOutButton from "./SignOutButton";

type AppHeaderProps = {
  email: string;
  school: string;
  /** Show the Tasks link (the exceptions queue) — office and principal only;
   * the page itself 404s for everyone else, this is just visibility. */
  showTasks?: boolean;
};

export default function AppHeader({ email, school, showTasks = false }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-50 bg-bg/95 backdrop-blur-sm border-b border-border">
      <div className="max-w-[1200px] mx-auto px-6 md:px-10 h-16 flex items-center justify-between">
        <Link
          href={`/${school}`}
          aria-label="Rahat — dashboard"
          className="font-heading font-semibold text-[22px] md:text-[24px] text-text leading-none tracking-tight"
        >
          Rahat
        </Link>

        <div className="flex items-center gap-5">
          <Link
            href={`/${school}/students`}
            className="text-text text-[15px] font-medium hover:text-primary"
          >
            Students
          </Link>
          {showTasks ? (
            <Link
              href={`/${school}/tasks`}
              className="text-text text-[15px] font-medium hover:text-primary"
            >
              Tasks
            </Link>
          ) : null}
          <span
            className="hidden sm:inline text-muted text-[14px] truncate max-w-[260px]"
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
