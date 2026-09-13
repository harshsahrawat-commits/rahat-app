"use client";

import { useState } from "react";

/**
 * "Draft parent remark" surface on the student profile page. Sits below the
 * Performance section. Click the button → call /api/draft-parent-remark →
 * show the result in an editable textarea, with Copy + Regenerate beside it.
 *
 * The teacher remains the author. The disclosure caption underneath spells
 * out that the AI used this student's existing data, and that the teacher
 * should read + edit before using.
 */
export default function DraftParentRemarkSection({
  studentId,
  classId,
}: {
  studentId: string;
  classId: string;
}) {
  // Discriminated-union state mirrors ImportRosterClient — keeps each phase
  // tight to what the UI needs to render. No "submitting" boolean parallel
  // to a "remark" string that can fall out of sync.
  type Phase =
    | { kind: "idle" }
    | { kind: "drafting" }
    | { kind: "ready"; remark: string }
    | { kind: "error"; message: string };

  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [copied, setCopied] = useState(false);

  async function draft() {
    setPhase({ kind: "drafting" });
    setCopied(false);
    try {
      const res = await fetch("/api/draft-parent-remark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId, studentId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setPhase({
          kind: "error",
          message:
            typeof json?.error === "string"
              ? json.error
              : "Couldn't draft a remark. Try again in a moment.",
        });
        return;
      }
      setPhase({ kind: "ready", remark: json.remark });
    } catch {
      // Network / browser-side failure (offline, fetch threw before the
      // server could respond). The route's own errors are surfaced above.
      setPhase({
        kind: "error",
        message: "Couldn't reach the server. Check your connection.",
      });
    }
  }

  function editRemark(next: string) {
    if (phase.kind !== "ready") return;
    setPhase({ kind: "ready", remark: next });
    setCopied(false);
  }

  async function copy() {
    if (phase.kind !== "ready") return;
    try {
      await navigator.clipboard.writeText(phase.remark);
      setCopied(true);
      // Reset the "Copied" pill after a beat so the next click feels fresh.
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write rejected (insecure context, permission denied).
      // Fail quietly — the teacher can still select + copy manually.
    }
  }

  const isDrafting = phase.kind === "drafting";

  return (
    <section className="mt-12">
      <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
        Parent remark
      </h2>
      <p className="mt-3 text-muted text-[15px] max-w-[640px]">
        A short draft you can read before the parent meeting, based on this
        student&rsquo;s attendance and assessment data in Rahat.
      </p>

      <div className="mt-5 flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={draft}
          disabled={isDrafting}
          className="inline-flex items-center justify-center bg-primary text-white font-medium rounded transition-colors duration-150 hover:bg-primary-hover disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-4 text-[14px]"
        >
          {isDrafting
            ? "Drafting…"
            : phase.kind === "ready"
              ? "Draft again"
              : "Draft parent remark"}
        </button>
        {phase.kind === "ready" ? (
          <button
            type="button"
            onClick={copy}
            disabled={isDrafting}
            className="inline-flex items-center justify-center bg-bg text-text border border-border font-medium rounded transition-colors duration-150 hover:border-muted/60 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-4 text-[14px]"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        ) : null}
      </div>

      {phase.kind === "ready" ? (
        <div className="mt-5">
          <label
            htmlFor="parent-remark-draft"
            className="sr-only"
          >
            Drafted parent remark, editable
          </label>
          <textarea
            id="parent-remark-draft"
            value={phase.remark}
            onChange={(e) => editRemark(e.target.value)}
            rows={4}
            className="w-full bg-surface text-text border border-border rounded px-4 py-3 text-[15px] leading-relaxed focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 resize-y"
          />
          <p className="mt-2 text-muted text-[13px]">
            Drafted from this student&rsquo;s data in Rahat. Read and edit
            before you use it.
          </p>
        </div>
      ) : null}

      {phase.kind === "error" ? (
        <p
          role="alert"
          aria-live="polite"
          className="mt-4 text-[15px] text-primary"
        >
          {phase.message}
        </p>
      ) : null}
    </section>
  );
}
