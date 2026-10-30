"use client";

/**
 * "Change the test's details": a quiet button that opens the test's form in
 * place, while the test is not published. Closing it sends the keyboard back
 * to the button that opened it (#121).
 */

import { useEffect, useRef, useState } from "react";
import type { TestDetails } from "@/app/actions/marks";
import { TextButton } from "@/app/[school]/admin/ui/buttons";
import TestDetailsForm from "../../TestDetailsForm";
import type { Choice } from "../../read";
import { MARKS_COPY } from "../../copy";

export default function ChangeDetails({
  slug,
  testId,
  initial,
  terms,
  parts,
}: {
  slug: string;
  testId: string;
  initial: TestDetails;
  terms: Choice[];
  parts: Choice[];
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open && wasOpen.current) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (!open) {
    return (
      <TextButton ref={button} type="button" onClick={() => setOpen(true)} className="mt-2">
        {MARKS_COPY.form.change}
      </TextButton>
    );
  }
  return (
    <div className="mt-4 rounded-md border border-border bg-bg px-5 py-4">
      <TestDetailsForm mode="change" slug={slug} testId={testId} initial={initial} terms={terms} parts={parts} onDone={() => setOpen(false)} />
    </div>
  );
}
