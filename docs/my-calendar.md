---
purpose: What My calendar is as built, each person's own week and month inside Rahat beside the School calendar, where each thing on it comes from, and the owner's decisions and open questions
read_when: Changing the staff Calendar page, anything My calendar shows (reminders, promises, scheduled tasks, deadlines, school days), or adding meetings, online classes or the parent's calendar
kind: living
verified: 2026-11-07 at a446669
---
# My calendar

Every person gets a calendar of their own inside Rahat, not a link to Google Calendar, because most teachers and parents are not at home in such tools (the owner, 6 November 2026). It shows a week or a month with the school days, the person's reminders, their promises with a date, the tasks Rahat runs for them, and, once they are built, their online meetings and classes with a joining link.

## Where it is

The side menu's row is **Calendar** (it was "School calendar"), with two tabs: **My calendar**, which opens first, and **School calendar**, the whole school's year as before (`app/[school]/calendar/`). The owner chose this over a row of its own (question 3, answer (a), 7 November 2026), which needs no database change.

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
| A deadline | "Waiting for you": a notice sent to the person with a due date, and "Enter marks" for a test of theirs | Across the top of its date: the owner's question 5, answer (a), 7 November 2026 (`DEADLINES_ON_CALENDAR`) |

The week runs Monday to Sunday: a row "All day", then the hours from 7 am to 6 pm, wider when something falls outside them. The month shows whole weeks, up to three items a day in one line and "2 more", which opens that week. Pressing an item opens a card over the calendar, never a new page: a reminder showing now has "In an hour" and Done, as in the bar; a promise has Done; a deadline its own button; a task and a reminder still to come lead to their lists in Your chats. Done redraws the page, so the calendar, the bell and the bar change together.

## The owner's decisions (7 November 2026)

The owner agreed every recommendation of the plan's five questions:

1. **Who invites whom:** a member of staff invites colleagues freely, and families exactly as a notice reaches them, by the groups Rahat records (a Section, a Class, a teaching group, the whole school). An Olympiad batch is an extra-lessons teaching group whose children the admin ticks in. Parents invite nobody. Children have no sign-in, so inviting a child means inviting their parents.
2. **The joining link:** the organiser pastes a Google Meet, Zoom or Teams link; Rahat names the service and shows "Join on Google Meet". Rahat making links itself can come later.
3. **The menu:** one "Calendar" row with two tabs, above.
4. **Answering:** nobody has to answer; an invited person can press "I can't come".
5. **Deadlines:** on the calendar, above.

## Still to come

Pull requests 2 to 7: meetings and online classes with their own table (2, a database change), adding a meeting or class by hand, once or weekly, with a pasted joining link (3), the parent's calendar (4), a bar that says a meeting starts in ten minutes (5), Rahat's tools to read and add to it (6), and the admin ticking the children of an extra-lessons group such as an Olympiad batch (7, a database change).
