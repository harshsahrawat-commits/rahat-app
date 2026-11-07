---
purpose: What My calendar is as built, each person's own week and month inside Rahat beside the School calendar, where each thing on it comes from, and the owner's decisions and open questions
read_when: Changing the staff Calendar page, anything My calendar shows (reminders, promises, scheduled tasks, deadlines, school days, meetings and classes), or the parent's calendar
kind: living
verified: 2026-11-07 at e72a83d
---
# My calendar

Every person gets a calendar of their own inside Rahat, not a link to Google Calendar, because most teachers and parents are not at home in such tools (the owner, 6 November 2026). It shows a week or a month with the school days, the person's reminders, their promises with a date, the tasks Rahat runs for them, and, once they are built, their online meetings and classes with a joining link.

## Where it is

The side menu's row is **Calendar** (it was "School calendar"), with two tabs: **My calendar**, which opens first, and **School calendar**, the whole school's year as before (`app/[school]/calendar/`). The owner chose this over a row of its own (question 3, answer (a), 7 November 2026), which needs no database change.

The address carries the tab (`?tab=school`), the view (`?view=month`, a week otherwise) and the day (`?on=2026-11-12`, today otherwise). A link that names a session (`?session=`) opens the School calendar, since its session pills, shared with School set-up, add only the session. Links that mean the whole school's calendar open its tab: the calendar news in "For your information" and a Section's "Coming up".

## What is on it (staff, pull request 1)

Everything here comes from what Rahat already keeps (`lib/my-calendar/build.ts`, read in `app/[school]/calendar/my-calendar-reads.ts`); meetings and classes, below, join it in pull request 3.

| What | From | Where on the calendar |
|---|---|---|
| A day the whole school is closed | The school calendar (`lib/calendar/days.ts`) | Shaded; across the top its reason ("Diwali break", "Second Saturday"), never for a plain Sunday |
| An exam week, a PTM, an event, a holiday or working day of only some Classes | The school calendar | Across the top; the card gives the dates, the Classes and an exam week's "Marks due by" |
| A reminder | `rahat_reminders`, the person's own | At each time it goes off: its next time, and a repeating one's later times by `rahat_reminder_next()`'s rule (`lib/my-calendar/times.ts`). A repeating one's past times are not shown, because the database keeps only the next. A finished one-off shows as done |
| A promise with a date | "Waiting for you" (`lib/waiting/promise-items.ts`) | Across the top of its date, until Done |
| A task Rahat runs | `rahat_scheduled_tasks`, the person's own | At each run by `nextRun()` (`lib/agent/schedule.ts`): its days when the school is open, at its time or when the quiet hours end, from the day it was made. It shows when Rahat runs it, not whether a run happened |
| A deadline | "Waiting for you": a notice sent to the person with a due date, and "Enter marks" for a test of theirs | Across the top of its date: the owner's question 5, answer (a), 7 November 2026 (`DEADLINES_ON_CALENDAR`) |

The week runs Monday to Sunday: a row "All day", then the hours from 7 am to 6 pm, wider when something falls outside them. The month shows whole weeks, up to three items a day in one line and "2 more", which opens that week. Pressing an item opens a card over the calendar, never a new page: a reminder showing now has "In an hour" and Done, as in the bar; a promise has Done; a deadline its own button; a task and a reminder still to come lead to their lists in Your chats. Done redraws the page, so the calendar, the bell and the bar change together.

## Meetings and classes (pull request 2, the database)

A member of staff's own meeting or class: a name, a note, a pasted joining link or a place ("Room 12"), and when, in India's time: once, or weekly on one or more days until a date within 400 days of the first (`supabase/migrations/20261107150000_meetings.sql`). A link is only ever an `https://` address; which service it is (Google Meet, Zoom, Teams) is the screens' to say. Four tables hold them, and nobody reads or writes them directly, the principal and the admin included: only their functions do, under the person's own sign-in.

| Table | Holds |
|---|---|
| `meetings` | The meeting or class, its organiser (their staff record), and when it was changed or cancelled as a whole |
| `meeting_invites` | Whom it invites: a group named as a notice names it, or one colleague, with the words the organiser saw ("Parents of 4-A") |
| `meeting_days_off` | A day the organiser cancelled ("Cancel Sat 14 Nov only"), kept as a mark |
| `meeting_cant_come` | "I can't come" for one day, from a family (for a child) or a member of staff |

**Who may be invited** (question 1, answer (a)). Colleagues freely: all staff, the teachers of some Classes, the teachers of a subject, or one colleague with a sign-in. Families exactly as a notice of the organiser's reaches them: the same audiences within the same reach (`notice_audiences()`, `notice_audience_label()`), one child included. The invitation names the group and is read each day, unlike a notice, which fixes whom it reached when sent: a child put into the Olympiad group later gets the next class, and a colleague who leaves stops seeing it. Parents invite nobody.

**What each function does.**

| Function | For |
|---|---|
| `add_meeting()` | Sets one up, from a first day of today or later, with 1 to 30 invitations; the form's key adds it once |
| `change_meeting()` | The organiser changes everything at once, until it is over or cancelled; an invitation kept keeps its time, and `changed_at` moves only when the words, link or times change |
| `cancel_meeting()`, `cancel_meeting_day()` | The organiser cancels every day after now, or one day not yet over |
| `answer_meeting()` | "I can't come", or taking it back, for one day it falls on that is not off, not after the organiser's last day and not over; the family counts as one, and the organiser does not answer their own |
| `staff_meetings()` | A member of staff's meetings: those they organise (with whom they invited and who can't come) and those that invite them |
| `parent_meetings()` | A parent's, one row for each child of theirs a meeting invites |
| `meeting_audiences()`, `meeting_reach()` | The form's groups, and "Reaches 12 families" before Add |

Each meeting comes back once, with its days off and the answers, and the screens work out its days, as `lib/my-calendar/times.ts` does for reminders. A holiday does not cancel a class: the screens show the closed day beside it, and the organiser cancels that day. When the organiser leaves, their meetings stop after their last day (`organiser_left_on`). Changing a weekly class's time changes its earlier days on the calendar too; the database keeps one set of times for the whole series. Nothing shows these on the calendar yet: pull request 3 adds the form and draws them.

## The owner's decisions (7 November 2026)

The owner agreed every recommendation of the plan's five questions:

1. **Who invites whom:** a member of staff invites colleagues freely, and families exactly as a notice reaches them, by the groups Rahat records (a Section, a Class, a teaching group, the whole school). An Olympiad batch is an extra-lessons teaching group whose children the admin ticks in. Parents invite nobody. Children have no sign-in, so inviting a child means inviting their parents.
2. **The joining link:** the organiser pastes a Google Meet, Zoom or Teams link; Rahat names the service and shows "Join on Google Meet". Rahat making links itself can come later.
3. **The menu:** one "Calendar" row with two tabs, above.
4. **Answering:** nobody has to answer; an invited person can press "I can't come".
5. **Deadlines:** on the calendar, above.

## Still to come

Pull requests 3 to 7: adding a meeting or class by hand, once or weekly, with a pasted joining link (3), the parent's calendar (4), a bar that says a meeting starts in ten minutes (5), Rahat's tools to read and add to it (6), and the admin ticking the children of an extra-lessons group such as an Olympiad batch (7, a database change).
