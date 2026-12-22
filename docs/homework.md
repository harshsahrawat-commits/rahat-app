---
purpose: Homework as built so far, which is its database part. A teacher sets a class homework with the day it is due and up to five worksheets or photos, and the class's families read it. Once it is due the teacher can mark who did not do it. The tables and functions, who sets, changes, deletes, marks and reads what, how long it shows, and what is still to come
read_when: Changing the homework, homework_files or homework_not_done tables, set_homework(), change_homework(), delete_homework(), mark_homework_not_done(), homework_class(), groups_i_set_homework(), parent_child_homework(), child_homework(), homework_file(), or who sets or reads homework
kind: living
verified: 2026-12-26 at a0588361
---
# Homework

On Monday Mrs Rao (teacher; teaches Hindi in 4-A and 4-B) sets "Write page 12
again" for both classes, due on Thursday, with a photo of the page. Aarav's
mother reads it on Aarav's page, under Homework, and opens the photo. On
Thursday Mrs Rao taps "Not done" beside Dev (4-A), and only Dev's family reads
that. A child has no sign-in of his own, so his family reads it for him.

**This is the database part; the screens follow it** ([What is still to
come](#what-is-still-to-come)).

**Paper and Rahat go together** (the owner, 22 December 2026): the teacher
still hands the sheet over in class, and also adds it here, so the family has
it even if the child loses the paper.

The owner asked for it on 22 December 2026 ("build transport and homework
now"; trips come later). "Class" on these screens is the word a teacher uses
for 4-A, as in Marks; in the database it is a teaching group, so "Hindi, 4-A"
and "French, 7-A and 7-B" are each one.

## The rules

The database holds every one of them (`20261223110000_homework.sql`).

| Rule | Where |
|---|---|
| **Who sets it:** the class's own teachers today, and whoever takes one of its lessons today as the substitute. Not the principal, and not the admin unless they teach the class. | `groups_i_set_homework()` |
| **Each class gets its own copy.** One press sets it for up to 20 classes, for all of them or none; a day can then be moved for 4-B alone. A repeated press sets it once (`request_key`). | `set_homework()` |
| **The words** are 1 to 2,000 characters; spaces and blank lines alone are none. | `homework_body_check` |
| **The due day** is a school day after today, inside the class's year, that the school's calendar has open for that Class. A changed piece may keep the day it has. | `homework_due_day_open()` |
| **A class with no children on the due day** is refused, since no family would read it: also a class the admin closed today, whose children are in it until tonight. A piece's day can't move past them either. | `homework_has_children()` |
| **Who changes or deletes it:** any teacher of the class today, its substitute today, and the admin. So homework stays with the class when a teacher leaves, and the next teacher takes it over. | `homework_to_change()` |
| **A change is marked,** and families read the new words at once. The worksheets stay as they are unless the change names a new list of them; an empty list takes them all off. | `change_homework()` |
| **Delete** takes the piece off every page. Its row stays, read by nobody signed in. | `delete_homework()` |
| **"Not done"** is the teacher's own tap beside a child, from the due day on, by whoever could change the piece. Rahat never marks a child by itself. A second tap takes it back. Moving the due day to a later one takes every mark off, since the homework is no longer due. | `mark_homework_not_done()` |
| **Worksheets and photos:** up to five, each a PDF, JPEG or PNG of up to 10 MB, uploaded by the person who puts it on, so never a document Rahat printed. | `homework_keep_files()` |

## Who reads it

| Reader | What |
|---|---|
| The child's confirmed family | What was set for the classes the child is in, never a neighbour class's. A child who joined on Wednesday sees what is due from then on, not what was due before; one who left keeps what was due up to the last day (`homework_for_child()`, through `parent_child_homework()`). |
| The class's teachers, and its substitute today | Every piece of the class. |
| The Class teacher, the head of the subject, the examination in-charge, the principal, the office and the admin | The same classes whose published marks they see (`groups_i_see_published()`), one child at a time and only a child whose marks they see: in a class drawn from 4-A and 4-B, 4-A's Class teacher reads nothing of a 4-B child (`child_homework()`). Where the admin has taken "See marks once the teacher has published them" away from one of them for 4-B, a 4-B child's homework closes to them with the marks (migration `20261225130000`, #1672); a teacher of the class keeps reading what was set for it. |

**A "Not done" mark** is read by that child's own family and by the staff who
read the child's homework, never by another family. The teacher reads the
whole class beside the piece, each child with the roll number they had on the
day it was due, also after a move to another Section (`homework_class()`).

A child's homework goes back 30 days from today, or from the last day of a
child who has left.

There is no list of homework teacher by teacher for the principal or the
admin: Rahat never watches a teacher's work item by item.

## The files

`homework_files` holds what is on a piece now, with its name and place, and
keeps the row of one taken off (`removed_at`). `homework_file()` gives a
worksheet's place only to whoever may read its piece.

The clock erases an upload no piece has used, 30 days after it arrived, and a
worksheet's bytes 30 days after it was taken off or its piece was deleted
(`documents_file_in_use()`), as it does the Workspace's uploads.

## What is still to come

- The screens, in this order: the teacher's Homework page; the family's
  Homework part with one notification for each piece, and Homework on a child's
  page and in Your Class; worksheets; the "Not done" tap.
- Each school's choice of how finished work comes back, on paper only or
  through Rahat as well.
