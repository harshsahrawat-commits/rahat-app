"use client";

/**
 * "Start" on a Class whose list for next year has not been started: Rahat
 * fills it the school's way (app/actions/next-year-sections.ts), and the
 * page opens on the filled list.
 */

import { useState } from "react";
import { startNextYearList } from "@/app/actions/next-year-sections";
import Button from "@/components/ui/Button";
import { COULDNT_REACH } from "@/lib/documents/words";

export default function StartList({ school, classId, yearId, words }: { school: string; classId: string; yearId: string; words: { start: string; starting: string } }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await startNextYearList(school, { classId, yearId }).catch(() => null);
    if (done?.ok) {
      // A plain reload: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }
  return (
    <div className="mt-5">
      <Button type="button" busy={busy} onClick={() => void start()}>
        {busy ? words.starting : words.start}
      </Button>
      {error ? (
        <p role="alert" className="mt-4 max-w-[60ch] rounded-md bg-error px-4 py-3 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
