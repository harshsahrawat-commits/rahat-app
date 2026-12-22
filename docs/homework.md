---
purpose: Homework as built. A teacher sets a class homework with the day it is due and up to five worksheets or photos, and every family of the class reads it on their child's page. The tables and functions, who sets, changes, deletes and reads what, how long it shows, the screens, and what is not built
read_when: Changing the homework or homework_files tables, set_homework(), change_homework(), delete_homework(), groups_i_set_homework(), parent_child_homework(), child_homework(), homework_file(), who sets or reads homework, the Homework page or its side-menu row, the Homework part of a child's page or of Your Class, or the homework endpoints
kind: living
verified: 2026-12-22 at 0326f11
---
# Homework

On Monday Mrs Rao (teacher; teaches Hindi in 4-A and 4-B) sets "Write page 12
again" for both classes, due on Thursday, with a photo of the page. Aarav's
mother reads it that evening on Aarav's page, under Homework, and opens the
photo. A child has no sign-in of his own, so his family reads it for him.

The owner asked for it on 22 December 2026 ("build transport and homework
now"; trips come later). "Class" on these screens is the word a teacher uses
for 4-A, as in Marks; in the database it is a teaching group, so "Hindi, 4-A"
and "French, 7-A and 7-B" are each one.

## The rules

The database holds every one of them (`20261223110000_homework.sql`); the
screens say the same thing earlier and in words.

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
| **Worksheets and photos:** up to five, each a PDF, JPEG or PNG of up to 10 MB, uploaded by the person who puts it on. | `homework_keep_files()`, `lib/documents/signing/family-file-rules.ts` |

## Who reads it

| Reader | What |
|---|---|
| The child's confirmed family | What was set for the classes the child is in, never a neighbour class's. A child who joined on Wednesday sees what is due from then on, not what was due before; one who left keeps what was due up to the last day (`homework_for_child()`, through `parent_child_homework()`). |
| The class's teachers, and its substitute today | Every piece of the class. |
| The Class teacher, the head of the subject, the examination in-charge, the principal, the office and the admin | The same classes whose published marks they see (`groups_i_see_published()`), on a child's page and, for the Class teacher, in Your Class. |

There is no list of homework teacher by teacher for the principal or the
admin: Rahat never watches a teacher's work item by item. They meet homework on
a child's own page.

A list shows what is due today and later first, the soonest day at the top,
then "Past", folded, for 30 days (`HOMEWORK_PAST_DAYS`). `lib/homework/by-day.ts`
orders it and `components/homework/HomeworkList.tsx` draws it, the same
everywhere.

## The screens

| Screen | For | File |
|---|---|---|
| Homework, a row of the side menu | Whoever sets some class homework today | `app/[school]/homework/page.tsx` |
| Change homework | A teacher of the class, its substitute today, the admin | `app/[school]/homework/[homeworkId]/page.tsx` |
| Homework, on a child's page | The readers above, once there is some | `app/[school]/students/[studentId]/page.tsx` |
| Homework, in Your Class | The Class teacher | `app/[school]/your-class/page.tsx` |
| Homework, on the family's page of the child | The family | `app/parent/HomeworkSection.tsx` |

The family's page reads `GET /api/parent/children/[studentId]/homework`
(`lib/parent/homework.ts` is its contract), so the phone apps can use the same
endpoint.

## The worksheets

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

The clock erases an upload no piece has used, 30 days after it arrived, and a
worksheet's bytes 30 days after it was taken off or its piece was deleted
(`documents_file_in_use()`), as it does the Workspace's uploads.

## What is not built

- Handing homework in, marking it, or noting who did not do it.
- Telling a family about new homework: it waits on the child's page.
- Asking Rahat about homework in the bar, beyond opening the page ("open
  homework").
- A stop for Classes 1 and 2, for which the national School Bag Policy 2020
  asks schools to give no homework: which Classes set it is the school's own
  rule, and Rahat does not enforce it.
