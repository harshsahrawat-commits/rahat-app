"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { rerunCheck } from "@/app/actions/verification";

/** One tap re-runs resolve → triage for a form whose background check died.
 * Clean forms file themselves; doubts appear above as tasks. */
export default function RerunCheck({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setLine(null);
    try {
      const result = await rerunCheck({ documentId });
      if (!result.ok) {
        setLine(result.error);
        return;
      }
      if (result.outcome === "committed") setLine("Added to the register.");
      else if (result.outcome === "attached") setLine("Matched to a student.");
      else if (result.outcome === "queued") setLine("Needs a look — it's in the list above.");
      else if (result.outcome === "saved") setLine("Saved. The check will finish shortly.");
      else setLine("Done.");
      router.refresh();
    } catch {
      // The action itself failed (a throw, a dropped connection). Say so calmly
      // — the form is safe and the check re-runs — and never leave the button
      // stuck on "Checking…", which is what an unhandled rejection would do.
      setLine("Couldn't finish the check. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex items-center gap-3">
      {line ? <span className="text-muted text-[13px]">{line}</span> : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void run()}
        className="min-h-[40px] rounded-md border border-border bg-surface px-4 text-[14px] font-medium text-text hover:bg-bg disabled:opacity-60"
      >
        {busy ? "Checking…" : "Run the check"}
      </button>
    </span>
  );
}
