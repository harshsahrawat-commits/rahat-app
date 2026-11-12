"use client";

/**
 * A member of staff's own copy of the template a notice carries, in place of
 * Done (the signing tail's S5; lib/documents/notice-templates.ts): a link to
 * their copy in their Workspace and "Submit your copy", which has Rahat make a
 * PDF of it as last saved and give it to the notice's sender only
 * (app/actions/notice-copies.ts). Submitting is their Done. Once submitted,
 * the day, a download of what they submitted, and "Submit it again", whose
 * newest submission is the one that counts.
 */

import { useState } from "react";
import { submitNoticeCopy } from "@/app/actions/notice-copies";
import type { MyCopy } from "@/lib/documents/notice-templates";
import { MY_COPY_WORDS as w } from "@/lib/documents/words";
import { PrimaryButton } from "../../admin/ui/buttons";
import { FormMessage } from "../../admin/ui/fields";
import { useSetupAction } from "../../admin/ui/useSetupAction";

const LINK = "inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";
const QUIET =
  "inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted disabled:opacity-60";

export default function NoticeCopy({
  school,
  schoolId,
  noticeId,
  copy,
  sender,
  submittedDay,
}: {
  school: string;
  schoolId: string;
  noticeId: string;
  copy: MyCopy;
  sender: string;
  /** The day of their newest submission in words, worked out on the server; null before the first. */
  submittedDay: string | null;
}) {
  const action = useSetupAction();
  const [again, setAgain] = useState(false);
  const submit = () => action.run(() => submitNoticeCopy(school, noticeId), { onDone: () => setAgain(false) });
  return (
    <div className="space-y-3">
      <h3 className="font-heading font-semibold text-text text-[18px] leading-[1.3]">{w.heading}</h3>
      {/* A plain link: Next.js 15.5 stalls an in-app move from a long page (#252). */}
      <a href={`/${school}/workspace/${copy.documentId}`} className={LINK}>
        {copy.title ? `${w.open}: ${copy.title}` : w.open}
      </a>
      {copy.submitted && submittedDay ? (
        <>
          <p className="text-[18px] leading-[1.5] text-text">{w.submitted(submittedDay)}</p>
          <a href={`/api/notices/${noticeId}/files/${copy.submitted.rowId}?school=${schoolId}`} className={LINK}>
            {w.download}
          </a>
          {again ? (
            <div className="space-y-2">
              <p className="text-[15px] leading-[1.5] text-muted">{w.againHint}</p>
              <PrimaryButton type="button" busy={action.pending} onClick={submit}>
                {action.pending ? w.submitting : w.submit}
              </PrimaryButton>
            </div>
          ) : (
            <button type="button" className={QUIET} onClick={() => setAgain(true)}>
              {w.again}
            </button>
          )}
        </>
      ) : (
        <>
          <p id="notice-copy-hint" className="text-[15px] leading-[1.5] text-muted">
            {w.hint(sender)}
          </p>
          <PrimaryButton type="button" busy={action.pending} aria-describedby="notice-copy-hint" onClick={submit}>
            {action.pending ? w.submitting : w.submit}
          </PrimaryButton>
        </>
      )}
      <FormMessage error={action.error} />
    </div>
  );
}
