---
purpose: What My calendar is as built, each person's own week and month inside Rahat beside the School calendar, where each thing on it comes from, and the owner's decisions and open questions
read_when: Changing the staff Calendar page, anything My calendar shows (reminders, promises, scheduled tasks, deadlines, school days), or adding meetings, online classes or the parent's calendar
kind: living
verified: 2026-11-07 at a446669
---
# My calendar

Every person gets a calendar of their own inside Rahat, not a link to Google Calendar, because most teachers and parents are not at home in such tools (the owner, 6 November 2026). It shows a week or a month with the school days, the person's reminders, their promises with a date, the tasks Rahat runs for them, and, once they are built, their online meetings and classes with a joining link.

## Where it is

The side menu's row is **Calendar** (it was "School calendar"), with two tabs: **My calendar**, which opens first, and **School calendar**, the whole school's year as before (`app/[school]/calendar/`). This is the owner's question 3, built as answer (a) while the owner decides; answer (b), a row of its own, would move `MyCalendar.tsx` to its own page and add its address to the menu's places (`habits_suggest_links()` and `lib/habits/quick-links.ts`, `MENU_PLACES`), which is a database change.

The address carries the tab (`?tab=school`), the view (`?view=month`, a week otherwise) and the day (`?on=2026-11-12`, today otherwise). A link that names a session (`?session=`) opens the School calendar, since its session pills, shared with School set-up, add only the session. Links that mean the whole school's calendar open its tab: the calendar news in "For your information" and a Section's "Coming up".

## What is on it (staff, pull request 1)

Everything comes from what Rahat already keeps; My calendar has no table of its own yet (`lib/my-calendar/build.ts`, read in `app/[school]/calendar/my-calendar-reads.ts`).

| What | From | Where on the calendar |
|---|---|---|
| A day the whole school is closed | The school calendar (`lib/calendar/days.ts`) | Shaded; across the top its reason ("Diwali break", "Second Saturday"), never for a plain Sunday |
| An exam week, a PTM, an event, a holiday or working day of only some Classes | The school calendar | Across the top; the card gives the dates, the Classes and an exam week's "Marks due by" |
| A reminder | `rahat_reminders`, the person's own | At each time it goes off: its next time, and a repeating one's later times by `rahat_reminder_next()`'s rule (`lib/my-calendar/times.ts`). A repeating one's past times are not shown, because the database keeps only the next. A finished one-off shows as done |
| A promise with a date | "Waiting for you" (`lib/waiting/promise-items.ts`) | Across the top of its date, until Done |
| A task Rahat runs | `rahat_scheduled_tasks`, the person's own | At each run by `nextRun()` (`lib/agent/schedule.ts`): its days when the school is open, at its time or when the quiet hours end, from the day it was made. It shows when Rahat runs it, not whether a run happened |
| A deadline | "Waiting for you": a notice sent to the person with a due date, and "Enter marks" for a test of theirs | Across the top of its date. This is the owner's question 5, built as answer (a); `DEADLINES_ON_CALENDAR` set to false is answer (b) |

The week runs Monday to Sunday: a row "All day", then the hours from 7 am to 6 pm, wider when something falls outside them. The month shows whole weeks, up to three items a day in one line and "2 more", which opens that week. Pressing an item opens a card over the calendar, never a new page: a reminder showing now has "In an hour" and Done, as in the bar; a promise has Done; a deadline its own button; a task and a reminder still to come lead to their lists in Your chats. Done redraws the page, so the calendar, the bell and the bar change together.

## Still to come

The plan agreed with the owner (pull requests 2 to 7): meetings and online classes with their own table (2), adding a meeting or class by hand, once or weekly, with a joining link (3), the parent's calendar (4), a bar that says a meeting starts in ten minutes (5), Rahat's tools to read and add to it (6), and, if the owner's answer to question 1 is (a), the admin choosing the children of an extra-lessons group such as an Olympiad batch (7). Waiting on the owner: who may invite whom (question 1), whether a joining link is pasted or made by Rahat (question 2) and how an invited person answers (question 4); questions 3 and 5 are built as answer (a), above, and switch as it says.
