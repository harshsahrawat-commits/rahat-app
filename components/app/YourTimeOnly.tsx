"use client";

/**
 * Keeps a member of staff in their days after their last day on "Your time
 * at the school" (the leaving plan, Part 9): any other address of the school
 * is sent there. The [school] layout cannot see the address, so this does it
 * in the browser.
 *
 * This is NOT what keeps the school's data safe: in those days the person is
 * no longer staff, so every page of the school finds no staff row of theirs,
 * and row-level security shows them only their own payslips, their own
 * files and their questions to the office (migration 20261202230000). This
 * only spares them a page that has nothing for them.
 */

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isYourTimePath } from "@/lib/leaving/your-time-words";

export default function YourTimeOnly({ school, children }: { school: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const here = isYourTimePath(pathname, school);
  useEffect(() => {
    if (!here) router.replace(`/${school}/your-time`);
  }, [here, router, school]);
  return here ? <>{children}</> : <p className="px-6 py-16 text-center text-[18px] text-muted">Opening Your time at the school…</p>;
}
