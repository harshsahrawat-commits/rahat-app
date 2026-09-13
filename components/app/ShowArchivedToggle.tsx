"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/**
 * Roster-page filter that reveals archived students inline. State lives in
 * the URL (?archived=1) so the choice survives reload, browser back, and is
 * shareable. Server component re-runs on toggle and includes archived rows
 * in its query when the param is set.
 *
 * Hidden when there are no archived students AND the toggle is currently off
 * — first-archive surfaces the control without cluttering empty-archive state.
 */
export default function ShowArchivedToggle({
  classId,
  showArchived,
  archivedCount,
}: {
  classId: string;
  showArchived: boolean;
  archivedCount: number;
}) {
  const router = useRouter();
  const { school } = useParams<{ school: string }>();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  function handleToggle() {
    const params = new URLSearchParams(searchParams.toString());
    if (showArchived) {
      params.delete("archived");
    } else {
      params.set("archived", "1");
    }
    const qs = params.toString();
    const href = qs
      ? `/${school}/classes/${classId}?${qs}`
      : `/${school}/classes/${classId}`;
    startTransition(() => {
      router.push(href, { scroll: false });
    });
  }

  return (
    <label className="inline-flex items-center gap-2 text-muted text-[14px] cursor-pointer select-none">
      <input
        type="checkbox"
        checked={showArchived}
        disabled={isPending}
        onChange={handleToggle}
        className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed"
      />
      Show archived ({archivedCount})
    </label>
  );
}
