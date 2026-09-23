"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

const TABS = [
  { href: "", label: "Roster" },
  { href: "/attendance", label: "Attendance" },
  { href: "/marks", label: "Marks" },
  { href: "/analysis", label: "Analysis" },
] as const;

export default function ClassTabs({ classId }: { classId: string }) {
  const pathname = usePathname();
  const { school } = useParams<{ school: string }>();
  const base = `/${school}/classes/${classId}`;

  return (
    // "Class pages", not "Class sections": a Section is 8-B (issue #105).
    <nav
      aria-label="Class pages"
      className="px-6 md:px-10 border-b border-border bg-bg sticky top-16 z-40"
    >
      <div className="max-w-[1080px] mx-auto flex gap-1 overflow-x-auto -mb-px">
        {TABS.map((tab) => {
          const href = `${base}${tab.href}`;
          const isActive = tab.href === ""
            ? pathname === base || pathname === `${base}/`
            : pathname === href || pathname?.startsWith(`${href}/`);

          return (
            <Link
              key={tab.href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`px-4 py-3 text-[15px] whitespace-nowrap transition-colors border-b-2 -mb-px ${
                isActive
                  ? "text-text border-primary font-medium"
                  : "text-muted border-transparent hover:text-text"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
