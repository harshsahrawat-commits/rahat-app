"use client";

/**
 * A link for every move inside Remarks (the cards on Remarks, Write and Add on
 * a class list, the ways back, and Change, New remark and the subjects on a
 * child's remark page) that does not get stuck in Next.js 15.5 (#252,
 * vercel/next.js#98303). The new page can arrive in full after a click and
 * still not show until the next update on the page: a teacher pressed Change
 * and the box stayed empty, with the old page on screen (seen now and then on
 * 22 December 2026 in journey 22, right after a save; one key press then
 * showed the remark), and in journey 36 the class list never came after
 * "← List" (on GitHub), nor the child's page after Write (on a local
 * production build, where the page's data had arrived in 0.4 seconds). So the link
 * moves in a transition of its own and nudges the page while that transition
 * waits, as a save does (useRedrawNudge). A click with a modifier key still opens a new
 * tab, as Link leaves those to the browser. Remove it with the move to
 * Next.js 16 (#252), and these become plain Links again.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";

export default function NudgedLink({ href, className, ariaLabel, children }: { href: string; className?: string; ariaLabel?: string; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Nothing to wait for but the page itself: the nudge runs for as long as the move is pending.
  useRedrawNudge(pending, true);
  return (
    <Link
      href={href}
      className={className}
      aria-label={ariaLabel}
      onNavigate={(e) => {
        e.preventDefault();
        startTransition(() => router.push(href));
      }}
    >
      {children}
    </Link>
  );
}
