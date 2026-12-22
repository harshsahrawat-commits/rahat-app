"use client";

/**
 * Marks a notice that only gives news as read, as the member of staff it
 * reached opens its page (Harsh, 22 December 2026, in place of an "I know" to
 * press): it leaves their "Waiting for you" and their bell, and stays under
 * "For your information" as read until they clear it. Its sender is told
 * nothing. The page then redraws, saying when they read it.
 *
 * It draws nothing, and runs only in the open page: a page the browser
 * fetches ahead of a press is not read. If it can't be stored, nothing is
 * said: the notice still waits, and the next opening stores it.
 */

import { useEffect } from "react";
import { markNoticeDone } from "@/app/actions/notices";

export default function NoticeRead({ school, noticeId }: { school: string; noticeId: string }) {
  useEffect(() => {
    markNoticeDone(school, noticeId).catch(() => {});
  }, [school, noticeId]);
  return null;
}
