/**
 * The way back from a part of Staff to the Staff page's tiles (Harsh,
 * 13 December 2026, answer a: each tile opens its own short page).
 */
import Link from "next/link";

export default function BackToStaff({ school, words }: { school: string; words: string }) {
  return (
    <p className="mb-3">
      <Link href={`/${school}/admin/staff`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
        ← {words}
      </Link>
    </p>
  );
}
