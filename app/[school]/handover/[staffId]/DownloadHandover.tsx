"use client";

/**
 * The handover package's Download PDF (L16d of docs/leaving-plan.md, Part 10;
 * check 9): fetches the PDF from app/api/handover/[staffId]/pdf and saves it
 * under the name the route gives, as a payslip's Download PDF does, so a
 * refusal is shown on the page in the route's words.
 */

import { useState } from "react";
import Button from "@/components/ui/Button";
import { nameFromHeader } from "@/lib/documents/print/downloads";
import { HANDOVER_WORDS as W } from "@/lib/leaving/handover-package";

export default function DownloadHandover({ schoolId, staffId }: { schoolId: string; staffId: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`/api/handover/${encodeURIComponent(staffId)}/pdf?school=${encodeURIComponent(schoolId)}`, { credentials: "same-origin" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
        setProblem(typeof body?.error === "string" ? body.error : W.pdf.failed);
        return;
      }
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = nameFromHeader(res.headers.get("Content-Disposition")) ?? "Handover.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      // The browser has taken the file by now; the address is let go a little later for slow ones.
      window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
    } catch {
      setProblem(W.pdf.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button type="button" variant="secondary" busy={busy} onClick={() => void download()}>
        {busy ? W.preparing : W.download}
      </Button>
      <p role="alert" className="mt-2 min-h-[1.5em] text-[15px] leading-[1.5] text-error">
        {problem}
      </p>
    </div>
  );
}
