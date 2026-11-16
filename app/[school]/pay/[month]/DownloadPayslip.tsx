"use client";

/**
 * The payslip page's Download as PDF (docs/pay.md; group 2's salary flow,
 * pull request 2): fetches the PDF from app/api/pay/[payslipId]/pdf and
 * saves it under the name the route gives, as the Workspace's Download menu
 * does, so a refusal is shown on the page in the route's words instead of a
 * page of raw text.
 */

import { useState } from "react";
import Button from "@/components/ui/Button";
import { nameFromHeader } from "@/lib/documents/print/downloads";
import { PAY_WORDS as words } from "@/lib/pay/words";

export default function DownloadPayslip({ payslipId }: { payslipId: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`/api/pay/${encodeURIComponent(payslipId)}/pdf`, { credentials: "same-origin" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
        setProblem(typeof body?.error === "string" ? body.error : words.failed);
        return;
      }
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = nameFromHeader(res.headers.get("Content-Disposition")) ?? "Payslip.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      // The browser has taken the file by now; the address is let go a little later for slow ones.
      window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
    } catch {
      setProblem(words.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button type="button" variant="secondary" busy={busy} onClick={() => void download()}>
        {busy ? words.preparing : words.download}
      </Button>
      <p role="alert" className="mt-2 min-h-[1.5em] text-[15px] leading-[1.5] text-error">
        {problem}
      </p>
    </div>
  );
}
