"use client";

import { useState, useTransition } from "react";
import { exportMarks, type ExportFormat } from "@/app/actions/exports";

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Two-button export bar for the marks-entry page: CSV and XLSX. Both call
 * the same `exportMarks` server action with a different format flag.
 *
 * Download mechanism: build a Blob from the action's response (string for
 * CSV, base64-decoded bytes for XLSX), create an object URL, click a
 * hidden anchor, revoke the URL. This is the standard browser pattern for
 * triggering a download from client-held data without a /api round-trip.
 */
export default function ExportMarksButton({
  classId,
  assessmentId,
}: {
  classId: string;
  assessmentId: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pendingFormat, setPendingFormat] = useState<ExportFormat | null>(null);
  const [, startTransition] = useTransition();

  function handleClick(format: ExportFormat) {
    setError(null);
    setPendingFormat(format);
    startTransition(async () => {
      const result = await exportMarks(classId, assessmentId, format);
      if (!result.ok) {
        setError(result.error);
        setPendingFormat(null);
        return;
      }

      let blob: Blob;
      if (result.format === "csv") {
        blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
      } else {
        // Decode base64 to a byte array. atob → 8-bit code units → Uint8Array.
        const binary = atob(result.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        blob = new Blob([bytes], { type: XLSX_MIME });
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Give the browser time to start the download before revoking.
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setPendingFormat(null);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex gap-2">
        <FormatButton
          label="CSV"
          subLabel="for portals"
          pending={pendingFormat === "csv"}
          disabled={pendingFormat !== null}
          onClick={() => handleClick("csv")}
        />
        <FormatButton
          label="Excel"
          subLabel="for sharing"
          pending={pendingFormat === "xlsx"}
          disabled={pendingFormat !== null}
          onClick={() => handleClick("xlsx")}
        />
      </div>
      {error ? (
        <p
          role="alert"
          aria-live="polite"
          className="text-[13px] text-primary"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

function FormatButton({
  label,
  subLabel,
  pending,
  disabled,
  onClick,
}: {
  label: string;
  subLabel: string;
  pending: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex flex-col items-start justify-center bg-bg text-text border border-border rounded-md transition-colors duration-150 hover:border-muted/60 px-3 py-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
    >
      <span className="text-[14px] font-medium leading-tight">
        {pending ? "Preparing…" : `Download ${label}`}
      </span>
      {!pending ? (
        <span className="text-[11px] text-muted leading-tight mt-0.5">
          {subLabel}
        </span>
      ) : null}
    </button>
  );
}
