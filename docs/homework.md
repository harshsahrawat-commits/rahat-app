---
purpose: Homework as built. A teacher sets a class homework with the day it is due and up to five worksheets or photos, and every family of the class has one notification for it and reads it on their child's page. Once it is due the teacher can mark who did not do it. Where the school chooses it, a family can also hand the finished work in as photos or a PDF. The tables and functions, who sets, changes, deletes, marks, hands in and reads what, how long it shows, the screens, and what is not built
read_when: Changing the homework, homework_files, homework_not_done, homework_handed_in or homework_handed_in_files tables, the homework_hand_in setting, hand_in_homework(), set_homework(), change_homework(), delete_homework(), mark_homework_not_done(), homework_class(), groups_i_set_homework(), parent_child_homework(), child_homework(), homework_file(), who sets or reads homework, a homework notification or Clear all, the Homework page or its side-menu row, the Homework part of a child's page or of Your Class, or the homework endpoints
kind: living
verified: 2026-12-22 at b90bc54
---
# Homework

On Monday Mrs Rao (teacher; teaches Hindi in 4-A and 4-B) sets "Write page 12
again" for both classes, due on Thursday, with a photo of the page. Aarav's
mother has a notification that evening, reads it on Aarav's page, under
Homework, and opens the photo. On Thursday Mrs Rao taps "Not done" beside Dev
(4-A), and only Dev's family reads that. A child has no sign-in of his own, so
his family reads it for him.

**Paper and Rahat go together** (the owner, 22 December 2026): the teacher
still hands the sheet over in class, and also adds it here, so the family has
it even if the child loses the paper. How the finished work comes back is each
school's choice, "In class" or "Online too"
([Handing it in](#handing-it-in)).

The owner asked for it on 22 December 2026 ("build transport and homework
now"; trips come later). "Class" on these screens is the word a teacher uses
for 4-A, as in Marks; in the database it is a teaching group, so "Hindi, 4-A"
and "French, 7-A and 7-B" are each one.

## The rules

The database holds every one of them (`20261223110000_homework.sql`, and
`20261224180000_homework_handed_in_online.sql` for handing it in); the screens say the same thing earlier and in words.

| Rule | Where |
|---|---|
| **Who sets it:** the class's own teachers today, and whoever takes one of its lessons today as the substitute. Not the principal, and not the admin unless they teach the class. | `groups_i_set_homework()` |
| **Each class gets its own copy.** One press sets it for up to 20 classes, for all of them or none; a day can then be moved for 4-B alone. A repeated press sets it once (`request_key`). | `set_homework()` |
| **The words** are 1 to 2,000 characters. | `homework_body_check`, `lib/homework/rules.ts` |
| **The due day** is a school day after today, inside the class's year, that the school's calendar has open for that Class. A changed piece may keep the day it has. | `homework_due_day_open()`; the screen's copy is `lib/homework/due-days.ts` |
| **A class with no children** is refused, since no family would read it. | `set_homework()` |
| **Who changes or deletes it:** any teacher of the class today, its substitute today, and the admin. So homework stays with the class when a teacher leaves, and the next teacher takes it over. | `homework_to_change()` |
| **A change is marked** ("Changed on 5 January"), and families read the new words at once. | `changed_at` |
| **Delete asks first,** then takes the piece off every page. Its row stays, read by nobody signed in. | `delete_homework()` |
| **"Not done"** is the teacher's own tap beside a child, from the due day on, by whoever could change the piece. Rahat never marks a child by itself. A second tap takes it back. Moving the due day to a later one takes every mark off, since the homework is no longer due. | `mark_homework_not_done()` |
| **Worksheets and photos:** up to five, each a PDF, JPEG or PNG of up to 10 MB, uploaded by the person who puts it on. | `homework_keep_files()`, `lib/documents/signing/family-file-rules.ts` |

## Who reads it

| Reader | What |
|---|---|
| The child's confirmed family | What was set for the classes the child is in, never a neighbour class's. A child who joined on Wednesday sees what is due from then on, not what was due before; one who left keeps what was due up to the last day (`homework_for_child()`, through `parent_child_homework()`). |
| The class's teachers, and its substitute today | Every piece of the class. |
| The Class teacher, the head of the subject, the examination in-charge, the principal, the office and the admin | The same classes whose published marks they see (`groups_i_see_published()`), on a child's page and, for the Class teacher, in Your Class. |

**A "Not done" mark** is read by that child's own family and by the staff who
read the child's homework, never by another family. The teacher reads the
whole class beside the piece (`homework_class()`).

**What a family handed in** is read by the same people: that child's own
family, the staff who read the child's homework, and, for the whole class
beside the piece, whoever may change it.

There is no list of homework teacher by teacher for the principal or the
admin: Rahat never watches a teacher's work item by item. They meet homework on
a child's own page.

A list shows what is due today and later first, the soonest day at the top,
then "Past", folded, for 30 days (`HOMEWORK_PAST_DAYS`). `lib/homework/by-day.ts`
orders it and `components/homework/HomeworkList.tsx` draws it, the same
everywhere.

## The notifications

A family has one notification for each piece of homework, for each child (the
owner, 22 December 2026), in the bell and under "Waiting for you"
(`lib/waiting/homework-items.ts`). It names the subject, the child and the due
day, and opens the child's page at Homework.

- **It is cleared, never answered.** The button says "Clear", and nothing asks
  the family to say they have read it. "Clear all" clears every one at once
  (`lib/waiting/clear-all.ts`), and leaves out whatever needs an answer and
  today's absence. Clearing takes the notification away and nothing else: the
  homework stays on the child's page.
- **It goes by itself** once the due day is over, the piece is deleted, or the
  family has handed it in through Rahat.
- **A changed piece does not come back** as a second notification; the child's
  page says when it was changed.

## Handing it in

Every school starts on **"In class"**: finished homework comes back on paper.
The admin can choose **"Online too"** in School set-up, Settings, under
Homework (`homework_hand_in`). It is never online only, and either way the
family has the homework itself in Rahat (the owner, 22 December 2026).

On Wednesday Aarav's mother photographs his page and presses "Hand in" under
the piece on his page. Mrs Rao opens the piece and reads "Handed in on 6
January" beside Aarav, with the photo to open. Dev hands his in on paper.

- **Who and when:** the child's confirmed family, for a piece on the child's
  page, so up to 30 days after its due day, until the child has left the
  school (`hand_in_homework()`).
- **What:** one to five photos (JPEG or PNG) or PDFs of up to 10 MB each,
  uploaded by the parent handing it in.
- **Handing in again** ("Change") puts the new list in place of the old one,
  and the page says "Changed on 7 January".
- **A "Not done" mark comes off,** since there is new work to look at; the
  teacher can put it back.
- **Nobody is ever called missing.** Rahat cannot know what came back on
  paper, so no screen or function lists who has not handed in.
- **The teacher is not told of each one.** They find them beside the names, also
  before the due day.
- **A school that goes back to "In class"** keeps what was handed in, readable
  as before; families only stop handing in.

## The screens

| Screen | For | File |
|---|---|---|
| Homework, a row of the side menu | Whoever sets some class homework today | `app/[school]/homework/page.tsx` |
| Change homework, with the class's children, "Not done" beside each and what was handed in under the name | A teacher of the class, its substitute today, the admin | `app/[school]/homework/[homeworkId]/page.tsx` |
| Homework, on a child's page | The readers above, once there is some | `app/[school]/students/[studentId]/page.tsx` |
| Homework, in Your Class | The Class teacher | `app/[school]/your-class/page.tsx` |
| Homework, on the family's page of the child, with "Hand in" under each piece where the school takes it online too | The family | `app/parent/HomeworkSection.tsx`, `app/parent/HandIn.tsx` |
| Homework, in School set-up, Settings: "In class" or "Online too" | The admin | `app/[school]/admin/settings/SettingsManager.tsx` |

The family's page reads `GET /api/parent/children/[studentId]/homework`
(`lib/parent/homework.ts` is its contract), so the phone apps can use the same
endpoint.

## The files

`homework_files` holds what is on a piece now, with its name and place, and
keeps the row of one taken off (`removed_at`). A worksheet goes on in two
steps: `homeworkFileLink()` gives the browser a one-time link into the
teacher's own upload folder, and `keepHomeworkFile()` then reads the stored
bytes, checks they are the PDF or photo they claim to be, and records them. It
reaches a family only when the form is saved with it.

It opens in the browser through `/api/homework/files/[fileId]` for staff and
`/api/parent/children/[studentId]/homework/files/[fileId]` for a family. Both
ask `homework_file()` as the person and fetch the bytes only once it answers
(`lib/homework/serve-file.ts`).

A family's photo or PDF of finished work takes the same two steps
(`lib/homework/hand-in.ts`, with the upload a notice's asked-for file uses,
`lib/documents/signing/family-files.ts`): `POST …/hand-in/files/link`, then
`…/hand-in/files`, and `…/hand-in` gives the whole list to the teacher. A photo
is made smaller in the browser first, which also leaves out the place it was
taken. It opens through `/api/homework/handed-in/[fileId]` for staff and
`/api/parent/children/[studentId]/homework/handed-in/[fileId]` for the family,
both asking `homework_handed_in_file()`.

The clock erases an upload no piece has used, 30 days after it arrived, and a
worksheet's or a handed-in file's bytes 30 days after it was taken off or
replaced, or its piece was deleted
(`documents_file_in_use()`), as it does the Workspace's uploads.

## What is not built

- Marks or comments on finished homework in Rahat, or a list of who has not
  handed in.
- Asking Rahat about homework in the bar, beyond opening the page ("open
  homework").
- A stop for Classes 1 and 2, for which the national School Bag Policy 2020
  asks schools to give no homework: which Classes set it is the school's own
  rule, and Rahat does not enforce it.
