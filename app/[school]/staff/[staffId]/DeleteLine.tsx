"use client";

/**
 * "Delete" under a Part B line, on her own page only (the memory page plan,
 * task P5; Harsh's decision 4 of 14 December 2026: "Mrs. Sharma can delete
 * things from part B"). A deleted line is gone for good and Rahat never adds
 * it again, so the first press asks once ("Delete forever" or "Keep") before
 * anything is deleted, through the shared ConfirmRemove, which keeps the
 * keyboard's place and names the line to a screen reader. The database
 * refuses anyone else's press (staff_pattern_delete()).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteLearnedLine } from "@/app/actions/staff-page";
import { ConfirmRemove } from "@/app/[school]/admin/ui/buttons";
import { LEARNED_WORDS as W } from "@/lib/staff-page/learned-words";

export default function DeleteLine({ slug, lineId, line }: { slug: string; lineId: string; line: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteLearnedLine(slug, lineId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <ConfirmRemove
      label={W.delete}
      ariaLabel={W.deleteAria(line)}
      question={W.deleteSure}
      confirmLabel={W.deleteForGood}
      pendingLabel={W.deleting}
      cancelLabel={W.keep}
      pending={pending}
      error={error}
      onConfirm={remove}
      onCancel={() => setError(null)}
    />
  );
}
