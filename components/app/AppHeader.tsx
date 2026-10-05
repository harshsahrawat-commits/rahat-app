import Link from "next/link";
import { SIGN_OUT_COPY } from "./sign-out-copy";
import SignOutButton from "./SignOutButton";
import { PAGE_GUTTER } from "@/lib/page-frame";

type AppHeaderProps = {
  /** The person's name (or, without one, their email or phone): the menu's button. */
  name: string;
  school: string;
  /** They are also a parent of a child at a school using Rahat: the menu offers the parent side (#202). */
  isParent?: boolean;
  /** The signed-in person is the school's admin: a "School set-up" link
   * appears. The wordmark still leads to the school's home, so the admin can
   * reach every page a principal can. */
  isAdmin?: boolean;
  /** The admin, or someone who holds "admit children": an "Admissions" link
   * to the admissions settings (docs/admissions.md). */
  runsAdmissions?: boolean;
};

// Full width, inside the same gutters as the pages (lib/page-frame.ts): the web
// version uses the whole screen (owner's rule, 2026-09-21), and every staff
// page beneath sits in the same frame (#94).
export default function AppHeader({
  name,
  school,
  isAdmin = false,
  runsAdmissions = false,
  isParent = false,
}: AppHeaderProps) {
  // The menu under the person's name (the owner, 3 October 2026): My details,
  // the parent side for someone who is both (never the admin, who is a separate
  // account), and sign out.
  const links = [
    { href: `/${school}/me`, label: SIGN_OUT_COPY.myDetails },
    ...(isParent && !isAdmin ? [{ href: "/parent", label: SIGN_OUT_COPY.toParent }] : []),
  ];
  // 44px tall, like every button in the pages, so a link is easy to hit with
  // a thumb (issue #123). The height comes from the box, not the text. The
  // links are in the handwriting the owner chose for navigation (version A).
  const linkClass =
    "inline-flex items-center min-h-[44px] text-text font-heading text-[19px] md:text-[20px] hover:text-primary whitespace-nowrap";
  return (
    <header className="sticky top-0 z-50 bg-bg/95 backdrop-blur-sm border-b border-border">
      <div className={`${PAGE_GUTTER} h-16 flex items-center justify-between gap-4`}>
        <Link
          href={`/${school}`}
          aria-label="Rahat — dashboard"
          className="inline-flex items-center min-h-[44px] font-wordmark font-semibold text-[22px] md:text-[24px] text-text leading-none tracking-tight"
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
          {runsAdmissions ? (
            <Link href={`/${school}/admissions/settings`} className={linkClass}>
              Admissions
            </Link>
          ) : null}
          <Link href={`/${school}/students`} className={linkClass}>
            Students
          </Link>
          <SignOutButton name={name} links={links} />
        </div>
      </div>
    </header>
  );
}
