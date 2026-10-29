"use client";

/**
 * The Hide switch of "What's happening in school" on the staff home (Q2, the
 * owner, 29 October 2026): on by default; Hide takes the section off this
 * person's home page, and "Show what's happening in school" brings it back.
 * Only their own page changes (app/actions/notices.ts, showSchoolNews).
 */

import { showSchoolNews } from "@/app/actions/notices";
import type { noticesCopy } from "@/lib/notices/compose";
import { useSetupAction } from "./admin/ui/useSetupAction";

type NewsCopy = ReturnType<typeof noticesCopy>["news"];

export default function SchoolNewsSwitch({ school, hidden, copy }: { school: string; hidden: boolean; copy: NewsCopy }) {
  const action = useSetupAction();
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        disabled={action.pending}
        aria-label={hidden ? undefined : copy.hideLabel}
        onClick={() => action.run(() => showSchoolNews(school, hidden))}
        className={
          hidden
            ? "inline-flex min-h-[44px] cursor-pointer items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary disabled:cursor-wait"
            : "inline-flex min-h-[44px] cursor-pointer items-center rounded-lg px-3 text-[15px] font-medium text-muted transition-colors duration-150 hover:bg-text/[0.06] hover:text-text active:bg-text/[0.12] disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        }
      >
        {action.pending ? copy.saving : hidden ? copy.show : copy.hide}
      </button>
      {action.error ? (
        <span role="alert" className="max-w-[20rem] text-[15px] leading-[1.5] text-primary-hover">
          {action.error}
        </span>
      ) : null}
    </span>
  );
}
