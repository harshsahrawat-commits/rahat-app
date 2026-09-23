"use client";

import { useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { sha256Hex } from "@/lib/ingestion/hash";
import { DOCUMENTS_BUCKET } from "@/lib/ingestion/documents";
import {
  prepareDocumentUpload,
  finalizeDocument,
} from "@/app/actions/ingestion";
import { isExtractableIdentityType } from "@/lib/ingestion/fields";
import {
  batchSummary,
  fileStatusLine,
  type BackgroundPhase,
  type FileStatus,
  type RegisterPhase,
} from "./capture-status";

export default function CaptureClient() {
  const [files, setFiles] = useState<FileStatus[] | null>(null);
  const [running, setRunning] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);

  // The file field leaves the page once files are picked, and would take the
  // keyboard's focus with it (issue #121). So the focus goes to the summary of
  // the batch, and back to the file field after "Add more".
  const hadFiles = useRef(false);
  useEffect(() => {
    if (files && !hadFiles.current) summaryRef.current?.focus();
    else if (!files && hadFiles.current) inputRef.current?.focus();
    hadFiles.current = files !== null;
  }, [files]);

  function patch(index: number, p: Partial<FileStatus>) {
    setFiles((prev) =>
      prev ? prev.map((f, i) => (i === index ? { ...f, ...p } : f)) : prev,
    );
  }

  // The whole batch runs one file at a time, each through its full chain
  // (save → OCR → typed extraction) before the next starts. Sequential on
  // purpose: a 20-photo batch stays inside the per-user API rate limits and
  // Document AI's online quota, and the list reads honestly top to bottom.
  // One file failing never stops the rest.
  async function handleFiles(list: FileList) {
    const picked = Array.from(list);
    if (picked.length === 0) return;
    setRunning(true);
    setFiles(
      picked.map((f) => ({
        name: f.name,
        phase: "waiting",
        error: null,
        ocr: "idle",
        details: "idle",
        register: "idle",
      })),
    );
    for (let i = 0; i < picked.length; i++) {
      await processOne(picked[i]!, i);
    }
    setRunning(false);
  }

  async function processOne(file: File, index: number) {
    patch(index, { phase: "working" });
    try {
      const contentHash = await sha256Hex(await file.arrayBuffer());

      const prep = await prepareDocumentUpload({
        contentHash,
        mime: file.type,
        byteSize: file.size,
      });
      if (!prep.ok) {
        patch(index, { phase: "error", error: prep.error });
        return;
      }
      if (prep.alreadyOnFile) {
        patch(index, { phase: "deduped" });
        return;
      }

      // The bytes go straight from the phone to Storage — they never pass through
      // our server, so a large photo can't strain the app.
      const { error: upErr } = await createClient()
        .storage.from(DOCUMENTS_BUCKET)
        .uploadToSignedUrl(prep.path, prep.token, file, {
          contentType: file.type,
        });
      if (upErr) {
        patch(index, {
          phase: "error",
          error: "The upload didn't finish. Check your connection and try again.",
        });
        return;
      }

      const done = await finalizeDocument({
        documentId: prep.documentId,
        contentHash,
        mime: file.type,
        byteSize: file.size,
      });
      if (!done.ok) {
        patch(index, { phase: "error", error: done.error });
        return;
      }
      if (done.alreadyOnFile) {
        patch(index, { phase: "deduped" });
        return;
      }

      patch(index, { phase: "stored" });
      await runOcr(index, prep.documentId);
    } catch {
      patch(index, { phase: "error", error: "Something interrupted that. Try again." });
    }
  }

  // The background steps are awaited so the batch self-paces, but they stay
  // soft: they must NEVER turn a successful save into an error — the document
  // is already stored. A step that fails says so, and the office retries it
  // from Tasks (issue #107): nothing here retries it later by itself.
  async function runOcr(index: number, documentId: string) {
    patch(index, { ocr: "reading" });
    let ocr: BackgroundPhase = "later";
    try {
      const res = await fetch("/api/extract-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const json: { ok?: boolean } | null = await res.json().catch(() => null);
      if (res.ok && json?.ok) ocr = "ready";
    } catch {
      ocr = "later";
    }
    patch(index, { ocr });
    if (ocr === "ready") await runExtract(index, documentId);
  }

  async function runExtract(index: number, documentId: string) {
    patch(index, { details: "reading" });
    let details: BackgroundPhase = "later";
    let documentType: string | null = null;
    try {
      const res = await fetch("/api/ingest-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const json: { ok?: boolean; documentType?: string } | null = await res
        .json()
        .catch(() => null);
      if (res.ok && json?.ok) {
        details = "ready";
        documentType = json.documentType ?? null;
      }
    } catch {
      details = "later";
    }
    patch(index, { details });
    // Read, but not an admission or ID-card form: it goes no further, and
    // Tasks lists it for the office to try again or keep on file (#107).
    if (details === "ready" && documentType === "other") {
      patch(index, { register: "not-a-form" });
      return;
    }
    // The self-verifying step (ADR 0012): resolve + triage run server-side for
    // identity forms. The outcome IS news the capturer should hear — added to
    // the register, matched, or sent to the office — but a hiccup stays soft:
    // the doc is saved and the chain is re-runnable.
    if (details === "ready" && isExtractableIdentityType(documentType)) {
      await runResolve(index, documentId);
    }
  }

  async function runResolve(index: number, documentId: string) {
    patch(index, { register: "checking" });
    // Honest default: this is an identity form (the only kind that reaches
    // here), so an inconclusive check must not read as "handled" — the doc is
    // safe and re-runnable, and the office queue lists unfinished ones.
    let register: RegisterPhase = "later";
    try {
      const res = await fetch("/api/ingest-resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const json: {
        triage?: { ok?: boolean; outcome?: string; skipped?: string };
      } | null = await res.json().catch(() => null);
      const triage = json?.triage;
      if (triage?.ok && triage.outcome === "committed") register = "committed";
      else if (triage?.ok && triage.outcome === "attached") register = "attached";
      else if (triage?.ok && triage.outcome === "queued") register = "queued";
      else if (triage?.ok && triage.skipped) register = "silent"; // already handled
    } catch {
      // Stays "later": the form is saved, and Tasks lists it under "Unfinished
      // checks" with "Run the check".
    }
    patch(index, { register });
  }

  function reset() {
    setFiles(null);
    setRunning(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  if (files) {
    return (
      <div>
        <p
          ref={summaryRef}
          tabIndex={-1}
          className="text-[17px] text-text rounded-sm focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-4"
          aria-live="polite"
        >
          {batchSummary(files)}
        </p>
        <ul className="mt-4 space-y-3">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <p className="text-[15px] text-text">{f.name}</p>
              <p className="text-muted text-[14px]">{fileStatusLine(f)}</p>
            </li>
          ))}
        </ul>
        {!running ? (
          <div className="mt-6">
            <Button type="button" onClick={reset} size="large">
              Add more
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <label
        htmlFor="document"
        className="block text-[15px] font-medium text-text mb-2"
      >
        Documents
      </label>
      <input
        id="document"
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        onChange={(e) => {
          const list = e.target.files;
          if (list) void handleFiles(list);
        }}
        className="block w-full text-[15px] text-text file:mr-4 file:rounded-md file:border file:border-muted/75 file:bg-bg file:px-4 file:py-2 file:text-[15px] file:font-medium file:text-text hover:file:bg-bg file:cursor-pointer disabled:opacity-60"
      />

      <p className="mt-3 text-muted text-[14px]">
        Photos or PDFs, up to 15 MB each. Pick as many as you like.
      </p>
    </div>
  );
}
