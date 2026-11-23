---
purpose: What My calendar is as built, each person's own week and month inside Rahat beside the School calendar, where each thing on it comes from, and the owner's decisions and open questions
read_when: Changing the staff or parent Calendar page, anything My calendar shows (reminders, promises, scheduled tasks, deadlines, school days, meetings and classes, a teacher's lessons and covers, the person's own leave), I can't come, or the bar of a meeting starting soon
kind: living
verified: 2026-11-23 at 51c8ade
---
# My calendar

Every person gets a calendar of their own inside Rahat, not a link to Google Calendar, because most teachers and parents are not at home in such tools (the owner, 6 November 2026). It shows a week or a month with the school days, the person's reminders, their promises with a date, the tasks Rahat runs for them, their deadlines, their online meetings and classes with a joining link, a teacher's lessons and the lessons they cover, and their own approved leave.

## Where it is

The side menu's row is **Calendar** (it was "School calendar"), with two tabs: **My calendar**, which opens first, and **School calendar**, the whole school's year as before (`app/[school]/calendar/`). The owner chose this over a row of its own (question 3, answer (a), 7 November 2026), which needs no database change.

The address carries the tab (`?tab=school`), the view (`?view=month`, a week otherwise) and the day (`?on=2026-11-12`, today otherwise). A link that names a session (`?session=`) opens the School calendar, since its session pills, shared with School set-up, add only the session. Links that mean the whole school's calendar open its tab: the calendar news in "For your information" and a Section's "Coming up".

## What is on it (staff)

Everything here comes from what Rahat already keeps (`lib/my-calendar/build.ts`, read in `app/[school]/calendar/my-calendar-reads.ts`), and meetings and classes from their own tables (below).

| What | From | Where on the calendar |
|---|---|---|
| A day the whole school is closed | The school calendar (`lib/calendar/days.ts`) | Shaded; across the top its reason ("Diwali break", "Second Saturday"), never for a plain Sunday |
| An exam week, a PTM, an event, a holiday or working day of only some Classes | The school calendar | Across the top; the card gives the dates, the Classes and an exam week's "Marks due by" |
| A reminder | `rahat_reminders`, the person's own | At each time it goes off: its next time, and a repeating one's later times by `rahat_reminder_next()`'s rule (`lib/my-calendar/times.ts`). A repeating one's past times are not shown, because the database keeps only the next. A finished one-off shows as done |
| A promise with a date | "Waiting for you" (`lib/waiting/promise-items.ts`) | Across the top of its date, until Done |
| A task Rahat runs | `rahat_scheduled_tasks`, the person's own | At each run by `nextRun()` (`lib/agent/schedule.ts`): its days when the school is open, at its time or when the quiet hours end, from the day it was made. It shows when Rahat runs it, not whether a run happened |
| A deadline | "Waiting for you": a notice sent to the person with a due date, and "Enter marks" for a test of theirs | Across the top of its date: the owner's question 5, answer (a), 7 November 2026 (`DEADLINES_ON_CALENDAR`) |
| A meeting or class | `staff_meetings()`: those the person set up and those that invite them | At its time on each day it falls on (`lib/my-calendar/meetings.ts`), first among the timed items after lessons, with "4 pm to 5 pm" and a coloured edge; a day cancelled stays, dashed and struck through, "4 pm, cancelled". On a day the school is closed it still shows: a holiday does not cancel a class |
| Their own leave | Their approved leave, a sick day's included (`readMyLeaveSpans()` in `app/[school]/leave/read.ts`; `docs/leave.md`, "What leave changes elsewhere"); none for the admin, who takes no leave | Across the top of each day they are away that the school is open, after the School calendar's own day, up to the day before they came back if they did early: "On leave" ("On leave, first half", "On leave, some periods") and its kind, which is theirs to see; in the month, "On leave: Casual leave". Its card opens the Leave page |
| A lesson, and a lesson they take as a substitute | The timetable: their lessons, the substitutions that stand and their own absences (`readMyLessons()`, `lib/timetable/my-lessons.ts`; `docs/timetable.md`, "A teacher's own week") | At its period's bell time, first among the timed items: "8:40 am, Period 2" in plain white; one they are away for dashed, "you're away", with who takes it ("Ms Rao substitutes"); one they take as a substitute with a coloured edge, "substitution", and whose it is ("For Mrs Sharma"). The month shows only the substitutions and the lessons they are away for |

The week runs Monday to Sunday: a row "All day", then the hours from 7 am to 6 pm, wider when something falls outside them. The month shows whole weeks, the days of the months beside it with their month ("26 Oct"), up to three items a day in up to two lines each, the whole name on hover, and "2 more", which opens that week. Pressing an item opens a card over the calendar, never a new page: a reminder showing now has "In an hour" and Done, as in the bar; a promise has Done; a deadline its own button; a task and a reminder still to come lead to their lists in Your chats, and a repeating reminder says how often ("Every day at 8 am."). A lesson's card gives its period and times, its room, and whose it is: theirs (away, and who covers it, or that nobody does yet) or a colleague's they cover, teaching it or sitting with the class. A meeting's card says how often ("Every Saturday until Saturday, 27 March 2027"), the room, who set it up (or, for the person's own, whom it invites), its note, the closed day beside it, and **Join on Google Meet** (Zoom, Microsoft Teams, or plain **Join** for another link), which opens the link in a new tab. Done redraws the page, so the calendar, the bell and the bar change together.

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

Each meeting comes back once, with its days off and the answers, and the screens work out its days, as `lib/my-calendar/times.ts` does for reminders. A holiday does not cancel a class: the screens show the closed day beside it, and the organiser cancels that day. When the admin closes a day after the meeting was set up, the organiser also gets a card from Rahat in "Waiting for you", "Cancel Olympiad Maths class on Saturday 28 November?", with Cancel that day and Keep it ([the re-check](recheck.md#everything-else-dated)). When the organiser leaves, their meetings stop after their last day (`organiser_left_on`). Changing a weekly class's time changes its earlier days on the calendar too; the database keeps one set of times for the whole series.

## Adding to it by hand (pull request 3)

**+ New**, first in My calendar's toolbar, offers **Meeting or class** and **Reminder** (`app/[school]/calendar/NewButton.tsx`).

- **Meeting or class** opens its own page, `/[school]/calendar/meeting/new`, on the day the calendar showed (today, if that has passed). Every member of staff may set one up. The form (`app/[school]/calendar/meeting/MeetingForm.tsx`, its rules in `lib/my-calendar/meeting-form.ts`) asks the name, the day, the start, how long (30, 45, 60 or 90 minutes, or 5 to 480 typed), once or every week on chosen days until a last day (the session's end unless changed), the pasted joining link or a room, and a note. As the link is typed it names the service ("A Google Meet link. Everyone invited sees \"Join on Google Meet\"."); an address typed without `https://` gets it. A day the school is closed is named beside the day, and the meeting is still held then. **Who is invited**: colleagues found by name (those who sign in), all staff, the teachers of a Class or a subject, and families exactly as the person may send them a notice (`meeting_audiences()`), one child found as Write a notice finds one. Before Add the form says whom it reaches ("Reaches 12 families and 1 colleague.", through `GET /api/meetings/reach` and `meeting_reach()`), and the button says it again ("Add and invite 12 families and 1 colleague"). Adding goes through `addMeeting` (`app/actions/meetings.ts`) and `add_meeting()`, and opens the calendar on its first day.
- **Change**, in the card of the person's own meeting, opens `/[school]/calendar/meeting/<id>` with the same form filled in; only the one who set it up reaches it, and a meeting cancelled or over says so instead. **Cancel this day only** (a weekly one) and **Cancel all of it** (**Cancel it** for a one-off) are in the card, each asked again there before it is done.
- **Reminder** opens a small form over the calendar: what to be reminded of, the day, the time (8:00 am unless changed, as a reminder Rahat sets) and once, every day, every week or every month (`app/actions/reminders.ts`, through `rahat_set_reminder()`, which refuses a time already past). It shows on the calendar at once.

**For your information** tells those a colleague's meeting invites (`lib/waiting/meeting-items.ts`): "Mr Rao invited you: Staff meeting, Thursday, 19 November 2026, 4 pm" (or "every Saturday at 4 pm"), "Mr Rao changed Staff meeting: now …" when the words or times change after the invitation (not within its first minute), "Mr Rao cancelled Staff meeting", and "Olympiad Maths class on Saturday, 14 November 2026 is cancelled". Each opens My calendar on the day and stays 30 days or until cleared; the person's own meetings, and news of a meeting already over, make none. The parent's side is below.

## The parent's calendar (pull request 4)

A parent's side menu row is **Calendar** too (it was "School calendar"), with the same two tabs: **My calendar**, which opens first, and **School calendar**, their children's Classes' year as before (`app/parent/(family)/calendar/page.tsx`, `?tab=school`). Links that mean the school's year open that tab: the calendar news in "For your information" and Rahat's answer about the calendar (`SCHOOL_CALENDAR_PATH`).

My calendar is **one calendar for the whole family**, not one per child, drawn by the same week and month grid as the staff side (`components/app/CalendarGrid.tsx`), from `GET /api/parent/my-calendar?view=&on=`, which the page reads in the browser like the parent's other pages (`app/parent/FamilyMyCalendar.tsx`; the days are worked out in `lib/my-calendar/family.ts`).

| What | From | Where on the calendar |
|---|---|---|
| A day off, an exam week, a PTM or an event of a child's Class | `parent_child_calendar()`, each child's own (`lib/calendar/parent.ts`) | Across the top. A day is shaded only when the school is closed for every child; with two children, each item names whose it is, and a day both share is one item ("Diwali break, For Aarav Sharma and Riya Sharma"; "Second Saturday, For Aarav Sharma" when only Aarav's Class has it off) |
| A notice that still needs the family, with a due date | `parent_notices()`, as "Waiting for you" lists it (`lib/notices/parent-items.ts`) | Across the top of its due date, after the day's school items, until a parent presses Done; its card opens the notice |
| A meeting or class a member of staff invited a child to | `parent_meetings()`, folded into one item for all the children it invites | At its time, as on the staff side ("4 pm to 5 pm", the coloured edge, a cancelled day dashed and struck through), always naming the children ("For Aarav Sharma") |

A meeting's card says how often, the room, who set it up, which children are invited, its note, the reason the school is closed that day (only when it is closed for every child), and **Join on Google Meet** (or Zoom, Microsoft Teams, or plain **Join**), until it is over. Below, one button for each child invited: **Aarav Sharma can't come** for that day, and once pressed, "You said Aarav Sharma can't come this day." with **Aarav Sharma can come after all** (`app/parent/FamilyEntryButton.tsx`, through `POST /api/parent/meetings/<id>/answer` and `answer_meeting()`). The family counts as one: either parent's answer is the family's. A day cancelled, or a meeting over, has nothing to answer. The organiser sees the answer (below).

**For your information** on the parent's Home and on each invited child's page tells the family as it tells staff (`familyMeetingInfoItems()` in `lib/waiting/meeting-items.ts`): "Mrs Sharma invited Aarav Sharma and Riya Sharma: Olympiad Maths class, every Saturday at 4 pm", with "For Aarav Sharma and Riya Sharma" and **See it on your calendar**, which opens My calendar on its next day; then "Mrs Sharma changed …", "… on Saturday, 21 November 2026 is cancelled" and "Mrs Sharma cancelled …", each for 30 days or until cleared. Brothers and sisters invited to the same class get one item, not one each.

## Who can't come (pull request 5, part 1)

Nobody has to answer an invitation (question 4, answer (a)), but anyone invited can say they can't come to one day.

- **A member of staff** a colleague's meeting invites has **I can't come** in its card, for the day the card is open on; once pressed, "You said you can't come this day. Mr Rao can see it." with **I can come after all** (`app/[school]/calendar/MeetingAnswer.tsx`, through `answerMeeting` in `app/actions/meetings.ts` and `answer_meeting()`). The page's data is then read again in place (`router.refresh()`), so the card stays open and shows the answer, and the bar of a meeting starting soon changes with it (#661). Not on a day cancelled or over. A family answers from the parent's calendar, above; there too the bar of a meeting starting soon, and Waiting for you, are read again at once (`reread()` in `app/parent/ParentLists.tsx`), not at the next page load (#661).
- **The organiser** sees who can't come on each day's card ("Aarav Sharma can't come this day.", or "2 can't come this day: Aarav Sharma and Sunita Rao."), and "2 can't come" under the meeting in the week. A family's answer shows the child's name. This comes from `staff_meetings()`'s `cant_come`, which only the organiser receives.
- **For your information** tells the organiser, one item a day still ahead and held: "Aarav Sharma can't come to Olympiad Maths class on Saturday, 14 November 2026", or "2 can't come to …: Aarav Sharma and Sunita Rao", opening My calendar on that day (`lib/waiting/meeting-items.ts`). Someone else answering brings a cleared item back as new; an answer taken back leaves the others.

Two small fixes from the browser check (#656): in the New meeting or class form, a weekly class's ticked day follows its first day when that was the only day ticked (`daysAfterMove()` in `lib/my-calendar/meeting-form.ts`), and setting a reminder by hand opens the calendar on the reminder's day, so it is on screen even when that is another week.

## Starting soon (pull request 5, part 2)

**The bar.** From ten minutes before a meeting or class until it ends, a bar across the top of every page says "Olympiad Maths class starts in 8 minutes", then "Olympiad Maths class has started, until 5 pm", with the times, the room, whose it is on the parent side, **Hide** and **Join on Google Meet** (Zoom, Microsoft Teams, or **Join**), which opens the link in a new tab (`components/app/MeetingSoonBar.tsx`). It sits above the reminders' bar and stays at the top as the page scrolls. Staff see their own meetings and those that invite them, read in the school layout (`app/[school]/meeting-slots.ts`); parents see those that invite a child, from the lists the parent's pages already read (`GET /api/parent/waiting`, `app/parent/ParentMeetingSoonBar.tsx`). A day cancelled, or one the person said they can't come to (for a family, every child invited), never shows. The minutes count on the person's computer but from the server's clock at the read, so a clock set wrong never decides when it shows; the bar looks again every fifteen seconds while a meeting is still to end today. **Hide** takes that meeting off the bar for the rest of the visit, in that browser tab only.

**Waiting for you.** Today's meetings also sit in "Waiting for you" and the bell from the start of the day until each ends, as a reminder does: its name, "Today, 4 pm to 5 pm" (", in Room 12"; " · For Riya Sharma" for a family), due today, with **See it on your calendar** (`lib/my-calendar/soon.ts`). Nothing to clear: each leaves when it ends.

## The owner's decisions (7 November 2026)

The owner agreed every recommendation of the plan's five questions:

1. **Who invites whom:** a member of staff invites colleagues freely, and families exactly as a notice reaches them, by the groups Rahat records (a Section, a Class, a teaching group, the whole school). An Olympiad batch is an extra-lessons teaching group whose children the admin ticks in. Parents invite nobody. Children have no sign-in, so inviting a child means inviting their parents.
2. **The joining link:** the organiser pastes a Google Meet, Zoom or Teams link; Rahat names the service and shows "Join on Google Meet". Rahat making links itself can come later.
3. **The menu:** one "Calendar" row with two tabs, above.
4. **Answering:** nobody has to answer; an invited person can press "I can't come".
5. **Deadlines:** on the calendar, above.

## From the Rahat bar (pull request 6)

Rahat reads My calendar and adds to it through three tools (`lib/agent/tools/my-calendar.ts`). Each card goes through the same server action as the page's own buttons, under the person's own sign-in, so the database decides exactly as for the form (`docs/rahat-bar.md`, section 4).

- **Reading it.** "What's on my calendar this week?" reads up to 31 days (`my_calendar`), worked out as the page works them out (`myCalendarDays()`): each day's school item and whether the school is closed, then the person's reminders, promises with a date, scheduled tasks, deadlines (a notice to send, a test to mark) and meetings, their own and those that invite them, a cancelled day said so, and a teacher's lessons and covers: every lesson over a week or less, and over longer only the covers and the lessons they are away for, as the month shows them. Its button opens My calendar on the first day, in the month view over more than a week.
- **Add to calendar.** "Set up an Olympiad Maths class for 4-A's parents every Saturday at 4 pm, link meet.google.com/abc-defg-hij" proposes a card (`add_to_calendar`; `lib/agent/changes/meetings.ts`) and adds nothing until Approve. The card reads the name, when and how often ("Every Saturday, 4 pm to 5 pm, from Saturday, 14 November 2026 until Saturday, 27 March 2027"), "Join on Google Meet: https://meet.google.com/abc-defg-hij" or "In Room 12" (or "No joining link or room yet. Edit to add one."), the note, "Invites Parents of 4-A and Rakesh Rao: reaches 12 families and 1 colleague", and how many of those families have no parent on Rahat yet. Rahat finds the invited as the form does: colleagues by name, all staff, the teachers of a Class or a subject, families exactly as the person's notices reach them (`meeting_audiences()`), and one child only for someone who may send notices to parents; how many it reaches is `meeting_reach()`'s. With no length named it lasts an hour, and a weekly one with no last day runs to the session's end. A day that has passed, or a one-off's time already past, is refused in words, a time Rahat cannot read is asked again, and invitations that reach nobody propose no card. When some of its days fall when the school is closed, or at the time of another of the person's meetings, the card says so (they are still held); those lines go once Edit moves the day or the time. Edit changes the name, first day, start, length, days of the week, last day, link, room and note; who is invited is asked of Rahat again, or set on the form. Approve says it again ("Add and invite 12 families and 1 colleague") and adds it through `addMeeting`, keyed by the card, so a second press adds nothing more, and `add_meeting()` records the card it came from. Everyone invited sees it at once, so the card says before the tap that it cannot be undone, and that it can be cancelled later.
- **Cancel a meeting.** "Cancel Saturday's Olympiad class" finds the person's own meeting by its name (`cancel_meeting`): one day of a weekly one, or every day still to come (a one-off has only that). The card reads "Only Saturday, 14 November 2026, 4 pm to 5 pm" or "Every day still to come: every Saturday until Saturday, 27 March 2027, 4 pm to 5 pm", and "Everyone invited is told in For your information"; Approve ("Cancel this day", "Cancel all of it") goes through `cancelMeeting`, as the card's own buttons, and cannot be undone. Only the one who set a meeting up can cancel it: asked about a colleague's, Rahat says so and names the button to press instead, "I can't come" on it in My calendar, which the organiser sees (#664). A day the meeting is not held, already cancelled or over is said so.
- **A parent.** Rahat's answer about the calendar (`family_calendar`) also lists the family's meetings and classes on the days asked, from `parent_meetings()`: the times, which children, who set it up, how often, the room or Join, and whether the day is cancelled or the family said a child can't come, with a button to their My calendar. When the school has not set up its calendar for those dates, the read says so in the School calendar page's words (nothing is on it, and every day but Sunday counts as a school day), rather than as a gap (#664).

The race's bank asks three of these (`lib/agent/task-bank.ts`, `mycalendar-1` to `-3`, one in Hinglish), the wording set asks a colleague's meeting to be cancelled and a parent's two weeks (`lib/agent/wording-bank.ts`, `wording-12` and `-13`; `docs/rahat-bar.md`, section 9), and the rewind run proposes both cards and checks their Undo is refused (`lib/agent/rewind-cases.ts`).

## The children of an extra-lessons group (pull request 7)

An Olympiad batch or a remedial class is a teaching group the admin makes in School set-up › Who teaches what, from the Sections of one Class; the admin then ticks its children there (**Choose children**, with **All of 9-A** for a whole Section, then **Save children**), or asks Rahat ("Put Aarav Sharma and Diya Test in the Maths Olympiad"), which proposes a card that names who joins and who leaves (`change_teaching_group` with `children`; card `set_group_children`). Either way `set_group_children()` makes the group's memberships match the ticks from today (migration `20261109120000`; [school-architecture.md](school-architecture.md#the-children-of-a-group-the-admin-made) has the rules). A meeting or notice sent to the group then reaches those children's families, read each day, so a child ticked in later gets the next class and one ticked out stops seeing it. A group with no children ticked still reaches nobody: asked to invite only such a group, Rahat says so and proposes no card.

## Still to come

My calendar's seven pull requests are built. A teacher's lessons came with the timetable (`docs/timetable.md`, "A teacher's own week"); the Rahat bar's calendar read lists them too ([From the Rahat bar](#from-the-rahat-bar-pull-request-6)). Later, as the owner's plan keeps them: parent-teacher meeting slots, phone notifications (with the iOS and Android apps), Rahat making the joining link itself, and Yes, Maybe or No answers.
