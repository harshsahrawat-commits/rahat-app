"use client";

import { useEffect, useRef, useState } from "react";
import { confirmChild, denyInvitation } from "./parent-api";
import type { PendingSchool } from "./parent-view";
import { PARENT_COPY } from "./copy";
import ConfirmDialog from "./ConfirmDialog";
import DeniedScreen from "./DeniedScreen";

/**
 * The ruled confirmation flow, one school at a time.
 *
 *   stage 1 — the school. "Is this your child's school?"
 *   stage 2 — the children. Full name and class label, and nothing else.
 *
 * WHAT THIS SCREEN MAY SHOW is decided by `pendingCard` in parent-view.ts, and
 * the reason is the reason this whole gate exists: a magic link already
 * establishes a session, so the person reading may be a stranger who received a
 * misdirected invitation. A name and a class to that stranger is the accepted
 * risk (founder ruling, 2026-08-05). A DATE OF BIRTH IS NOT, at any stage
 * before confirmation — it is identity-fraud sensitive and adds nothing to a
 * parent recognising their own child. `parent-view.test.ts` scans this file for
 * every spelling of it.
 *
 * A NO KILLS THE WHOLE INVITATION AT THIS SCHOOL, at either stage — the person
 * answering is saying "this is not my family", which cannot be true of one
 * sibling and false of another. It stops at the school boundary: a family with
 * children at two Rahat schools keeps the other one.
 *
 * Yes is per child, because it is a claim about that child.
 */
export default function ConfirmationFlow({
  school,
  onConfirmed,
}: {
  school: PendingSchool;
  /** Told which child was just confirmed: the home opens the welcome guide afterwards (step 11). */
  onConfirmed: (studentId: string) => Promise<void>;
}) {
  const [stage, setStage] = useState<"school" | "children">("school");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busyChildId, setBusyChildId] = useState<string | null>(null);
  const [denying, setDenying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [deniedMessage, setDeniedMessage] = useState<string | null>(null);

  // Keeping the keyboard's place (issue #121). Closing the dialog puts the
  // focus back on the button that opened it, and a confirmed child's card,
  // which leaves the list, hands the focus to the heading above the rest.
  const openerRef = useRef<HTMLElement | null>(null);
  const childrenHeadingRef = useRef<HTMLHeadingElement>(null);
  const dialogWasOpen = useRef(false);
  useEffect(() => {
    if (dialogWasOpen.current && !dialogOpen) openerRef.current?.focus();
    dialogWasOpen.current = dialogOpen;
  }, [dialogOpen]);

  function openDialog() {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialogOpen(true);
  }

  if (deniedMessage !== null) return <DeniedScreen message={deniedMessage} />;

  async function confirm(studentId: string) {
    setBusyChildId(studentId);
    setError(null);
    const result = await confirmChild(school.schoolId, studentId);
    if (!result.ok) {
      setError(result.error);
      setBusyChildId(null);
      return;
    }
    // Re-read both lists: a confirmed child leaves the pending list, and when
    // the last one does the home state machine takes this screen away.
    await onConfirmed(studentId);
    setBusyChildId(null);
    childrenHeadingRef.current?.focus();
  }

  async function deny() {
    setDenying(true);
    setDialogError(null);
    const result = await denyInvitation(school.schoolId);
    if (!result.ok) {
      // The one thing the deny endpoint is never quiet about is a failed write.
      // Telling a parent it is done when it has not would be a lie they act
      // on, so the dialog stays open and says so.
      setDialogError(result.error);
      setDenying(false);
      return;
    }
    setDialogOpen(false);
    setDenying(false);
    setDeniedMessage(result.value);
  }

  return (
    <div>
      {stage === "school" ? (
        <div>
          <h1 className="font-heading font-semibold text-text text-[28px] sm:text-[34px] leading-[1.15] tracking-tight">
            {PARENT_COPY.school.invited} {school.schoolName}.
          </h1>
          <p className="mt-4 text-muted text-[18px] leading-[1.6]">
            {PARENT_COPY.school.question}
          </p>

          <div className="mt-9 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => setStage("children")}
              className="inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover cursor-pointer min-h-[48px] px-6 text-[16px]"
            >
              {PARENT_COPY.school.yes}
            </button>
            <button
              type="button"
              onClick={openDialog}
              className="inline-flex items-center justify-center bg-bg text-text border border-muted/75 font-medium rounded-md transition-colors duration-150 hover:border-muted/60 cursor-pointer min-h-[48px] px-6 text-[16px]"
            >
              {PARENT_COPY.school.no}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <h1
            ref={childrenHeadingRef}
            tabIndex={-1}
            className="font-heading font-semibold text-text text-[28px] sm:text-[34px] leading-[1.15] tracking-tight rounded-sm focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-4"
          >
            {PARENT_COPY.children.heading}
          </h1>
          <p className="mt-4 text-muted text-[17px] leading-[1.6]">
            {PARENT_COPY.children.body}
          </p>

          <ul className="mt-8 flex flex-col gap-4">
            {school.children.map((child) => (
              <li
                key={child.studentId}
                className="bg-surface border border-border rounded-md px-5 py-5"
              >
                <p className="font-heading font-semibold text-text text-[20px] leading-[1.25]">
                  {child.fullName}
                </p>
                {child.classLabel ? (
                  <p className="mt-1 text-muted text-[15px]">{child.classLabel}</p>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    if (busyChildId === null) void confirm(child.studentId);
                  }}
                  aria-disabled={busyChildId !== null || undefined}
                  className="mt-5 w-full sm:w-auto inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover aria-disabled:opacity-70 aria-disabled:cursor-not-allowed cursor-pointer min-h-[48px] px-6 text-[16px]"
                >
                  {busyChildId === child.studentId
                    ? PARENT_COPY.children.saving
                    : PARENT_COPY.children.confirm}
                </button>
              </li>
            ))}
          </ul>

          {error ? (
            <p role="alert" aria-live="polite" className="mt-5 text-[15px] text-primary-hover">
              {error}
            </p>
          ) : null}

          <button
            type="button"
            onClick={openDialog}
            className="mt-8 text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors text-[15px] cursor-pointer min-h-[44px]"
          >
            {PARENT_COPY.children.no}
          </button>
        </div>
      )}

      {dialogOpen ? (
        <ConfirmDialog
          heading={PARENT_COPY.dialog.heading}
          body={PARENT_COPY.dialog.body}
          confirmLabel={PARENT_COPY.dialog.confirm}
          cancelLabel={PARENT_COPY.dialog.cancel}
          busy={denying}
          error={dialogError}
          onConfirm={() => void deny()}
          onCancel={() => {
            setDialogOpen(false);
            setDialogError(null);
          }}
        />
      ) : null}
    </div>
  );
}
