/**
 * A press on one of the person's reminders, as POST
 * /api/rahat/reminders/act: Done, "In an hour" or Stop (lib/reminders/view.ts).
 * Shared by the buttons on a due reminder (./ReminderButtons.tsx) and the
 * Reminders list of Your chats (./rahat-reminders.tsx). Answers null once
 * done, or the words to show.
 */

import { BAR_WORDS } from "@/lib/agent/bar-words";

export async function pressReminder(school: string, reminderId: string, act: "done" | "later" | "stop"): Promise<string | null> {
  try {
    const res = await fetch("/api/rahat/reminders/act", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ school, reminderId, act }),
    });
    const said = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && said?.ok === true) return null;
    return typeof said?.error === "string" ? said.error : BAR_WORDS.unreachable;
  } catch {
    return BAR_WORDS.unreachable;
  }
}
