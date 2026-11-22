---
purpose: Children's leave as built. A parent tells the school ahead that their child will be away, or on the day itself, and nobody approves it. The records, who tells and takes back, who reads what, the readings taken, and the screens still to build
read_when: Changing student_leaves, tell_child_leave(), give_child_leave_reason(), withdraw_child_leave(), parent_child_leaves(), section_children_on_leave(), my_tests_children_on_leave() or child_leave_i_record(), who reads a child's leave, or building a screen, a register pre-fill or a Rahat bar tool that uses a child's leave
kind: living
verified: 2026-11-22 at a13978d
---
# Children's leave

Sunita Mehta knows on Thursday evening that Aarav will be at his cousin's
wedding from the 20th to the 22nd. Before this, all Rahat let her do was wait:
on the 20th the register marked Aarav absent, she got "Aarav was marked absent
today", and only then could she tell his Class teacher why
([communication](communication.md), "Absence notes"). Children's leave is the
same telling, done ahead of the day: the school holds "Aarav will be away 20 to
22 November (family matter)", his Class teacher reads it, and on each of those
days the register can offer "Approved leave" for him before anyone marks him
absent.

Staff leave is a different thing with its own rules, approvers and days
([leave](leave.md)). A child's leave has none of those.

## The owner's decision

Decision 6 of the leave planning, 17 November 2026: "the parents should be able
to inform the school about a leave through the Rahat app, or even let the
school know on the same day as the leave." So parents inform, the same day is
allowed, and nobody approves.

His answers of 22 November 2026, when the readings below were shown to him:

- Parents report a child's leave through Rahat, as every member of staff
  reports theirs.
- "A child has no responsibility in a school so they have the freedom to come
  back whenever they want to. They can even take the leave the same day and
  give the reason later." But "if they are informing before hand, they need
  to give a reason." So a leave whose first day is today may be told first
  and its reason given later; a leave told ahead carries its reason.
- Rahat sets no limit of its own on how far ahead or how long a leave is. A
  school is strict about a child's attendance only through an attendance rule
  for a Class, set by the school or its board: Classes 10 and 12 need 75% to
  sit the Board exams, and a school may set a rule for other Classes. Those
  rules are their own flow, planned with him after children's leave ([what a
  CBSE school can configure](school-configuration-model.md), F4).
- Before a test, a child is expected not to be away without a credible
  reason. The test's teacher reads the leave with the parent's own words and
  its reason. Whether a child away for a test gets a retest is each school's
  own rule, settled in its onboarding week.

## The readings taken

None of these was asked of the owner; each can be changed by him.

- A leave sits inside one school year the school has set up, since
  attendance is counted by the school year; a leave across two is told as
  two.
- The reasons are the absence notes' four: Unwell, Family matter, Travelling
  and Other, and "Other" needs a few words. Up to 500 characters of the
  teller's own words go with any of them.
- A reason that comes later is given once, by either side, with words of its
  own; it is not changed after.
- The child's Class teacher, the office or the admin can record a leave a
  parent phoned in, so every leave lives in one place.
- Either side takes a leave back: the child's parents, or the Class teacher,
  the office or the admin for a parent who phoned, whoever told it first.
- Before its first day the whole leave is taken back. Once it has begun, only
  the days still to come: the child is back from a day, today at the earliest,
  and the days already gone stay as they were told.
- A parent reads that the school recorded a leave and who did, never the words
  the member of staff wrote, as a parent never reads a register's note.
- Rahat never changes a saved mark by itself. On a leave day the register
  offers "Approved leave" for the teacher to save.
- "Unwell" still offers Approved leave, not Medical leave: a parent's word is
  not a medical note. The teacher can change it.

## The records

Migration `20261122060000_children_leave.sql`; its reverse is
`supabase/reverse/20261122060000_children_leave.sql`.

`student_leaves`: one leave of one child. The first and last day; the reason
(empty only for a leave told on its own first day, until it is given; a table
check refuses a leave told ahead without one) and the teller's words; `source` (`family` when a parent told it, `school`
when the Class teacher, the office or the admin recorded it); who told it
(their sign-in, their guardian or staff row, and their name as it stood that
day) and when; and how it ended early, if it did. `withdrawn_at` marks a leave
taken back whole. When the child came back sooner, `ends_on` is the last day
in fact away, `ends_on_was` keeps the last day first told and `shortened_at`
says when the school was told. `taken_back_source`, `taken_back_by_user_id` and
`taken_back_by_name` say who last did either. A reason given later keeps
when, from which side and by whom (`reason_given_at`, `reason_given_source`,
`reason_given_by_user_id`, `reason_given_by_name`) and the words given with it
(`reason_note`). Nothing is ever deleted, and no role writes the table
directly.

Three functions are the only ways in, and each writes one line to the events
ledger (`student_leave.told`, `student_leave.reason_given`,
`student_leave.withdrawn`, `student_leave.shortened`; the ledger line never
carries anyone's words):

- **`tell_child_leave(school, child, starts, ends, reason, note, key)`**
  returns the leave. The caller is a parent linked to the child (the
  confirmation gate, `is_guardian_of()`), or a member of staff
  `child_leave_i_record()` allows. The leave starts today or later and sits
  inside one school year the school has set up; it needs its reason unless it
  starts today. The child must be on the school's roll for every one of the
  days, and the days must not touch another leave of the child that still
  stands. A second press with the same `key` returns the same leave.
- **`give_child_leave_reason(leave, reason, note)`** gives the reason of a
  leave told without one, from either side, once: a second press with the same
  reason and words changes nothing, and a different one is refused. "Other"
  needs words. A leave taken back whole needs no reason; one that is over may
  still get it.
- **`withdraw_child_leave(leave, back_on)`** takes it back. With no day
  given it takes back as much as it still can: the whole leave when it has not
  begun (or begins today), otherwise today and the days after. With a day, the
  child is back from that day. A second press changes nothing. A leave that is
  not there and one that is not the caller's get the same answer.

The refusals carry hints the screens put into words: `child_leave_not_yours`,
`child_leave_key`, `child_leave_child`, `child_leave_when`,
`child_leave_year`, `child_leave_reason`, `child_leave_note`,
`child_leave_say_why`, `child_leave_not_at_school`, `child_leave_overlap`,
`child_leave_unknown`, `child_leave_over`, `child_leave_back_on`,
`child_leave_reason_given` and `child_leave_taken_back`.

## Who reads what

| Who | What they read |
| --- | --- |
| The child's parents | Their own child's leaves through `parent_child_leaves(child)`: the days, the reason, their family's words, who told the school, who gave a reason that came later, and whether it was taken back. Not the words a member of staff wrote when recording one or giving its reason. |
| The child's Class teacher today | The whole row, for the children placed in her Section today (`children_i_class_teach()`). |
| The principal | Every leave in the school. Someone on the Principal kind in charge of only some Classes reads the leaves of the children placed in those Classes (the access rule of 3 October 2026). |
| The office | Every leave in the school, while they are in the Office department ([departments](departments.md)). |
| The admin | Every leave in the school, and may record or take back one (the owner, 21 November 2026: the admin can see and do anything inside the school). |
| Whoever may open a Section's register on a day | Only which of its children are on leave that day, up to today, through `section_children_on_leave(Section, day)`: the rule of the register itself (whoever sees or takes the Section's attendance, which by default is every teacher, the principal, the office and the counsellor; the admin; and a colleague taking that register as a substitution). Never the reason or the words. |
| A teacher of a teaching group | For each test of the group with a day, from a day asked for on, the children of the group on leave that day, with the leave's days, its reason and the teller's words, through `my_tests_children_on_leave(from)` (the owner, 22 November 2026). Only groups they teach today. |
| Anyone else | Nothing: no other family, no other teacher, and nobody at another school. |

`schools_i_read_child_leaves()` and `children_i_read_leave_of()` are the
table's read rule. `child_leave_i_record(school, child)` tells a screen whether
to offer a member of staff "Record a leave" for a child: the child's Class
teacher today, the office or the admin. The principal reads but does not
record.

## Still to build

Two pull requests, with no further migration:

1. **The parent's side and the school's news.** On the child's page, "Tell the
   school Aarav will be away" with the days, the reason and the words, the
   reason left for later only when the leave starts today; the leave in the
   child's attendance list ("Away 20 to 22 November, told by you"); "Take it
   back" before it begins and "Aarav is back" after; "Give the reason" for a
   leave told without one, and the same in the parent's Waiting for you until
   it is given. For the school: the Class teacher's "For your information" gets
   "Sunita Mehta says Aarav will be away 20 to 22 November", and the reason
   when it comes later; the teacher of a test the leave falls on gets "Aarav
   will be away for your Unit test 3 on 25 November" with the reason and the
   words; Your Class shows "Away today: Aarav (family matter)"; and the Class
   teacher or the office records a leave a parent phoned in from the child's
   page.
2. **The register and the Rahat bar.** The register offers "Approved leave" on
   a leave day for the teacher to save, and the spoken register does the same.
   When a parent tells the school on the day itself and the register has
   already marked the child absent, the Class teacher sees "Change today's
   mark to Approved leave" beside the note while the register can still
   change. The bar answers "Who is away in 3-A today?" for staff and "Did the
   school get my note about Aarav?" for a parent.
