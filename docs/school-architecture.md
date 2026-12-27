---
purpose: How Rahat models a school (sessions, Classes, Sections, subjects, teaching groups, staff accounts and the admin) and the steps of the rebuild
read_when: Changing sessions, Classes, Sections, subjects, teaching groups, staff accounts or the admin, or planning a rebuild step
kind: living
verified: 2026-12-27 at 7aca33de
---

# How Rahat understands a school

> **Status, 1 October 2026.** This is the design Rahat is being rebuilt to,
> in nine steps. Steps 1 to 4 are done and on the live system: 1, this
> document; 2, the admin account; 3, sessions, terms, Classes, Sections,
> subjects and settings; 4a, the school's own kinds of staff account,
> designations and the Staff screen; 4b, teaching groups, teaching
> assignments, Class teachers and other responsibilities, and Who teaches
> what. Step 5a, the records, is done too: children's admissions, their
> dated places in Sections, their subject memberships, attendance on
> Sections and tests on teaching groups, and the functions that place, move
> and withdraw a child; the old one-subject classes and their pages are
> gone. Step 5b, the rebuilt screens, is built one page at a time (the
> owner's decision, 1 October 2026); its first page, the attendance
> register, is PR #199. Step 5c, the database tidy-up, follows. The live system's test-era data was wiped on 30 September 2026
> (#8); it holds no school.
> [Part 13](#13-built-now-and-later) lists the steps, what each one changes,
> and what each remaining step must also do (from the owner's review of every
> open issue on 23 September 2026).
> [Part 15](#15-the-transition) records how the app worked on 22 September
> 2026, with a note in brackets where a later step has changed it.
>
> **Reading guide.** Parts 1 and 2 give the whole idea. Part 3 is a glossary to
> come back to. Parts 4 to 11 go through each piece of a school. Parts 12 to 15
> are the summary, the plan, the retired primary/secondary split and the move from
> today's app. The appendix at the end is for engineers.

> **Design update, 28 September 2026.** The
> [CBSE configuration model](school-configuration-model.md) extends this design
> for private, public and government CBSE schools. School choices must fit
> applicable requirements, with dated versions and explicit review of uncertainty.
> Numeric, grade-only and descriptive assessment are in the design. This update
> ships documentation only; it does not change the implementation status above.

## Contents

1. [Why this exists](#1-why-this-exists)
2. [The one idea](#2-the-one-idea)
3. [The words we use](#3-the-words-we-use)
4. [Five facts about a student](#4-five-facts-about-a-student)
5. [Classes and Sections](#5-classes-and-sections)
6. [Subjects and teaching groups](#6-subjects-and-teaching-groups)
7. [Four facts about a teacher](#7-four-facts-about-a-teacher)
8. [Time and events](#8-time-and-events)
9. [Records: attendance, tests and marks](#9-records-attendance-tests-and-marks)
10. [What the admin controls](#10-what-the-admin-controls)
11. [Never hard-coded](#11-never-hard-coded)
12. [The model in plain words](#12-the-model-in-plain-words)
13. [Built now and later](#13-built-now-and-later)
14. [The internal "division"](#14-the-internal-division)
15. [The transition](#15-the-transition)
16. [Sources](#16-sources)
- [Appendix: names in the code](#appendix-names-in-the-code)

---

## 1. Why this exists

Rahat began as a tool for one teacher, and what it calls a "class" is still that
teacher's idea: "4-A Mathematics", one Section's one subject for one year. This
document calls that an **old class**. Real schools do not work that way.

**Capital letters matter.** In this document, Class and Section with capitals
always mean the school's Class (a level, such as Class VIII) and Section (such
as 8-B). They keep that meaning inside "co-class teacher" and the status
"section changed". Today's one-subject "class" is always called an old class.

A real school has **Classes** (Nursery, LKG, UKG, Class I to Class XII). Each
Class is split into **Sections** (8-A, 8-B, 8-C). In each Section many subjects
are taught by many teachers, and one of them is usually also the **Class
teacher**, who looks after that Section as a group. The same child is in 7-B one
year, 8-B the next and 9-A the year after. In Class XI, two children sitting
side by side in 11-A may study quite different subjects.

Nearly everything Rahat is building next depends on getting this right:

- parents seeing results by subject, and a chart across years;
- teachers' remarks about a child;
- notices sent to chosen Classes or Sections;
- the rule that a Class teacher sees their own Section's records;
- the staff home page ("Class teacher of 8-B", "Subject teacher, Mathematics").

Getting it wrong later would mean rebuilding on top of real schools' records.
Today every record in Rahat is made up, so now is the cheapest moment to lay the
foundation properly.

This document is that foundation, written down. It comes from the owner's
vocabulary note and from a research report on how Indian schools are organised
(both listed in [part 16](#16-sources)). Every later step of the rebuild is
checked against it. If the app and this document disagree, one of them is wrong,
and we find out which before going further.

## 2. The one idea

**A school is a network that changes over time, not one tree.**

"School → Class → Section → Student" is real. It is the backbone of a school's
daily administration. But it is only one of several structures that overlap:

- the subjects each child studies;
- the groups children are actually taught in;
- each teacher's post, teaching and duties;
- the calendar: sessions, terms, days.

Each of these changes on its own schedule. A child's Section usually changes
every session. Their subjects can change in the middle of a session. A Class
teacher can be replaced in November. Through all of it, the child is the same
child and the teacher is the same teacher.

Almost none of this is the same across India. Session dates, the names of the
pre-primary Classes, how many children sit in a Section, how many Class teachers
a Section has, how senior subjects are packaged: all of these differ by board,
by state and by school. So Rahat's founding rule is:

**Rahat adapts to the school within applicable requirements.** The current focus
is CBSE schools in India across private, public and government management.
Rahat records what *this* school does while distinguishing mandatory requirements
from school discretion. Requirements have an authority, scope and effective
period; they are not timeless constants. The **admin**, a separate kind of staff
account and the school's highest authority in Rahat, configures its permitted
choices. An admin cannot override a mandatory requirement by preference.
Decided by Harsh on 5 Dec 2026 (audit F-158): a school's board is recorded so
that Rahat knows and keeps up with the rules, regulations and legal
requirements that board expects; Rahat never enforces a board's rule, and only
keeps the school aware of where it follows them and where it may be deviating.
Built for attendance rules, the one place Rahat refused a choice because of a
board's rule: a line lower than the board's saves and is said beside it
([attendance rules](attendance-rules.md)).

### Eleven principles

Terms such as admission, teaching group, designation and PRT/TGT/PGT are
explained in [part 3](#3-the-words-we-use).

1. **Rahat adapts to the school within applicable requirements.** The admin
   chooses its arrangements; verified CBSE, government and school-system
   requirements constrain those choices where they apply. A board's rules
   inform and never enforce ([part 2](#2-the-one-idea); the owner, 5 December
   2026, audit F-158; built for attendance rules).
2. **A network over time, not one tree.** Sections, subjects, teaching groups,
   staff duties and the calendar overlap. None of them is simply "inside" another.
3. **Five facts about a student:** the person, their admission to the school,
   their place in a session and Class, their Section, and their subjects and
   teaching groups. They change at different times, so Rahat never mixes them up
   ([part 4](#4-five-facts-about-a-student)).
4. **Four facts about a teacher:** who they are, their designation, what they
   teach, and their responsibilities
   ([part 7](#7-four-facts-about-a-teacher)).
5. **Moves are dated, never overwritten.** When a child's place, subjects or
   admission change, or a teacher's teaching or responsibilities change, the old
   fact gets an end date and a new one begins. The history stays true. Names,
   display wording, a designation and plain mistakes can be corrected with a
   trace. Changes to rules use effective versions; issued reports preserve their
   original context and require explicit correction/reissue.
6. **Stream, combination, Section and teaching group are four different
   things** ([part 6](#6-subjects-and-teaching-groups)).
7. **School choices use supported settings, lists and schemes**, and the admin
   owns those choices within applicable requirements ([part 10](#10-what-the-admin-controls)).
8. **Do not turn a sample value into a universal constant:** an April start,
   40 children per Section, one Class teacher per Section, three streams,
   PRT/TGT/PGT, test names, a pass mark, a report-card format, or
   "the next Class is this Class plus one". Board schemes belong in verified,
   scoped versions, not unrestricted preferences or permanent assumptions
   ([part 11](#11-never-hard-coded)).
9. **The school's words are the product's words**, starting with Class and
   Section. If the school says Grade, Rahat says Grade.
10. **In many schools, "Division" means Section.** So Rahat never uses that word
    on screen for anything else ([part 14](#14-the-internal-division)).
11. **Designed whole, built in slices.** The whole picture is on paper now.
    Each piece is built only when it is needed, and it fits the picture when
    it arrives ([part 13](#13-built-now-and-later)).

## 3. The words we use

These are the words Rahat uses on screen and in this document. For two of them
the admin can switch Rahat to the school's own word: Class (to Grade or
Standard) and Section (to Division) ([part 10](#10-what-the-admin-controls)).
The other words in the first column are listed so everyone recognises them;
Rahat keeps its own word for those.

| The school says | It means | In Rahat |
|---|---|---|
| **Class** (also Grade, Standard, Std.) | A level of study that the school names and puts in order: Nursery, LKG, UKG, Class I … Class XII. It is a level, not a group of children. | **Class.** The school's own names, in the school's own order. The admin can call it Grade or Standard instead. |
| **Section** (also Division) | The group of children in one Class who share a register for one session, such as 8-B. The Section is where the register and roll numbers, the Class teacher, daily attendance and notices live. | **Section**, shown as the school writes it (8-B or VIII-B). The admin can call it Division instead. |
| **Academic session** (also session, academic year) | The school year, such as 2026-27. | **Academic session.** The admin sets its name and dates, and chooses which session is the current one. |
| **Term** | A part of a session: Term I, Term II, or whatever the school uses. | **Term.** Names and dates come from the admin. |
| **Admission** | A child's time at the school, from the day they are admitted until the day they leave. | **Admission**, with its dates, the Class the child was admitted into, the admission number, and, when the child leaves, the reason. |
| **Class teacher** | The teacher responsible for one Section as a group: attendance, records, parents, discipline, report cards. | **Class teacher.** A responsibility with dates, not a job title. One per Section at a time, by default: a school that runs two equal Class teachers asks the Rahat team (audit F-127). |
| **Co-class teacher** (also assistant Class teacher) | A teacher who supports the Class teacher of a Section. The school decides which duties they share. | **Not used.** A Section has one Class teacher at a time (the owner, 1 and 3 October 2026); when they are away they name a teacher for the day (audit F-046, F-266; the naming screen is not built yet). |
| **Subject teacher** | A teacher who teaches a subject to one or more groups of children. | **Subject teacher:** anyone who teaches a teaching group. |
| **Teaching group** (also group, batch, set, block) | The children who are actually taught a subject together. Often that is a whole Section. Sometimes it is part of a Section, or children from several Sections. India has no single word for it. | **Teaching group.** For most subjects in most Classes it is simply "Mathematics for 8-B". |
| **Subject** | English, Hindi, Mathematics, Physics, Accountancy … | **Subject**, from the school's own list. |
| **Stream** (Science, Commerce, Humanities) | A name a school gives to a family of subject packages in Classes XI and XII. CBSE does not define streams; it sets subjects and the rules for combining them. | A label only. Each child's place in a Section has one label for their stream or combination, written as the school writes it. It never decides what a child studies. |
| **Combination** (PCM, PCB, C1, C2 …) | A named package of subjects that a school offers. | Written in that same label. |
| **Designation** (PRT, TGT, PGT, Laboratory Assistant, Bus Conductor …) | A member of staff's post. | **Designation**, from the school's own list. It grants nothing in Rahat. |
| **Admission number, roll number, PEN, APAAR ID, board numbers** | The numbers that identify a child, each issued by someone different. | Each kept where it belongs: see "Numbers that identify a child" in [part 4](#4-five-facts-about-a-student). |
| **Substitution** (also arrangement, proxy) | A colleague taking an absent teacher's lesson for one period on one day, as a substitute who teaches it or as supervision. | **Substitution**, and the colleague is the **substitute** (the owner, 21 November 2026). Rahat never says "cover" on a screen or in the Rahat bar; the code and some older documents still use cover for the same thing (`/cover`, `arrange_cover`, `docs/timetable.md`). |
| **Period** | One slot of teaching time in the school day. | Designed, not built yet ([part 13](#13-built-now-and-later)). |
| **House, club, team** | Groups that run across Classes and Sections for sport, activities and pastoral care. | **House**, **Club** and **Team**, each by the name the school gives it (part 7, [Houses, clubs and teams](#houses-clubs-and-teams)). The admin makes them in School set-up › Clubs, houses and teams. |

The capital-letter rule is explained in [part 1](#1-why-this-exists). Rahat's
internal names (the names of tables and columns in the database) never reach
the screen; nor did the hidden primary/secondary split Rahat kept until 4
October 2026 ([part 14](#14-the-internal-division)).

## 4. Five facts about a student

Take one child, Aarav, through three sessions.

| Session | Class | Section | Roll no. | What happened |
|---|---|---|---|---|
| 2025-26 | VII | 7-B | 12 | |
| 2026-27 | VIII | 8-B | 14 | Promoted. |
| 2027-28 | IX | 9-A | 3 | Promoted. His Section letter changed, and he chose Sanskrit as his second language. |

These are **three places held by one child**, not three children. Rahat keeps
five facts about him, because each changes at a different time:

1. **The person.** Aarav: his name, date of birth and parents. This does not
   change when he moves Section or Class. Rahat keeps **one record for each
   child**. When a child is added, Rahat first looks for them among the school's
   children, by admission number, or else by name and date of birth, and shows
   any match before anything is saved. So the same child is not entered twice.
2. **His admission to the school.** Admitted in April 2021 into Class III, with
   the school's admission number. If he leaves, the admission ends with a date and
   a reason. If he comes back later, that is a new admission, and the old one
   stays on record with its dates. He keeps the same admission number (the
   owner's decision, 23 September 2026). A child can be admitted before being
   placed in a Section. Until then Rahat lists them as "Not placed in a
   Section".
3. **His place in a session and Class.** Class VII in 2025-26, Class VIII in
   2026-27.
4. **His Section.** 7-B, then 8-B. If he moves from 8-B to 8-C in November, his
   place in 8-B ends on the day before the move and his place in 8-C starts on
   the day of the move. Both stay on record.
5. **His subjects and teaching groups.** In Class VIII he studies what 8-B
   studies, and Rahat fills that in by itself. In Class IX he chose Sanskrit, so
   he is taught Sanskrit together with the children from 9-B and 9-C who also
   chose it.

Rahat stores facts 3 and 4 together, as "his place in 8-B for 2026-27", because
the Section already tells you the Class and the session.

### Numbers that identify a child

A child collects several numbers, each issued by someone different and each
identifying something different. Rahat keeps each one where it belongs.

| Number | Issued by | Identifies | Where Rahat keeps it |
|---|---|---|---|
| PEN (Permanent Education Number) | UDISE+, the national school data system | The child, across schools | The child's identifiers |
| APAAR ID | Ministry of Education | The child, across schools | The child's identifiers |
| Admission number, SR number | The school | The child at this school. A child who comes back keeps the same number. | The child (one number for every admission; step 5a) |
| Roll number | The school | A place in one Section's register for one session | The place in the Section |
| Board registration number | The board (CBSE, CISCE …) | The child as a candidate for a board course | The child's identifiers |
| Exam roll number | The board | One sitting of one exam | Designed, not built yet |

Rahat records the admission number on the child, and a roll number on each
place in a Section (step 5a). The others each have a place in the design and
arrive with the screens that need them.

Two children of the same school never share an admission number. A child may
have none yet; a blank is not a clash. Rahat keeps a child's numbers as one of
a fixed set of kinds, so they are recorded the same way in every school:
admission number, PEN, APAAR ID and board registration number (issue #86,
built in step 5a).

## 5. Classes and Sections

### Classes

A Class is a level of study that the school names and puts in order. Rahat does
not know what "Class VIII" means beyond its place in that order.

- The admin sets up the school's Classes. For our first kind of school, a
  private CBSE school from Nursery to Class XII, the admin can add the usual
  list in one click, "Nursery, LKG, UKG, I to XII", and then rename, reorder or
  remove anything. Before adding it, the admin chooses the school's word for
  Class, how numbers are written (Class VIII with Sections such as 8-B, Class
  VIII with VIII-B, or Class 8 with 8-B) and where the list starts and ends. A
  school that says "Balvatika 1" or "Pre-Nursery" types that instead.
- Each Class has a full name ("Class VIII") and a short name used in Section
  labels ("VIII" or "8", as the school prefers). Both are unique in the school.
  A Class's name is the school's own text: changing the word for Class later
  does not rename it, unless the admin asks Settings to.
- Each Class also has a hidden level number: Class I is 1 and Class XII is 12,
  and the pre-primary Classes sit below that. The usual list fills it in. For a
  Class added by hand, the admin answers "Year",
  counted from Class I, and must answer it; "None of these" is an answer, and
  it counted as primary for the hidden split until that was retired (open
  question 8, [part 14](#14-the-internal-division)). Rahat uses the number to
  offer the usual order (below). It is never used to work out a child's next
  Class.
- The admin puts the Classes in the school's order by dragging a Class by its
  handle, by moving it one place up or down with its arrows (the way a
  keyboard or a screen reader does it), or with one button, "Put them in the
  usual order": pre-primary first, then each year of school in turn, by the
  number above. Classes of the same year keep their order, and a Class that is
  "None of these" goes last. Whichever way it is done, the list shows the new
  order, and where each moved Class was, before one "Save" keeps
  it (issue #129).

### Sections

A Section belongs to **one Class and one session**. 8-B in 2026-27 and 8-B in
2027-28 are two different Sections, even though they share a name, because they
hold different children.

- The school names its Sections: A, B, C, or 1, 2, 3, or Rose and Lily.
- A Class with only one group of children still has one Section. The admin can
  leave it without a name, so a small school does not have to invent an "A". It
  is shown by the Class's name alone ("Class IV"). An unnamed Section is always
  its Class's only Section that session: to add a second, the admin names the
  first one too.
- A Class that has no Sections in a session is not running that session. Each
  session's Sections are set up for it; the admin can give many Classes their
  Sections at once.
- A Section can record its capacity. Rahat never refuses a child because a
  Section is full.
- Sections can be added in the middle of a session, and children moved between
  them. Merging or closing a Section is not designed yet
  ([part 13](#13-built-now-and-later)).
- Nothing that holds records can be removed from under them. A Class or a
  session that has Sections cannot be removed; the admin removes the Sections
  first. A Class or a session that parents have applied for through the
  school's admission form cannot be removed at all ([admissions.md](admissions.md),
  step 3). Since step 4b, a Section cannot be removed once one of its
  whole-Section teaching groups has had a teacher, or once anyone has held a
  responsibility for it, such as its Class teacher. Since step 5a, a Section
  that holds children, attendance or tests cannot be removed at all
  ([part 9](#9-records-attendance-tests-and-marks)).
- A Section's label is the Class's short name and the Section's name: IV-A in a
  school that writes Classes in Roman numerals, 4-A in one that writes numbers.
  The screens and the database build it by one rule, so it looks the same
  everywhere. This document writes Section labels with numbers, as the owner's
  vocabulary note does.

### What a Section is for, and what it is not

A Section is the child's **administrative home**: the register and roll
numbers, the Class teacher, daily attendance and notices.

A Section does **not** mean that its children:

- study the same subjects (they usually do up to Class VIII, and often do not
  from Class IX on);
- sit in the same room all day;
- have the same teacher for a subject;
- are taught together in every period.

## 6. Subjects and teaching groups

### The school's subjects

The admin keeps the school's own list of subjects; current code has no built-in
board list. The [configuration model](school-configuration-model.md) adds planned
mapping to dated CBSE course identities and requirements, separate from school
display names ([part 11](#11-never-hard-coded)). A subject that has been taught in any Class
cannot be removed from the list; the admin stops offering it instead, which is
allowed once no current or future session teaches it. Past sessions keep it.
For each session, the admin also says **which subjects are taught in each
Class**, and how:

- **taught to the whole Section**, as with Mathematics in Class IV; or
- **chosen by each child**, from a named choice such as "Second language:
  Hindi, Sanskrit or French" or "Elective". Subjects with the same choice name
  are the options a child picks from. For now a subject belongs to one choice
  in a Class (open question 9).

A stream is not set here. In Classes XI and XII the admin marks each subject
children may choose as chosen, under a choice such as "Elective"; a school
whose Sections follow streams names them that way (XI-Science). Each child's
stream or combination label arrives with step 6.

### Teaching groups

A **teaching group** is the set of children who are actually taught a subject
together. It has a subject, a session, the Section or Sections its children
come from, and one or more teachers. Four examples show the range:

1. **Mathematics for 8-B.** This is the everyday case: the whole Section and one
   teacher. Rahat creates it by itself once the admin says Class VIII studies
   Mathematics.
2. **Sanskrit for Class IX.** The children in 9-A, 9-B and 9-C who chose
   Sanskrit are taught together. One group draws from three Sections, and only
   the children who chose Sanskrit belong to it.
3. **Physics practical, batch 2 of 11-A.** The lab cannot hold the whole
   Section, so 11-A's Physics practical runs as two batches. That means two
   groups for the same subject, both drawn from one Section.
4. **A remedial Mathematics group.** Chosen children from several Sections,
   given extra lessons for a few weeks.

### How whole-Section subjects fill themselves

Once the admin marks a subject as taught to the whole Section, in any Class,
Rahat does the rest. Take Class IV, which studies English, Hindi, Mathematics,
EVS and more:

- For each Section of Class IV, Rahat creates a teaching group for each of those
  subjects: "English for 4-A", "Hindi for 4-A", and so on. When a subject stops
  being taught that way, its group is closed, never deleted. This part is built
  (step 4b); children join the groups since step 5a.
- Every child placed in 4-A joins each of those groups.
- When a child joins the Section, they join its groups. When they leave, their
  memberships end on that date. Nothing is deleted.
- Rahat never touches a child's own choices, or a subject the child has been
  excused from.

The same happens in Class XI for English, if the admin marks it as taught to the
whole Section.

### The children of a group the admin made

A group the admin makes (Sanskrit for Class IX, a practical batch, an
Olympiad batch, a remedial class) fills itself with nobody: only a child's
recorded choice of its subject, or a school's own files, put children in it.
So the admin ticks them in School set-up › Who teaches what (the owner's
answer (a) to the My calendar plan's question 1, 7 November 2026; pull
request 7). Each open group of the current session shows "N children" and
**Choose children**, which lists the children placed today in its Sections,
Section by Section, with **All of 9-A** for a whole Section; **Save
children** makes the group's memberships match the ticks from today
(`set_group_children()`, migration `20261109120000`):

- a child newly ticked joins from today, or from the session's first day
  while it is still to come, as a `chosen` membership of the group's subject;
  a choice of that subject recorded without a group is given this group
  instead, when the child was already in one of its Sections the day the
  choice began (otherwise the choice ends the day before and the membership
  starts that day);
- a child no longer ticked leaves: their membership ends yesterday, or is
  removed when it began today, so it never held;
- a child already in it stays as they are, so a second press changes nothing.

Only the admin may do this, only for an open group they made, in a session not
yet over, and only for children placed today in one of its Sections. A child
excused from the subject, or with a mark in the group after the day they
would leave, is refused in words. A group's notices and meetings reach the
families of the children in it, read each day, so a child ticked in later gets
the next class. The Rahat bar does the same by a card (`change_teaching_group`,
`set_group_children`).

A child who leaves the school leaves these groups on their last day (#981).
When the office records the leaving, every membership of a subject group of
that day's session that runs past the day ends on it, as the child's place
does: a ticked one, a whole Section's (#1838), and one that was to end by
itself later. One that began after that day is removed, so it never held
(`left_child_leaves_groups()`, called by a trigger on the admission's last
day, migrations `20261124003000` and `20261226210000`). So the group's classes and notices stop
reaching the family from the next day, and the admin can save the group's list
without first unticking the child. A mark in the group on a test held after
that day refuses the leaving, as it does for a whole Section's subject, and
the form says so. A move to another Section leaves a ticked membership as it
is when the group draws from the new Section too: the child is still at the
school, and a group taught across both Sections keeps them. When it does not,
the child leaves the group on the day of the move and joins the new Section's
matching group, since a group's children come from its Sections (#1001;
Harsh, 18 December 2026: "it basically leaves all the additional groups that
it was a part of in 9A and becomes a part of all the relevant groups in 9B").
This holds for an extra group (Maths Olympiad) and for an optional subject
(Sanskrit) alike: the ticked or chosen place ends the day before, or is
removed when it began on or after that day
(`enrollments_move_leaves_other_groups()`, migration `20261216220000`). From
the move's day the child is placed in the new Section's matching group: an
open group the admin made (no closing day recorded), of the same subject,
drawn from the new Section and not the old, whose name is the old group's once
each Section's label is taken off its start or end ("Maths Olympiad 9-A" and
"Maths Olympiad 9-B", or "Sanskrit" twice; `move_group_name_key()`), when
exactly one such group exists (`move_follows_into_new_section()`), from the
move's day or from the day the old place began, whichever is later. The new
place ends when the old one would have, except where that end was only the
old group closing: the new Section's group carries on, so the place runs to
the day before the child's next record of the subject with no group (a
choice not yet in a group, or an exemption), or with no end when there is
none, since places in groups sit side by side (Harsh, 21 December 2026: "if Meera is also moving to 9-B, then
of course she is going to join 9-B's math and prep group since 9-A is being
shut down"); an end of the child's own, such as a leaving, stays. Rahat never
guesses among several, or takes a group of another name (Remedial Maths); with
no match, a subject the child recorded only through that group stays recorded
as a choice not yet in a group, so the office can give it one. A tick into a
group of the old Section made after a move recorded for a later day ends the
day before the move and is followed the same way
(`subject_enrollments_move_ahead_ends()`). Until a move recorded ahead takes
effect, the new group's "Choose children" list cannot show the child, so a
save of it leaves their place still to come alone (`set_group_children()`). A mark in the group from the move's
day on keeps the place, and nothing follows it, so a mark never refuses a
move. Since migration `20261222215000` nobody records a move ahead: a later
move is planned and made on its day ([Who does what](#who-does-what)), so these
two cases hold only for a move recorded before it.

A ticked membership has no end day of its own: it runs to the last day of its
year. Whom a group's notices and meetings reach counts such a membership only
up to that day (`audience_children()`, migration `20261216200000`, #991), so a
group of a year that is over reaches nobody, and nobody has to untick its
children. A teacher's assignment to a group with no end day is read the same
way: once the group's year is over its teacher no longer teaches it
(`groups_i_teach()`), so its children and Sections leave their reach, and a
parent's request no longer goes to them as the child's subject teacher
(`request_child_staff()`, migration `20261221100000`, #1454). Nor do they
take on its work: a request to a leaver as the group's teacher goes to the
office rather than to its other teacher of that year (`requests_upkeep()`,
and the admin's leaving list, `staff_leaving_stands()`), and a staff notice
to a Class's or a subject's teachers no longer reaches them through it
(`audience_staff()`), nor counts them in its subject department
(`subject_department_staff()`), all in migration `20261221140000` (#1462).
Her home page, briefing and substitution page count the group as hers until
the same day (`readMyClasses()` in `lib/school/new-in-my-classes.ts`,
checked against `groups_i_teach()` on a real database).

A last day can be recorded up to sixty days ahead, and until it the child is
still in their groups. A child ticked into a group after that, or a choice
given its group after that, gets a membership that ends on the same last day
(`subject_enrollments_leaver_ends()`), so none is left open behind the
leaving; a tick saved in the same moment as a leaving dated before it is
refused, as a child with no place is. Both happen only for those the table's
rules let write the row (the admin, whoever admits children, the child's
Class teacher): the trigger runs before those rules, and anyone else must
get "not allowed" whatever the day, never a refusal that tells them the
child has left. And the admin can still take such a
child out of a group sooner: the end of a ticked membership that is today or
still to come may be brought earlier, never later and never taken away, an
exception to "ended once" for a ticked membership (`subject_enrollments_guard()`).
Only a corrected last day moves an end later: what the old day ended runs to
the new one, or to its own end where that is sooner (`correct_last_day()`,
migration `20261226210000`), also one already past. The admin's own changes
leave an end already past as it is, and the end of an exemption or of a choice
with no group, whatever its day. A group that closes before the child's last day
takes them out on its closing day, as it does everyone else
(`teaching_groups_closed_ends_memberships()`), and so does a whole Section's
own subject group (migration `20261124200000`, #1006): the end Rahat gave
that membership with the child's place is brought to the closing day. That
is the guard's other exception to "ended once", and the only change to a
whole-Section membership's end it allows: only to the closing day, and only
from the closing itself. A membership that begins after the closing day,
such as a child placed in the Section from next Monday, never held, so the
closing removes it rather than leave the child alone in the closed group for
one day, unless a mark stands on it: a mark of the child's in the group on a
test held from its first day on, or on a test with no date when no other
membership of the child's in that group explains it. Such a membership keeps
the one-day end it had before, so the closing refuses nothing it allowed
(migration `20261127120000`, #1021). The same test with no date decides a
leaving recorded for a past day that removes a tick (#1007), and refuses it
with words of its own: a test with no date in a group the child joined
after that day, so a later day or a corrected mark is the cure (hint `membership_has_undated_marks`, migration `20261216180000`, #1063). A closing the
school loader writes while it loads a school's history (it sets
`rahat.loading`, on a connection with no request from the app) also brings
an end already past back to the closing day when it is later, and removes a
past membership that began after it: the loader closes a group only once
everyone who joins it is in, so it has already written the leavers' ends. A
closing made through the app, or by hand outside a load, leaves a past end
as it is. The
school loader writes history as the database's owner, so it ends a leaver's
choices itself, each on its own day when the package gives one that is not
after the child's last day, and on the child's last day otherwise
([the import format](school-import-format.md#subject_choices)).

### Subject choices

Choices are most common from Class IX on, but a subject can be marked as chosen
in any Class (a third language, for example, can start in Class V). For Classes
IX to XII, each Section gets a **"Subject choices" grid**: one row for each child
and one column for each named choice (second language, elective, additional
subject). The Section's Class teacher or the admin fills it in. The grid starts
at Class IX, and a language chosen in Class IX carries into Class X, which CBSE
teaches as one course with it; below Class IX there is no grid
([open question 4](#open-questions-for-the-owner), answered by the owner).

**What decides a child's subjects is the list of subjects recorded for that
child**, session by session. It is not their stream and not their Section. A
child's subjects are recorded even before a teaching group exists for them, and
the group is added when the school sets it up. That keeps four things apart:

- a **stream** ("Science") is a label a school may put on a family of
  packages;
- a **combination** ("C2", "PCM") is a named package of subjects;
- a **Section** (11-A) is the child's administrative home;
- a **teaching group** (Physics for 11-A and 11-B) is who is taught together.

Two children in 11-A can have the same stream label and different subjects. A
school that makes 11-A its PCM Section and a school that regroups children
every period both fit, because Rahat records the subjects each child takes.

## 7. Four facts about a teacher

Take one teacher, Mrs Sharma.

1. **Who she is.** One person with a staff account.
2. **Her designation.** TGT, from the school's own list of posts. Another school
   might say "Senior Teacher", or keep no such list.
3. **What she teaches.** English for 8-A, 8-B and 8-C: three teaching groups,
   from 1 April 2026.
4. **Her responsibilities.** Class teacher of 8-B from 1 April 2026. Head of the
   English department. Examination duty for the half-yearly exams.

Each of these can change without touching the others. If she stops teaching
8-C in December, that one teaching assignment ends. She is still a TGT and
still Class teacher of 8-B.

Separately, every member of staff has a **kind of account** that decides what
the person can do in Rahat. The kind is about access. It is not a designation
and not a responsibility.

Since step 4a (decided 29 September 2026), the kinds are the school's own
list. Every school starts with Rahat's twelve defaults: Admin, Principal,
Teacher, Counsellor, Office, Accounts, Medical, Library and laboratory,
Transport, Driver and Marshal (who open their own bus alone,
[transport](transport.md)), and Support, no access (people on the school's
record who never sign in). Each kind is a bundle of permissions from one catalogue that is the
same for every school. The admin can add a kind from a plain description and
approve what Rahat proposes for it. Admin is the one kind Rahat requires, and
it cannot be changed or retired. The research and the model are in
[staff-kinds.md](staff-kinds.md).

Since the access rule (#64, 3 October 2026), Rahat's screens and database
decide by each kind's ticks and reach, a person's abilities and their
responsibilities ([staff-kinds.md](staff-kinds.md#6-enforcement)). Each kind
still carries an older account word (the five original kinds keep their own:
admin, principal, teacher, office, counsellor; every other kind counts as
"custom"), and a rule no screen uses yet still goes by it: consents. A
colleague's name, email and phone are the admin's alone to change (the owner,
5 December 2026, audit F-031; `staff_update_admin`, migration
`20261208140000`, [below](#protecting-the-admin-account)). Giving a parent a sign-in goes by
"admit children" (`pupils.admit`) since migration `20261005240000`, as the
owner chose on 5 December 2026 (audit F-105).

### Class teachers

- Class teacher is a responsibility **for one Section, with dates**.
- There is **no co-class teacher** (the owner's decision, 1 October 2026).
  When the Class teacher is away she names a teacher for the day to take her
  Section's attendance (audit F-046, F-266; [part 9](#attendance); she names
  one on the class attendance page, "Name a teacher for a day"). School
  set-up no longer offers one, and since the access rule's tidy-up the
  database knows no such responsibility (#198). A school may still name a
  duty of its own "Co-class teacher", which is a plain duty like any other:
  it reaches nothing a Class teacher reaches, neither the children's records
  nor their fees, families are not offered its holder as their child's Class
  teacher, and the Section's Teachers card does not list it (#1567,
  `20261224170000_there_is_no_co_class_teacher.sql`).
- A Section has **one Class teacher at a time** (the owner, 3 October 2026).
  Decided by Harsh on 5 Dec 2026 (audit F-127): one is the default; a school
  that really runs two equal Class teachers asks the Rahat team, which builds
  it for that school. Not built yet.
  School set-up refuses a second and hands a Section over with "Replace": the
  new one starts on a date and the old one ends the day before. A Section may
  still have none for a while. The database holds the same rule since the
  access rule's tidy-up (#198).
- If the Class teacher changes mid-session, the old assignment ends and the new
  one begins. Both stay on record, so Rahat can always say who was responsible
  for 8-B on any date.
- **A last day still ahead can be moved earlier, never later.** A Class
  teacher, a subject teacher or another responsibility holds through its last
  day, so one whose last day is today or still ahead is current. A school's
  own files can end every row on the session's last day (NextGen's import
  gives each 31 March 2027), so ending one early moves its last day earlier,
  and Replace from a day before it ends it the day before the new one starts.
  An end on a later day is refused with the day it already ends. The one rule
  is `lib/school/still-running.ts`, used by School set-up, the Staff pages and
  Rahat (#647). An ability given to one person is the exception: once its last
  day is set the database keeps it (`ability_is_dated`).
- Only the admin assigns Class teachers. Every member of staff can see who they
  are.

### Subject teachers

- One teacher can teach many groups and many subjects. A teacher of Classes I to
  V might teach every subject to 3-A.
- One group can have several teachers, for example one for theory and one for
  the practical.
- A teaching assignment has dates. When a teacher leaves mid-session, their
  assignment ends and a successor's begins.
- **A last day at the school ends what a person holds** (#323). When the admin
  sets a member of staff's last day, or moves it earlier, every Class teacher
  post, other responsibility and teaching of theirs that runs past it ends on
  that day, and one due to begin after it is removed, so it never stands for a
  day after they leave (#995, migration `20261221120000`). The database does it
  (`staff_left_ends_assignments`), so the Staff page, the Rahat bar and an
  import's catch-up all do. Moving the day later, or clearing it for someone
  who came back, gives back what the day ended, up to the new day (#921,
  migration `20261123120000`): each one it ended is recorded
  (`staff_leaving_ends`, with how a removed one stood, so it comes back with
  its own id once the new day reaches its first day), so what the admin ended herself stays ended, and
  so does one changed since, a class someone else has taken over, or one the
  school's rules now refuse, such as a Section that has another Class
  teacher now (`staff_left_back()`). The
  Staff page says so under "Left on" before the save and names what came
  back after it, the bar's card says so, and the bar's Undo of a last day
  gives back what it ended. Once a last day is saved, the person's page lists
  what else stands on them after it, with who takes each (the re-check's "A
  person's last day", `docs/recheck.md`). School set-up offers only staff
  with no last day for a Section or a group.
- **A joining day opens the school's children** (#1580). Someone the admin
  adds ahead of their joining day can sign in and see their own details, the
  school calendar, the timetable and the staff list, but no child, until that
  day; what their kind and posts give them starts then too. Until then nobody
  can ask them to sign, and a colleague's leave or a Class's substitutions go
  to whoever would have them if they held nothing, most often the principal.
  The admin account
  reads every child from the day it is added (a child's fees, bus place and
  library loans only from its joining day, #1925). The rule is in the database
  (`my_staffing()`, `staff_has_joined()`), described in
  [staff-kinds.md](staff-kinds.md), "The joining day opens the children".

### Other responsibilities

Head of department, coordinator, examination duty and house duty all come from
the school's own list, each with dates. Every school's list starts with
Rahat's presets (#225, migration `20261003120000`): In charge of a part of the
school, Examination in-charge, Admissions in-charge, Discipline in-charge and
Substitution in Charge (who arranges cover for absent teachers, since
`20261115060000`; `docs/timetable.md`), Leave approver (who approves the
leave of the staff working in its Classes, since `20261117060000`, or in its
departments, since `20261222180000`; `docs/leave.md`) and Timetable in Charge (who enters the week of its Classes,
since `20261213100000`; `docs/timetable.md`) for the Principal kind; Head of department, Subject coordinator, House master
or mistress, Club or activity in-charge, Examination duty and Section allotment
for teachers (Section allotment, the start-of-year reshuffle of children into
Sections, since #64: the owner, 3 October 2026; Add person offers it for every
kind of employee who signs in, an accountant as much as a teacher, because its
holder is a person the admin chooses: 22 December 2026). A preset can be renamed or
stopped (no longer given, still on everyone who held it), never removed. "In
charge of a part of the school", Substitution in Charge, Leave approver,
Timetable in Charge and Section allotment record the Classes they cover, or none for the whole school. The access rule reads them (#64): an
in-charge sees what the principal sees for those Classes; the examination
in-charge, and a head of department or subject coordinator for their subject,
see published marks; Section allotment brings putting children into Sections,
and the published marks of the children coming up to a list of next year for
one of its Classes (migration `20261227170000`);
Substitution in Charge brings arranging cover for those Classes, which the
principal does for any Class nobody holds; Leave approver brings approving the
leave of the staff who work in those Classes, or are in the departments it
also holds (audit F-059), which the principal does for anyone nobody holds it for; Timetable in Charge brings entering the week of
those Classes, which the admin does for every Class. Rahat only builds in the responsibility it needs to understand
itself: Class teacher (the co-class teacher went with #198).

A responsibility is given to a named person. A **department** is a team the
admin sets up (Finance, the Office, Medical), which work reaches as a whole.
The admin keeps them on School set-up's Departments page or by card in the
Rahat bar, with dated members, a head and named jobs such as Finance's
Payslips, and a switched-on department is never left with nobody in it who
can sign in. A request reaches one as a whole and whoever opens it first is
handling it; a place in Finance carries "Look after salaries" and a place in
Medical "See and record children's health information", for the whole school,
while the department is switched on, unless the admin unticks it for that
person or took the ability away on the Staff page; "Not received"
on a payslip goes to Finance; a staff notice can go to one; and the principal
sees how many messages each has open. All of it is in `docs/departments.md`.
"Head of department" above stays a responsibility for a subject, and a
subject's department is worked out from it and from who teaches the subject.

### Houses, clubs and teams

A school's own groups of children across Classes and Sections (the owner, 22
December 2026: build them now). The database has them since migration
`20261223080000`, and the admin makes them in School set-up › Clubs, houses and
teams (`app/[school]/admin/clubs/`, `app/actions/setup-clubs.ts`), where he also
gives the children their houses. Each has a page of its own
(`app/[school]/clubs/[studentGroupId]/`), where a club's or a team's children
are chosen, and the child's page and the family's app show the ones a child is
in.

- **The admin makes, renames and closes them; nobody deletes one.** A house has
  one of Rahat's eight colours, a club or a team none, and each may have a line
  such as "Fridays, last period". Two running ones of the same kind never share
  a name. How many houses there are is the school's choice, none included.
- **Every place is dated.** A child is in one house at a time, and in as many
  clubs and teams as the school likes, only while at the school. Moved from
  Udaigiri to Nilgiri today, his place in Udaigiri ends yesterday.
- **Houses are given a Section at a time** (Give houses, beside Houses on the
  same page): the admin chooses a house for each child, and "Share evenly"
  gives one to every child who has none, the house with the fewest of that
  Section first, then the fewest in the school
  (`lib/school/house-places.ts`). It never moves a child who has a house, and
  nothing is kept until Save, which saves the whole Section or none of it.
- **Families choose the clubs** (the owner, 22 December 2026; migration
  `20261223230000`). For each club the admin writes what it is, what children
  learn there, how many places it has and the Classes it is for, every Class
  unless some are named (`save_club_details()`, on School set-up › Clubs, houses
  and teams › Club choices). Once a year, and again when a new club opens, the
  admin asks every family until the end of a last day (`ask_club_choices()`, on
  that page too), about the clubs of that round that say both; one round runs at
  a time, and until its places are given the admin sees there how many families
  have answered, how often each club is a first, a second and a third choice,
  and whose families have not answered, may give another last day, and may stop
  asking. A family gives its child a first, a second and a third choice among
  those on offer to his Class today, all of them when there are fewer than
  three, or says no club this time, and may change it until the last day is
  over: every answer is kept with who gave it, and the latest counts. Once the
  school has given places before, a club that none of those rounds had on offer
  reads as new; in its first round none does, and a round the admin stopped
  makes nothing old. While a round runs, its clubs' two lines may change and are
  never emptied. The family is told inside Rahat: "Choose Aarav's clubs" waits
  in "Waiting for you", and the bell counts it from the day the school asks
  until the family answers (`lib/waiting/club-items.ts`). It opens the child's
  clubs page (`app/parent/ClubChoices.tsx`, through
  `/api/parent/children/[studentId]/club-choices`), which the child's own page
  leads to as well until the last day is over, so an answer can still change; a
  chosen club that closes, or is not for the child's Class any more, brings the
  item back. After the last day "Give the clubs their places" waits for the
  admin, and opens the page (Club choices › Give places) where the admin makes
  the draw, reads who would get which club, changes what they like (kept in
  that browser until the save, `kept.ts`) and gives the places in one save
  (`place_club_children()`), which is refused for a list made before families
  were given another day: a child leaves the other clubs of that round he was
  in and joins the one he is given, and one left out of the save keeps what he
  has. The family then reads for 30 days which club he got and which choice it
  was, or that there was no place. The database never refuses a child because a
  club is full. What families chose is the admin's and the child's own family's
  to read, and nobody else's. Which clubs a child is offered is worked out in
  one place, `club_round_offers()`, and what his family chose last in another,
  `club_round_answers()`, as it gave it, so a second choice is still the second
  when the first is no longer on offer.
- **A club more children want than it has places is shared by a fair draw,
  unless the school picks another way** (the owner, 22 December 2026: it "might
  be different for every school", with "an inbuilt feature of basically a fair
  draw, so that everyone gets a fair chance"). The children whose families chose
  are put in one order, and each in turn gets his highest choice that still has
  a place. `club_round_turns()` says whose turn it is: a **draw** puts them in
  one random order; **first come** goes by when the family chose, and a changed
  mind goes behind those who chose before it (not when a club it chose has
  closed, or is not for the child's Class any more, and it is asked again;
  settled when the answer is saved, so what happens to a club later moves
  nobody); or the **school** gives every place itself and nobody has a turn. The
  admin picks the way when asking the families, starting from the one the school
  used last; the families read it before they choose, so it stays for that
  round. With **taking turns**, off at first and for a draw alone, the last draw
  a child was in is turned round: the one who was last goes first, and a child
  who wasn't in it gets a random place. The admin makes the draw with one press
  once the last day is over (`draw_club_round()`): until then there is no order
  for anybody to look at, and from then on it is on record with who made it, no
  family can be given another day, and pressing again changes nothing. Every
  child who had a turn is in the list the admin saves, one without a place too,
  and his turn is kept with it. Only stopping and asking every family anew gives
  another order. The list before the save follows the turns
  (`lib/school/club-turns.ts`): children whose families never answered keep
  their clubs and the places there, and a child none of whose choices had room
  stays in a club he is in while it has a place left. Where the school decides,
  every child starts without one.
- **The teacher in charge** holds a responsibility that names the group: a House
  master or mistress a house, a Club or activity in-charge a club or a team
  (`responsibility_assignments.student_group_id`). When a club and a team share a
  name, the responsibility says which: "Football team" (`studentGroupCalled()`). The admin puts her in charge
  on the group's own card, from a day, and ends it there. She changes the children of
  her own clubs and teams, and names the captains and vice-captains of any
  group she is in charge of. Which house a child is in is the admin's alone.
- **Its own page** shows who is in charge, the captains, and the children Class
  by Class. The teacher in charge opens it from "Your responsibilities" on her
  home page, the admin from its card; both name the captains there. There may be
  several of each, and a child holds one of the two at a time.
- **A club's or a team's children are chosen a Section at a time** (Choose
  children, on its own page), by the admin or the teacher in charge: a tick
  for each child of the Section, saved together or not at all. A house has no
  such page; the admin gives houses.
- **A notice may go to one** (migration `20261223095000`), written on "Write
  notice" or opened from its own page with it already chosen: to the families
  of the children in it that day, never to one who has left it. Whoever writes
  to the whole school's families may write to any with a child in it, and a
  teacher in charge who holds "Send notices to parents" to her own, unless a
  child in it is of a Class or a Section the school has taken that away from
  her for. One that shares its name with one of another kind says
  its kind, "Football (team)". The notice keeps which one it went to and its
  name on the day; once its sender has left the school, whoever is then in
  charge can remind about it or withdraw it, and only the admin closes it, as
  for any notice. She messages one child's family only where her own reach goes
  (its Class teacher, a subject teacher, the office): being in charge of the
  club opens none. A meeting is not called with
  one.
- **Endings.** Closing a group ends its places, posts and teachers' time in
  charge the day before; opened again, it starts empty. A child's last day ends
  his places and posts (`docs/leaving.md`), and the list before Save names them.
  A teacher's time in charge ends on her own last day: before it is saved, the
  admin's list names each group she has, with whoever is in charge of it after
  her, and one that nobody has is still on the admin's day-after card
  (migration `20261223190000`; `docs/leaving.md`). One closed after she left and
  opened again no longer points at her (`last_closed_on` keeps the day).
- **Who sees them:** every member of staff of the school, as they see who is in
  which Section; a family its own child's groups, with who is in charge.
- **A house has points, and only the admin and the principal see every
  house's** (the owner, 22 December 2026; `house_points`, migration
  `20261224020000`). The admin writes
  what the houses earned or lost at one event together, for today or an earlier
  day of the year, with a line saying what for; a save sent twice counts once
  (one changed after a lost answer is refused, and the page empties the boxes of
  the houses that have their points already), and points written by mistake are taken back, stay on record and no longer
  count. A total is that of the session the admin has made the current one, so
  it begins again with that change, not by itself on 1 April. The principal
  sees every house's total and changes none: what each was for, giving points
  and taking them back stay the admin's. A vice principal or in-charge of some
  Classes only is not the principal here. A House master or mistress sees the
  total of her own house, and a family that of the house its child is in;
  nobody else sees any, and the database refuses it (`house_points_totals()`,
  `parent_child_house_points()`). The admin gives them on School set-up › Clubs,
  houses and teams › House points, where each house's total stands by name,
  never by rank, above every entry; the principal and the admin find every
  house's total by name on the "House points" tile of their home page
  (`lib/school/house-points-tile.ts`), once a house has any, and each on its
  house's own page, where a House master reads hers and a family on the child's,
  as "Points this year". Nothing ranks the houses or names a champion.

## 8. Time and events

Because moves are dated (principle 5), Rahat can always answer "which Section
was Aarav in on 3 September?", and a transfer certificate can later be written
from what it already holds.

| Event | What ends | What begins | What stays the same |
|---|---|---|---|
| **Joining** in the middle of a session | Nothing | An admission, and a place in a Section from the day he joins | Nothing yet: this is his first record |
| **Promotion** at the end of a session | His place in 7-B, marked "promoted" | A place in a Class VIII Section in the next session | The child, the admission, and everything recorded in 7-B |
| **Repeating a Class** | His place in 7-B, marked "repeated" | A place in a Class VII Section in the next session | The child, the admission, and everything recorded in 7-B |
| **Moving Section** mid-session | His place in 8-B, marked "section changed", on a date | A place in 8-C from that date | Class, session, admission. His whole-Section subjects follow the new Section by themselves. |
| **Changing a subject** (Hindi to Sanskrit) | His Hindi membership, on a date | A Sanskrit membership | His Section |
| **Changing stream or combination** (Classes XI and XII) | The memberships of the subjects he drops | The memberships of his new subjects; the label on his place is updated | His Section |
| **Leaving the school** | His place, marked "withdrawn", and his admission, with a date and a reason | Nothing | Everything recorded so far |
| **Coming back** later | Nothing | A new admission and a new place | The old admission, with its dates and reason |
| **Finishing the school's last Class** (Class XII here) | His last place, marked "completed" | Nothing | The whole history |
| **Class teacher changes** | The old teacher's responsibility, on a date | The new teacher's | The Section |

A child's current place is marked "active". Rahat never works out a child's next
Class by adding one: when the school promotes children, it chooses each child's
next Section, on a list for next year (migration `20261224230000`; audit F-172,
decided by Harsh on 5 December 2026, and his answers of 22 December 2026).
There is one list for each Class of next year and that year. Whoever holds
Section allotment for that Class arranges it, and so does the admin; that it is
the new Class's holder (Class VI's, for the children coming up from Class V) is
the coordinator's reading of Harsh's words. The principal and the admin read
every list; next year's Class teachers, the office and families read none.

- **Rahat fills a list the first time it is opened, the school's way.** The way
  is the setting `next_year_sections_way`, written when the school is onboarded
  and never a switch in School set-up. A school with none keeps each Section
  together: 6-B to 7-B, by the Section's name, and a child whose Section has no
  namesake next year is left not yet placed. Spread by results ranks the
  children by this year's published marks (each test's mark as a share of its
  maximum, every test counting once; draft tests and archived ones never count)
  and deals them out band by band, the top, middle and bottom thirds and then
  the children with no published marks, so every Section gets the same number
  from each band and the same number of children, give or take one
  (`open_next_year_list()`). It is plain code, with no model.
- **A child starts on the list of the first Class after theirs that has a
  Section next year.** The Class before or after a Class, in a year, is the
  nearest in the school's order that has a Section in that year, so a Class
  added between two others (a new Class V between IV and VI) takes Class IV's
  children once its Sections are made. A child whose next Class this year
  (Class V) has no Section next year yet waits on no list: Rahat neither skips
  Class V nor marks them leaving on a guess, and the admin and the principal
  see them as waiting for that Class (`next_year_children_waiting()`; the
  coordinator's choice of 22 December 2026, from Harsh's word that a school
  never starts a year without its Sections made). The school's last Class, with
  no Class after it in either year, lists its own children as leaving, because
  they have finished school; when a growing school makes a Class above it (a
  new Class VIII next year), the leaving lines Rahat filled drop and those
  children start on Class VIII's list, while a leaving a person marked by hand
  stays.
- **A line counts only while the child is still in the Class it was made
  for**: on the list they start on, on their own Class's list when a person
  marked them repeating there, or on any list when a person marked them leaving.
  Each line keeps the child's Class this year, so a child whose Class is
  corrected during the year leaves every old line behind and shows not yet
  placed on the right list, for its holder to place, and a leaving a person
  marked by hand stays when the school adds a Class between.
- **The person changes any child**, with `set_next_year_place()`: to another
  Section of the Class, leaving, or repeating. Repeating hands the child to
  their own Class's list, not yet placed, for its holder to place, and is
  refused while that Class has no Section next year (hint
  `next_year_no_sections`); a child marked repeating by mistake is taken back
  on the list they came from while their own Class's list is not done. Each
  line says what filled it: Rahat (kept together, or spread by results), or a
  person by hand, with their name and the time.
- **Saving needs every child placed or leaving**, and no one's approval
  (`save_next_year_list()`, hint `next_year_child_unplaced`, naming the child).
  A child who joins the Class after the list was filled is on it, not yet
  placed, and a child who leaves the school, or already has a place next year,
  drops off it. A saved list can still be changed until the first day makes its
  places. Whenever a child on a saved list becomes not yet placed again (marked
  repeating onto it, or their Section removed from next year), the list goes
  back to open, and the school's record says why (`next_year_list.reopened`).
- **A Section over its seats is counted, never refused** (`next_year_seats()`).
- **Whoever holds Section allotment for the Class sees the published marks of
  the children coming up to its list** (migration `20261227170000`): Mrs Rao,
  holding Section allotment for Class IV, sees this year's Class III
  children's published marks, and those tests, once Class IV's list is open,
  saved or not, and stops when the first day has carried it out, her
  responsibility ends, putting children into Class IV's Sections is taken
  away from her, or seeing published marks is taken away from her for the
  child's Section, Class or the whole school, and for a child who leaves her
  list (marked as repeating, or whose leaving is recorded). Someone who
  arranges the list only by an ability, or as an in-charge or a Class
  teacher, sees none. Never a test not yet published, never remarks, never
  another Class's children, and not a child marked as repeating into her own
  Class, whose marks the page says she cannot open. She reads them through
  one function of her own, `incoming_published_marks_i_see()`: each mark's
  test, subject, date, full marks, status and marks, and each blank as "No
  mark yet". No table's rule opens to her, so the marking teacher's private
  note beside a mark, Rahat's own lines about a child's marks, who published
  or took back a test, the Marks part of the child's page, the progress
  cards (a Class I list's UKG cards too), homework, the other subjects'
  marks beside a remark, Rahat's published-results tool and the child's
  record stay as they were. That she may look is Harsh's (22 December 2026,
  14:54Z); these limits are the coordinator's (22 December 2026, 14:54Z, and
  26 December 2026, 20:22Z and 21:29Z).

**The page "Next year's Sections"** (`app/[school]/next-year/`) is where the
lists are read and arranged. Whoever holds Section allotment for a Class opens
it from "Your responsibilities" on Home, the principal and the admin from
Classes. It lists each Class of next year with how far its list has come; a
Class opens its list, which "Start" fills, never a visit. Each child shows this
year's Section, the average of this year's published tests, next year's
Section, and what placed them. The average opens the marks: on the child's own
page for someone who sees them there, and beside the list, test by test, for
whoever sees all of them only because the child is coming up to their list
(`incoming_published_marks_i_see()`). Move, Repeat and Leaving
change every child ticked, and Save saves the list. Beside it, each new
Section's children against its seats, and how many come from the top, middle
and bottom third of the Class (`lib/school/next-year.ts`). The principal's page
has nothing to press. A child whose marks the person may not open says "You
can't open their marks", never that there are none.
Children on no list, because the Class they go into has no Section that year,
are named in a box "Waiting" to the admin and the principal alone ("Class V has
no Sections in 2027-28"): Rahat never skips a Class or guesses that a child
leaves.

Nothing about a child's place changes until the new year's first day: only a
saved list makes places, then (Harsh, 22 December 2026). Not built yet: the
first day that makes the places ([part 13](#13-built-now-and-later)).

## 9. Records: attendance, tests and marks

### Attendance

- Attendance is taken **once a day for each Section**. There is one mark for each
  child for each day.
- A mark belongs to the Section the child was in **on that day**. If a child moves
  from 8-B to 8-C, their old attendance stays with 8-B.
- The research found no national rule on how often attendance is taken. Some
  schools take it twice a day or every period. So when this is built, each mark
  also records which part of the day it is for. At first that is always "the
  whole day", and a school can later take it more often, even period by period,
  without Rahat being rebuilt.
- **Who takes a Section's attendance register** (audit F-046, F-261 and
  F-266, decided by Harsh on 5 and 8 December 2026, in place of "any teacher
  takes any Section's attendance" of 1 October 2026; migration
  20261208100000, `lib/attendance/takers.ts`). The database decides, and
  every screen, server action and the Rahat bar ask it:
  - on any day the register can still change: the Section's **Class
    teacher** today (Mrs Sharma, 4-A), and **the admin** for every Section
    (`registers_i_keep()`), who is not asked to (#1051);
  - today only (`registers_i_cover()`): a teacher **named for the day** by
    the Class teacher, or by the admin when the Class teacher named nobody
    (Mr Iyer; `name_register_teacher()`, kept in `register_named_teachers`,
    with `register.named` and `register.unnamed` in the ledger). Only a
    teacher is named, someone on the Teacher or the Principal kind of
    account, never the office, accounts or the counsellor, and a name holds
    only while the one named is still a teacher who has joined by the day
    and has not left before it (decided by Harsh on 8 Dec 2026; migrations
    20261208190000, #1264, and 20261226010000, #1616). A name that stopped counting is no name: the class attendance
    page leaves it out of "Named so far", and the admin may name someone
    else for that day; the teacher who pressed
    "Accept" on the Class teacher's or the admin's **cover request**
    (#718; "Ask colleague" offers teachers only, and an
    "Accept" opens the register only while the one who said it is a teacher
    who has joined by the day and has not left before it, never the
    office, accounts or the counsellor, decided by Harsh on 8 Dec 2026;
    migrations 20261208190000 and 20261226010000);
    and, while nobody else has marked a child there today and
    nobody else is named or took it on, the
    **first teacher to teach the Section that day**, from the start of her
    lesson by Rahat's clock, even in Period 2 (Mr Arun, 3-A), which a
    substitute in that lesson is too and a teacher away that day is not.
    "Waiting for you" tells her: "No one has taken 3-A's attendance yet".
  Nobody else opens it: a principal or an in-charge only by one of these
  ways (Mrs Kapoor takes 9-C's, where she teaches maths first, never 3-A's).
  The tick "Take attendance" (`attendance.mark`) opens no register by itself
  any more; it still lets the person read registers. **Rahat records who
  marked each child**, and when, and keeps every earlier mark with its marker
  in the ledger. The office, the counsellor, the principal and every teacher
  can see attendance. The Class teacher, and the admin when the Class
  teacher named nobody, name a teacher on the class attendance page, below
  the register ("Name a teacher for a day": today or one of the next
  fourteen days, though a Class teacher is offered days only up to the end of
  their own time as Class teacher, each name listed with "Remove"; the Name
  button and each row's Remove save on their own;
  `app/[school]/sections/[sectionId]/attendance/NameATeacher.tsx`,
  `lib/attendance/naming.ts`, `lib/attendance/naming-box.ts`,
  `app/actions/attendance-naming.ts`); the database decides who may and
  which days.
- **The principal and the admin see the whole school's attendance today** on
  their home page, under "Your school at a glance" (Harsh, 13 December 2026): the "Attendance today" tile counts
  the children marked present across every Section open today, says how many
  are marked so far, and names each Section whose register is late, with a
  link to it while she takes registers (the admin, who takes every one, has
  a link to each). Only the marks of children placed in
  the Section today count. A register is late once the Section's first
  whole-Section lesson of the day has ended by its timetable (an optional
  early period for some of its children does not count), or at 10:00 am
  when it has no such lesson that day;
  until then it is the Class teacher's alone, in their "Waiting for you"
  (the owner, 3 November 2026: the principal need not watch work still
  within its deadline; `lib/attendance/school-today.ts`, read in
  `app/[school]/attendance-today-read.ts`). For the principal as the
  database knows them (`schools_i_principal()`), as the other tiles are.
- **Only the last seven days can be changed**: today and the six days before
  it, by the date in India. An older day is never changed through Rahat, and
  a day still to come is not marked. Only the Rahat team, working directly on
  the database, can correct an older day.
- There is no "mark everyone present": a teacher calls each child's name.
  Each tap is saved at once, and a note beside a mark is saved on its own, so
  a tap never wipes it.
- **Through the Rahat bar** (the bar's pull request 9), a teacher types "Mark
  Aarav and Riya absent today" and approves a card; each mark is made by the
  register's own action, so every rule above holds, and Rahat names each
  child too, never a whole Section at once. Undo, for 30 minutes, puts each
  child back as they were: an earlier mark is marked again, and a mark made
  where there was none is taken back. Taking back is the one way a signed-in
  person removes a mark, and the database allows it only for the person's
  own mark, never changed since and with no note, in the half hour after it
  was made, on a day that can still be changed (migration
  `20261104210000_take_back_a_fresh_mark.sql`); the ledger keeps the mark
  taken back. The register itself has no button for it: a wrong tap there
  is put right by tapping the right mark.
- **By voice** (voice V5; [Rahat's voice](voice.md), "Speak the register"),
  where the server can hear, the teacher presses "Speak" and
  calls each child's name with how they are ("Aarav Sharma present, roll 12
  absent"). Each status is made by the register's own action, so every rule
  above holds; a name that fits two children or none marks nobody, and "all
  present" marks nobody either. "Undo" puts each child back as the bar's Undo
  does: an earlier mark is marked again, and a first mark is taken back.
- **A child on leave** ([children's leave](children-leave.md), "The
  register"): when the family told the school a child is away on the day,
  the register has "Approved leave" ready for that child, on the row and in
  one button above the rows, and "Change today's mark to Approved leave" for
  a child already marked absent. Each is the person's own press; Rahat saves
  or changes no mark by itself.
- **Attendance rules for each Class** ([attendance rules](attendance-rules.md),
  the owner's answers of 22 November 2026): the least attendance a Class needs
  in a school year, the board's (75% for Classes 10 and 12 under CBSE) or the
  school's own, set by the admin in School set-up › Attendance rules. A rule
  only informs: it never stops a leave or a mark. Every day away counts as
  away, approved and medical leave included.
- Built in step 5b's first page (PR #199, migration
  `20261001150000_attendance_by_any_teacher.sql`): the register at
  `/<school>/sections/<Section>/attendance`, reached from "Your class: 8-B" in
  "Waiting for you" on the home page, or from the bell, or from "Another Section".

### Tests

- A test belongs to a **teaching group**, for example "Mathematics for 8-B, Unit
  Test 1, out of 25, on 12 July".
- A test can belong to a term, and can be one part of a subject's assessment:
  theory, practical, internal assessment, project or oral. A school can add
  others to that list.
- The design supports numeric, grade-only and descriptive assessment where
  applicable, through scoped scheme versions. Grade scales and descriptive
  criteria arrive later; current tests are scored in marks.
- Test names are the school's own: Unit Test, PT-1, Half-Yearly, Pre-Board.

### Marks

- A test's marks are its teacher's own until the teacher **publishes** it; a
  published test and its marks are frozen, and the teacher **unpublishes** to
  correct one. **Share marks** comes after publishing, and unpublishing
  withdraws it ([the access rule](#the-access-rule-as-decided-on-3-october-2026);
  #64). Teachers add tests and enter marks under Marks in the side menu
  (`app/[school]/marks/`), publish and share them from the test's page, and a
  Class teacher reads their Section's results in "Your Class"
  (`app/[school]/your-class/`); step 1's marks flow, October 2026.
- **Publish with gaps, after a warning** (Harsh, 22 December 2026, audit
  F-268, pick b; migration `20261223045000`): Publish goes ahead while a child
  of the group has no mark, once the teacher answers "Publish anyway?" on the
  test's page ("3 children have no mark. Publish anyway?"). The database
  counts them just before publishing (`test_blanks`), so a blank the open
  page did not know of (a save that failed, a colleague who cleared a mark)
  brings the question back with its number. Those children
  stay blank, never a zero: "No mark yet" on the test's sheet and in the
  Section's results (a dash there still means the child was not in the
  test's group that day), left out of the class average and of a report
  card's totals. The staff's page for the child shows the test with "No mark
  yet" too, so a Class teacher looking at one child does not miss it; the
  database names each blank only to those who see that child's marks
  (`blank_marks_i_see`). The parent's page has no line for it until there is
  a mark (`parent_child_results`, which leaves out a row with only the
  teacher's note). A mark given later follows the rule for
  any published test: unpublish, correct, publish again; the parent then
  reads it as a first mark, from the share that brought it, never as
  "corrected" (`marks.mark_first_given_at`). Until then Publish
  waited for every mark or "absent" (`publish_needs_every_mark`, migration
  `20261030120000`).
- **Every test has the day it was held** (Harsh, 5 December 2026, audit
  F-164): the database refuses a test without one, for everyone (migration
  `20261222190000`), as the marks form and the school loader already did. The
  tests that had none took, once, the day they were made in Rahat (India time),
  inside their session and no later than their marks were due; their marks
  stayed. The rules in this document that speak of "a test with no date"
  (part 5a's closing and leaving) no longer meet one.
- **Marks due by.** A test can carry the day its marks are due
  (`assessments.marks_due_on`), as the principal or another authority gave it
  to the teacher (the owner, 29 October 2026); never before the test is held,
  frozen once published. When it is empty the screens count the date set for
  the exam week the test is in (the school calendar's "Marks due by", the
  owner's answer 4a of 30 October 2026), or else a week after the test, moved
  to the next school day when that is a holiday (`lib/marks/sheet.ts`). When
  the calendar later closes a test's own day, or the day an exam week's marks
  are due, Rahat asks whoever owns it to move it and changes nothing by itself
  ([the re-check](recheck.md), "Everything else dated").
- **Through the Rahat bar** (the bar's pull request 10; the owner's decision
  1a, 4 November 2026), a teacher types "Unit Test 2 maths 3-A: Aarav 18,
  Riya 15, Ishaan absent" and approves a card, "Save these marks"; each mark
  is saved by the mark sheet's own action, so every rule above holds, and only
  for a test the teacher keeps that is not published. Rahat reads the
  person's tests and a test's sheet too. Publish, Unpublish and Share stay the
  teacher's own presses on the test's page, so Rahat never publishes or shares
  a test. Undo, for 30 minutes, puts each child's mark back as it was (a
  number, absent, or none), unless anyone has changed one since.
- **Rahat keeps every release.** Each Publish, Unpublish, Share and Un-share is
  written by the database to `assessment_releases`, with who and when, and never
  changed, so unpublishing no longer loses when parents first saw a test.
  When a mark (a number, or absent) last changed is stamped on it
  (`marks.mark_changed_at`), and when the child's mark was first given
  (`marks.mark_first_given_at`, migration `20261223045000`), so a parent is
  told a mark they saw was corrected, and only that.
- **The class average** comes from the database for the whole group:
  `test_average(test)` for staff who read the test, and, for a confirmed parent,
  `parent_child_results(child)`, which adds when parents first saw each test and
  when a correction to their child's mark reached them. Both leave it empty below
  five marks and count no absent child.
- One mark for each child for each test: a number out of the test's maximum, or
  "absent", as today.
- **A pass decision uses the applicable reviewed scheme.** The school's own
  pass mark (Settings, none until set) draws the pass line on a Section's "How
  it is doing" pages ([part 10](#10-what-the-admin-controls)); it is not a
  universal rule. Decided by Harsh on 5 Dec 2026 (audit F-122): whether a
  school uses a pass mark, and how it groups its children's results, is asked
  during its onboarding week, because schools sort performance in their own
  ways. Not built yet: any grouping other than one pass mark. Step 6 must remove
  hard-coded lines and distinguish school thresholds from mandatory component,
  promotion and board-result requirements. No pass/fail conclusion is drawn
  where the required scheme is unresolved. NextGen's pass criteria are recorded
  in the approved [assessment specification](nextgen-assessment-specification.md)
  (onboarding item 2, completed 29 September 2026), which keeps the Class X
  borderline pass wording as a test case instead of deciding it (#157). The
  older universal 33% demo example is superseded.

### The progress card for the youngest Classes

A school does not test a child in Nursery, LKG or UKG, so those Classes can
keep a **progress card** in place of tests and marks (audit F-162; Harsh, 22
December 2026: "Mrs Das (UKG-A) opens Aarav's progress card, marks a level in
each area, writes a remark, and the parents read it at the end of term. She
never sees a marks screen."). The database part is migration
`20261224080000`; the screens follow it.

- **Off until onboarding switches it on.** The card is a module, "Progress
  card", which only the Rahat team switches on for a school
  ([one Rahat, many loadouts](rahat-product-architecture.md)). While it is on
  it covers every Class up to UKG on the usual list, or up to Class 1 or
  Class 2 when the school chooses (the setting `progress_card_up_to`: 0, 1 or
  2); a Class with no place on the usual list is never covered
  (`progress_card_classes`).
- **Six areas on three levels.** The areas are NCERT's for the foundational
  stage: physical; socio-emotional and ethical; cognitive; language and
  literacy; aesthetic and cultural; positive learning habits. Each takes
  Beginner (Stream), Progressing (Mountain) or Proficient (Sky): CBSE's words
  for NCERT's three levels, shown together. Each area may carry a remark.
- **The Class teacher writes it, a term at a time.** A term's card belongs to
  the Section the child sat in that term (`progress_card_children`: placed in
  it on some day of the term, up to today). Whoever keeps that Section
  (`progress_card_sections`: its Class teacher today while its school year
  lasts) saves the card for a term that has begun (`write_progress_card`), an
  area at a time if she likes, and changes it until she shares the term's
  cards for her Section (`share_progress_cards`). Share sends only a finished
  card, one with a level in all six areas (`progress_card_finished`; Harsh:
  "marks a level in each area"); a remark is her choice in each area, and a
  card not finished stays open for her. A child who moves on before Share (to
  another Section in the term, into the next session on 1 April, or out of
  the school) keeps that term's card with the old Section, whose Class
  teacher still finishes and shares it; in a term split between two Sections
  either Class teacher may, and the card names whoever saved it last. Once
  shared a card is kept as it was, as a shared remark is.
- **A save never wipes a colleague's.** The page sends the moment it read the
  card (`p_seen`); if the card has been saved since, the save is refused
  (`progress_card_stale`, raised as `check_violation`, because the server
  in front of the database, PostgREST 14, runs a call refused with
  `serialization_failure` again without end) and the page reads the card
  again, so two Class teachers of a split term, or two tabs, never overwrite
  each other unseen.
- **Last year's cards stay open, as last year's report cards do.** Once the
  school year is over, whoever was a Section's Class teacher on its last day,
  while still at the school, or the admin, still finishes, reads and shares
  that year's cards (`progress_card_last_year`: only the year just before
  stays open, once it has ended by India's date and while it is not archived;
  the year still running is never "last year", even when the admin has made
  the next one current early). She gets none of last year's other records back, and someone
  who has left the school gets nothing. This was the coordinator's choice of
  23 December 2026, following #1649, not Harsh's own words; the coordinator
  lists it for him.
- **Who reads it.** The child's Class teacher reads her children's cards,
  open or shared, and whoever keeps a Section the cards of its children for
  each term, a child who has moved on included
  (`progress_cards_of_my_sections`). Once shared, whoever sees the child's
  published marks reads it: the principal, and the admin, who sees no card of
  the present year before it is shared and writes none, as with marks (audit
  F-028, F-073); last year's cards are the one exception. A confirmed parent
  reads the shared cards, the latest term first, through
  `parent_child_progress_cards`.
- **No new test in a covered Class.** The database refuses a new test for a
  teaching group in a covered Class (`progress_card_groups`); tests kept there
  before the card was switched on, and their marks, stay as they are and stay
  readable.

### Records are never lost when the structure changes

A Class, Section or teaching group that has attendance or tests recorded under
it cannot be deleted. It can be renamed, and children can be moved out of it;
its records stay where they are.

## 10. What the admin controls

The admin is a **separate kind of account**. It is not a principal with extra
powers, because what the admin does is different from what any other member of
staff does. The admin is the school's control centre in Rahat.

Decided by Harsh on 5 Dec 2026 (audit F-029, F-039): the admin is an account
with its own sign-in, never an ability switched on for a person. Which person
looks after it (a member of staff, or the principal herself) is the school's
own choice, made during its onboarding week; when that person leaves, the
account stays and is handed over to the next person the school names, and
nothing stops them leaving. The principal names that person (Harsh, 16
December 2026: "leave it up to the principal to assign the next person who
takes the responsibility of an admin"), with "Hand on this account" on the
admin account's page on People ([protecting the admin
account](#protecting-the-admin-account)).

The admin **sees and may do anything inside the school** (the owner, 21
November 2026), except for a list of exceptions that grows over time (below);
the first was the case file the Rahat team builds while it sets the school up, which the admin never opens (decision 18,
[adapting the product](adapting-plan.md)). The admin has read every record
since the access rebuild (#64; the owner, 3 October 2026, health included,
which reversed the 22 September 2026 default that kept health from the admin).
Since #1051 that includes a test's marks before they are published, which the
3 October 2026 rule kept as the teacher's working copy. The admin ticks the
children of a teaching group the admin made
([above](#the-children-of-a-group-the-admin-made); the owner, 7 November 2026).

**Decided by Harsh on 5 December 2026 (audit F-041): the rule is worked
backwards.** The admin first sees everything about the school and may change a
great deal; then Rahat keeps a short list of what the admin may not do, which
grows over time. The list so far:

- **the case file** the Rahat team builds while it sets the school up: nobody
  at the school reads what each member of staff said, and the school's decision
  makers read only the finished plan (audit F-027; built: no school account
  holds any right on a case table);
- **a child's personal details**: the name and surname, date of birth, the
  parents' names, emails and phone numbers, the address, blood group, health
  conditions and emergency contact are edited only by the parents, and health
  also by the medical room's teacher, nurse or doctor; the admin sees them and
  may change the rest of a child's record (audit F-001, F-003, F-025;
  [the parents' dashboard](#the-parents-dashboard));
- **what colleagues say to each other one to one, a person's own diary and
  her chats with Rahat** (audit F-041, F-026; built: `requests_i_see()` leaves
  out a conversation the admin is not in, [communication.md](communication.md),
  the admin reads no one else's diary, [memory.md](memory.md), and a chat with
  Rahat is read by its person alone, `rahat_chats_own`); decided by Harsh on
  5 Dec 2026 (audit F-026): the Rahat team opens one of these only to fix a
  problem its person reports, and only that conversation, and a school gets
  no review of one on request;
- **a member of staff's own Workspace documents** (decided by Harsh on 8 Dec
  2026, audit F-041): like her diary, they are hers, so while she is on the
  staff the admin cannot open Mrs Sharma's lesson notes or a draft letter until she shares it or sends it
  to be issued (built: `document_access()` gives the admin nothing of a
  colleague's unshared working document, and the admin's list of what stands
  on a leaver counts her files without naming them; a leaver's files pass on
  by their own rule, [documents.md](documents.md), "A leaver's documents");
- **marks and remarks before they are published or shared**: the admin sees
  only published marks and shared remarks, and never enters or changes a mark
  (audit F-028, F-073). One exception: on a leaving teacher's handover page the
  admin sees every test of a class she hands over that was made by the end of
  her last day, whoever made it, unpublished and planned ones too, with how far its marks have got but
  no child's mark (`handover_class_tests()`); and whoever holds her Class
  teacher part reads how many tests each class of the Section has, held,
  published and to come, never a test's name (`handover_section_tests()`;
  Harsh, 13 December 2026, [leaving.md](leaving.md), "The staff handover
  package").

Not built yet: since #1051 the database lets the admin change a child's
personal details and health (the list below). The marks exception is built
(migration `20261208110000`).

**The access rule keeps a list of the codes the admin holds for the whole
school, whatever the admin's kind says** (`admin_holds()`, migration
`20261124210000`); `has_ability()`, `children_in_scope()` and
`sections_in_scope()` read it, so every check of a listed code, in the database
and on the screens, lets the admin through for every child and Section of the
school. Since #1051 it lists every code a kind can carry, so the admin holds
every code:

- **admitting children** (`pupils.admit`, #1025): the admin admits a child,
  gives parents their sign-ins, records a child leaving, records subject
  choices and does the admissions work, as everyone in the Office does
  (Harsh, 26 December 2026; [departments](departments.md#the-office));
- **a child's record** (#1051, migration `20261124230000`): the child's
  details and family (`pupils.details`, `pupils.family`), their place in a
  Section (`pupils.place`), their health (`health.see`, to read it, since
  migration `20261222040000`; `health.manage` before) and remarks about
  them (`remarks.write`; a subject's remark still needs teaching it). With the
  details come the child's story by date, notes in the admin's own diary,
  messages to colleagues about the child, and notes on record about a child
  or an application, which the admin also alone removes. The exceptions of 5
  December 2026 (above) take a child's personal details and health out of
  what the admin changes (built: migrations `20261221200000`, `20261222040000`);
- **the register and published marks** (#1051, migration `20261125000000`;
  migration `20261208110000`): taking any Section's register and reading it
  (`attendance.mark`, `attendance.see`), and reading every published test
  (`marks.see_published`). A test belongs to a group, and only those who keep
  the group's marks add, change, publish and read it before it is published:
  `groups_i_mark()` is the groups the person teaches today with "enter marks"
  by their own place in the school, and `groups_i_may_mark()`, which the app
  asks of the groups a page or an action is about
  (`groups_i_may_mark_among()`), is the same list. #1051 had added, for the
  admin, every open group and `marks.enter`; Harsh reversed that on 5
  December 2026 (audit F-028, F-073: "Admin has no reason to change marks"),
  so the admin never adds a test, enters, changes or publishes a mark, or
  reads a test before it is published, even for a group the admin teaches.
  Every rule a teacher's writes to a register meet (today and the six
  days before, a child placed in the Section) meets the admin's too. The
  admin reaches a register from the Section's attendance in Classes ("Open
  the register to mark or change it") and a Section's published results from
  its card in Classes.

- **the rest of the school's work** (#1051, migration `20261125010000`):
  notices to parents (`notices.send`), so the admin writes to the parents of
  the whole school, any Class, Section or teaching group and any child, an
  admin who is also an in-charge of some Classes included
  (`notice_whole_school()`), and asks any child's family through a request;
  report cards and certificates (`reports.issue`), which the admin already
  issued by being the admin (decision 8); salaries (`pay.manage`), so the
  admin reads every payslip, records a month and has Salaries in the side
  menu ([pay.md](pay.md)); and the codes of the work Rahat had not built
  then (`documents.capture`, `tasks.review`, `fees.manage`, `transport.manage`,
  `library.manage`), so the admin holds them the day each is built (fees
  and transport since, [fees.md](fees.md), [transport.md](transport.md); the library's
  records since 22 December 2026, [library.md](library.md)).

The admin may do all of this but is not asked to: "Waiting for you" reads the codes the person holds by their
own place in the school (`my_own_codes()`; `ownCodes()` in
`lib/school/staff-actor.ts`) and the groups they keep by teaching
(`groups_i_mark()`), so the admissions work stays the office's there, no
register or test to mark is put to the admin, the home page offers the admin
no "Another Section", and Marks stays out of the admin's
side menu. This is what the owner chose on 5 December 2026 (audit F-151): the
admin's "Waiting for you" and "For your information" show her own jobs, gaps in
the school's set-up and what she should know, and a department's work only
when she is in it, except admissions and a child leaving, which wait for her
only while nobody else in the Office can act, whether or not she is in it
(#1826, migration `20261226120000`). Who receives requests to the office (the Office department, which
a school's first admin is in from the start) is unchanged, and a salary question goes to whoever looks
after salaries by their kind, an ability or a place in Finance
(`pay_office_today()`), and to the admin only when nobody does
(`pay_contact()`).

The [configuration model](school-configuration-model.md) separates applicable
requirements, Rahat capabilities, school choices and records. The three kinds
below describe the existing setup foundations; planned schemes and dated rule
versions extend them without making every board requirement editable.

**1. Settings.** Single choices for the whole school, each with a sensible
default:

- the word for Class (Class, Grade or Standard);
- the word for Section (Section or Division);
- the pass mark (none until set);
- the quiet hours, in which Rahat starts no scheduled work (9 pm to 6 am until
  set);
- who parents may start a message to: every member of staff, or only their
  child's own teachers, the office and the principal (every member of staff
  until set);
- how long a typed answer is offered again to the next person who asks the
  same, in hours from 0 to 168 (36 until set).
- the times families come to a parent-teacher meeting by their child's roll
  number: when the first slot starts, how many roll numbers a slot holds and
  how many minutes it lasts (none until set).

Step 3 stores the first three. The words are used in School set-up at once, and on
the other staff screens as they are rebuilt from step 5. Since 3 November 2026
the pass mark draws the line on a Section's "How it is doing" pages in Classes
(`lib/marks/section-analytics.ts`), and since 27 November 2026 on a Class's
comparison of its Sections (`lib/marks/class-analytics.ts`), and no line while
none is set; step 6 puts
the reviewed scheme for the Class, subject and session in its place where one
applies. The quiet hours are stored since 4 November 2026 (migration
`20261104120000`, the Rahat bar's records); the admin's box for them and the
scheduled tasks that keep them come with the Rahat bar's later pull requests.
Who parents may write to and how long an answer is offered again are stored
since 9 November 2026 (migration `20261110150000`,
requests' records, as `parents_may_message` and `standing_answer_hours`), and
since requests' R14 the admin sets them on Settings: "Who parents can write
to" (a parent's New message offers only the people this allows, through
`request_people()`) and "Teachers' answers given again", in hours, where an
empty box goes back to 36 and an answer already kept keeps the window it was
kept with. Rahat gives a kept answer again only once a checker is switched on
(`STANDING_CHECKER`), and the card says so while none is. The meeting times
are stored as `ptm_times` (migration `20261224175000`, decided by Harsh on 5
December 2026, audit F-286) and set on Settings' "Parent-teacher meetings"
card: each Section counts its own roll numbers, so with 9 am, 15 a slot and
60 minutes the families of roll numbers 1 to 15 of every Section come from
9 am to 10 am, each to their own Class teacher. A slot must end before
midnight: the card says up to which roll number the times reach, and refuses
times where not even the first slot does. A family sees its child's time on
its School calendar and My calendar, and reads it from the Rahat bar, through
`parent_child_ptm_times()`, which hands a confirmed family only its own
child's roll number; the Class teacher sees the list on Your Class, for the
next meeting on the calendar of the Section's own session, with the children
whose roll number is missing, not a whole number or past the last slot apart
(`lib/calendar/ptm-times.ts`, `app/[school]/your-class/ptm.ts`).

**Private visits to the medical room** (`private_visits_from_age`, migration
`20261223200000`; Harsh, 22 December 2026): from which age, 10 to 18, a child
may keep a visit between them and the medical room. None is chosen at first,
and the family is then told of every visit. No screen sets it yet.

**Handing a small child over at the bus stop** (`bus_handover_class`, migration
`20261224030000`; [transport.md](transport.md#the-boarding-record-20261224030000)):
up to which Class, 0 (the classes before Class 1) to 12, a child gets off the
bus home only by being handed to a named person. Class 5 while the school has
not chosen. No screen sets it yet.

More settings are added as they are needed.

**The school's details** sit at the top of Settings: its name, its board and
its UDISE code. The name is the one parents see beside their child. The board
is the school's own words, typed, with a few one-tap suggestions (CBSE, CISCE,
State board, IB, Cambridge, NIOS); no list of boards is built in. The UDISE
code is optional and, when given, is its 11 digits. The board, the UDISE code
and the affiliation number are printed on the cover page of a leaving child's
transfer package. At a CBSE school the board also lets Attendance rules
suggest CBSE's rule, brings the board's circulars, opens Board registration
to the office, and has Rahat ask the families of Classes 9 to 12 from
1 September each year to check their child's details. Only the admin changes
the school's details (#131). The school's web address
(app.userahat.com/dev-school) is set when the Rahat team creates the school
and never changes after, because every link and bookmark depends on it; it is
lowercase letters, digits and hyphens, and never one of Rahat's own page
names, such as `parent` or `sign-in` (#32).

**2. The school's own lists.** Things the school names and orders itself:

- academic sessions and their terms;
- Classes, and each session's Sections;
- subjects, and the subjects taught in each Class;
- kinds of staff account, starting from Rahat's twelve defaults
  ([part 7](#7-four-facts-about-a-teacher));
- post titles (designations), each under the kind it belongs to: every school
  starts with Rahat's usual ones from CBSE schools (PGT, TGT, PRT, NTT, PET for
  a teacher; Principal, Vice Principal, Headmistress, Headmaster, In-charge;
  and so on, [staff-kinds.md](staff-kinds.md#8-presets-and-adding-a-person-decided-3-october-2026)),
  which it renames, stops using or adds to (#225);
- responsibilities beyond Class teacher: every school starts with Rahat's
  presets (In charge of a part of the school, Examination in-charge, Head of
  department, Subject coordinator, Examination duty and others), which it stops
  using or uses again, and adds its own;
- extra parts of a subject's assessment beyond the basic ones;
- kinds of staff leave: every school starts with Rahat's list (Casual 12 a
  year, Medical 10, Maternity 182 days and Paternity 15 days each time, Duty
  leave and Leave without pay), whose days it changes, which it renames, stops
  using or adds to, with the order a sick day is taken from and one person's
  own days, in School set-up › Leave ([leave.md](leave.md)). Decided by Harsh
  on 5 Dec 2026: each school tells Rahat its kinds of leave and their days
  during its onboarding week, so Rahat's list is only where a school starts
  (audit F-277); training or a workshop the school sends a teacher to is
  applied for ahead as Duty leave and costs no leave days, while one she
  chooses for herself she gives as the reason for her absence, and the
  approver decides whether it is paid or unpaid (audit F-178). Not built yet:
  asking each school during its onboarding week, and the approver's
  paid-or-unpaid choice for a training she chose herself.

Only the admin changes these lists.

**3. The same in every school.** A small set of words Rahat needs in order to
work:

- the permission catalogue every kind of account is built from, and the Admin
  kind, which every school has ([staff-kinds.md](staff-kinds.md));
- the responsibility Rahat understands: Class teacher (the co-class teacher
  was retired, #198);
- what happened to a child's place: active, section changed, promoted,
  repeated, withdrawn, completed;
- the basic attendance marks: present, absent, on approved leave, medical
  leave.

A school cannot add attendance marks of its own yet. The owner decided on 23
September 2026 to keep these four (issue #88). Decided by Harsh on 5 Dec 2026
(audit F-047): each school is asked during its onboarding week how it labels
its attendance and how many marks it offers (some have no "exempt" day at
all), and its old records are read by those labels. Not built yet: every
school has these four. Until step 5a the database
would accept a mark the admin added, which the app then refused or dropped;
since 5a it accepts only these four. A school's own marks are designed for
later ([part 13](#designed-now-built-later)).

### How changes are saved

The owner decided on 23 September 2026 (issue #125):

- **The school's settings and structure are saved with a deliberate press.**
  Every form in School set-up has its own Save, and putting the Classes in
  order is saved in one "Save", after the new order has been
  shown.
- **Daily work where one tap is one decision saves as it goes:** attendance
  and marks entry.
- **Anything a parent will see needs its own deliberate press** to share it.

### Who does what

| Task | Who |
|---|---|
| Set up sessions, Classes, Sections, subjects and settings | The admin |
| Add a member of staff: their account kind, post title and what they do (#225) | The admin (from step 4) |
| Decide who teaches what, and assign Class teachers | The admin |
| See the school's set-up, including who the Class teachers are | Every member of staff |
| See a member of staff's page: Part A, her work in the school's records, and Part B, what Rahat has learned about how she works | Every employee of the school, never her pay, why she was on leave or which kind, or a home address (Harsh, 14 December 2026, replacing audit F-089's "that person and the people above them"); only she deletes a Part B line, and only she has "Request change", which asks the admin to change Part A ([memory.md](memory.md), section 8) |
| Set up admissions: which session takes applications, and each Class's waiting-list switch, new seats, streams and age rule | The office and the admin both (the owner, 5 October 2026), on the "Admissions settings" page ([admissions.md](admissions.md), step 2) |
| Admit a new child and place them in a Section | The office (the owner, 3 October 2026), and the admin since #1025 (the owner, 21 November 2026), on the "Admit a child" page (Students). The rest of the paperless admissions journey, from the parent's QR form to the child's teachers, is planned in [admissions.md](admissions.md) |
| Move children into the new year's Sections, or between Sections | Whoever holds the Section allotment responsibility for those Classes, a person the admin chooses (the owner, 3 October 2026; any kind of employee, 22 December 2026), and the admin; "Move" on a child's record moves one to another Section of the Class mid-year (`MoveSection.tsx`, docs/build-plan.md, 4.1); next year's lists are arranged on Next year's Sections (part 8, `app/[school]/next-year/`) |
| Record subject choices in Classes IX to XII | The child's Class teacher and the office, and the admin since #1025; no screen does it yet |
| Take or correct a Section's attendance, for the last seven days | The Section's Class teacher and the admin; today only, the teacher named for the day (someone on the Teacher or the Principal kind of account), the teacher who took on the Class teacher's or the admin's cover request, and, while it is still not taken, the first teacher to teach the Section that day; a principal only as one of these (audit F-046, F-261, F-266, decided by Harsh on 5 and 8 December 2026; migrations 20261208100000 and 20261208190000; [part 9](#attendance)). Rahat records who marked each child |
| Add tests and enter marks | Whoever teaches the group and holds "Enter marks": by default the Teacher kind, and since 20261128000000 the Principal kind for the groups she teaches (the owner, 27 November 2026); never the admin, who sees published marks only (the owner, 5 December 2026, audit F-028, F-073, in place of #1051; migration `20261208110000`) |
| See a Section's attendance | Every kind that ticks it: by default the principal, teachers, the counsellor and the office; and the admin, who sees every record |
| A child's details, family, health, and published marks | [The access rule](#the-access-rule-as-decided-on-3-october-2026), in force since #64 |

The database holds these rules itself: attendance, tests, marks and health
since #64, and admitting a child, placing and moving children, subject choices
and the family's records since the access rule's tidy-up (migration
`20261003230000_access_rule_tidy_up.sql`). The office admits a child on the
"Admit a child" page ([admissions.md](admissions.md), step 1); whoever holds
the Section allotment responsibility for the Class, or the admin, moves a child
to another Section mid-year with "Move" on the child's record. A move from
today is made at once; a later day, up to 60 days ahead (`MOVE_DAYS_AHEAD` in
`lib/school/section-move.ts`), plans it. A move for a later day is a plan, not
a place (migration `20261222215000`): the form saves it with
`plan_section_move()`, nothing about the child's
place changes before the day, so the family's pages show the Section the child
is in, and the hourly `pg_cron` job `rahat-section-moves` makes it with
`move_student()` at five past midnight in India on its day
(`carry_out_section_moves()`). At that moment the database checks again: a
child whose record is archived, a place changed since, or a school year that
has ended calls the plan off, with the reason kept on it; a move it refuses (attendance already taken in the old Section
that day) keeps waiting, with the refusal and the number of tries for its
planner to see, and a later run makes it from its own day, while the other
moves due that day are made. Removing the Section a plan waits for calls the
plan off at once (`section_gone`). Anyone who could plan it may call a waiting
plan off before its day (`call_off_section_move()`), and only they may replace
it with a second plan. While it waits, nobody signed in moves the child or
gives them another place that school year until it is called off
(`move_is_planned`; a place in another school year, such as next year's
Section, is not held), and a save that ends the place it starts from is
refused, at its end, unless whoever made it could call the plan off
(`enrollments_place_ended_under_a_plan`); so nobody else ends a plan they could
not call off. Recording that the child leaves the school calls the plan off at
once (`left`), so the office's leaving goes through while the office ending the
place alone does not, and a child admitted again before the plan's day is
placed like any other. These checks hold where places are written as well as
in `move_student()` (`enrollments_keep_planned_moves`, after the guard on
places, so a place outside the year or overlapping another is still refused in
those words; a write the table rules refuse is left to them), and a move and a
plan for the same child made at the same moment wait for each other
(`enrollments_child_turn`). The school's staff read plans as they read places
(`section_move_plans`), never a family, and nobody signed in writes one
directly, moves a child from a later day, or adds a second place in a school
year from a later day (`move_ahead_is_planned`); a child's first place of a
year, or of an admission after coming back, may start on any day. While a plan
waits, the child's record says "Moves to 6-A from <day>" to every member of
staff, with the reason Rahat could not make it yet if a run was refused, offers
"Call off" (which asks first) instead of the form to whoever could plan it, and
says for 30 days that a plan was called off and why (that the child is leaving
only to whoever may read their admission), until another plan waits or
the child has been moved since. The admit page counts a child planned to join a
Section in its seats and next roll number.

### Protecting the admin account

- Only an admin of a school can make another admin, or change or remove one.
- No one can make themselves an admin.
- Only an admin can give someone an account kind, change it, or take it away:
  adding or removing staff, and turning a teacher into office staff, are the
  admin's. Only the admin changes another member of staff's name, email or
  phone (Harsh, 5 Dec 2026, audit F-031): `staff_update_admin` (migration
  `20261208140000`) puts a colleague's row out of the principal's and the
  office's reach, and everyone still changes their own on My details
  (`staff_update_self`).
- The last admin of a school can never be removed through Rahat. Only the Rahat
  team, working directly on the database, can do that, even when that admin is
  the only person in the Office ([departments](departments.md), "Never empty").
  Decided by Harsh on 5 Dec 2026 (audit F-039): the account stays when the
  person looking after it leaves and is handed to the next person the school
  names. So an admin account is given a last day only while another admin
  account of the school is in use with none (hint `admin_account_stays`,
  migration `20261223150000`): the Staff page says to hand it on instead,
  and, while Hand on is not shown, to make the next person an admin first.
  An admin account with a last day does not count as the one that keeps the
  school's admin: while Anita's account has a last day, the school's only
  other admin account cannot be made a teacher's, lose its sign-in or be
  removed, so the school is never left with none from her last day on
  (#1968, migration `20261227110000`).
- **Handing the account on** (migration `20261223150000`; Harsh, 16 December
  2026; `app/actions/admin-hand-on.ts`). Built, and not shown to schools until
  the next pull request switches it on with user journey 34 (`HAND_ON_OPEN`
  in `lib/staff-page/hand-on.ts`); an admin account takes no leave, so there
  is no leave balance to restart. On the
  admin account's page on People, the principal in force, or another admin
  but never the account's own holder, types the next person's name and an
  address of theirs that signs in to nothing else in Rahat, and presses Hand
  on (`hand_on_admin_account()`; the page asks `admin_hand_on_offered()`
  whether to show it). The account stays the same account: its working files
  and drafts, the notices it sent, its conversations with families, the Office
  and departments, the school's settings and every record it made go on with
  it. What was the person before's own does not pass (the coordinator's
  reading of audit F-026 and E8b, 8 December 2026, and of the rule that a
  leaver's diary and chats never pass on, 22 December 2026): their diary,
  chats with Rahat, cards, scheduled tasks, own skills and skill offers,
  reminders, habit records and what Rahat learned about how they work are
  erased at once, as for a leaver ([leaving](leaving.md), "When the admin
  account is handed on"); their saved signature stays kept but closed to the
  next holder (`staff.held_since`, `in_my_time()`). Open one-to-one
  conversations with colleagues and the account's own salary questions are
  closed with a Rahat line naming both people, and the next holder sees none
  of the one-to-one messages from before. The next holder's own pay starts
  with the first month that begins on or after the hand-over
  (`my_own_pay_from()`). In the same database step the sign-in moves to the
  new address, anything pending on it is cleared and the account is signed
  out on every device, so nothing is left half done; a sign-in the person
  before finished in that same second is ended by Rahat's server straight
  after (`admin_hand_on_settle()`). Rahat then emails both
  addresses and removes the old diary's Supermemory copies; a note or a
  removal its server did not finish is done by Rahat's clock
  (`admin_hand_ons_to_finish()`).
  An account whose sign-in also opens another account (staff at another
  school, a driver's or marshal's bus sign-in anywhere, or a family's) is not
  handed on. Should School Two be saving that sign-in at the very moment of
  the hand-over, one waits for the other: a save that finished first stops
  the hand-over, and one that comes after it is refused while it still names
  the old address (`handed_on_sign_in_guard()`), so Kavita's sign-in never
  gets a place at School Two under Anita's name.

### How a school gets its first admin

When a school joins, the Rahat team creates its first admin account or
accounts, for example one for the principal and one for the vice principal,
each separate from their own sign-in. Who looks after the admin account is
asked during the school's onboarding week (the owner, 5 December 2026, audit
F-029). On the live system that is one careful,
approved step. After that, only the school's own admins make admins.

Before the first real school joins, this becomes one Rahat-team command,
`school:create`, which creates the school, the admin's sign-in (ready to use)
and the admin's staff record, and refuses to make a duplicate. Every run on the
live system still needs the owner's approval (issue #95, and the "Before the
first real school" checklist, issue #135). No screen can make a school's first
admin.

## 11. Never hard-coded

These must not become permanent application-wide constants. A school controls
its permitted choices; verified CBSE and other applicable requirements constrain
them through dated versions. Current storage and planned enforcement differ.
Since 5 December 2026 a board's rules inform and never enforce: Rahat tells the
school where it may be deviating ([part 2](#2-the-one-idea); audit F-158;
built for attendance rules).

| Never assumed | Why it is not true everywhere | Where it lives instead |
|---|---|---|
| Every session can use arbitrary dates, or April–March has no exceptions | CBSE Aff-07/2023 sets the ordinary 1 April–31 March baseline; the Ministry of Education recognises some winter-bound exceptions. | [Configuration foundation F1](school-configuration-model.md#the-five-cbse-foundations): verified applicability and school-specific exception review. Current code still accepts school-entered dates. Teaching days and exam dates remain separate. |
| The pre-primary Classes are Nursery, LKG and UKG | Some schools say KG or Pre-Nursery. States are moving to Balvatika at different speeds. | The school's list of Classes |
| The words "Class" and "Section" | Schools also say Grade or Standard, and Division | Two admin settings |
| 40 children per Section | Capacity requirements can have conditions and exceptions; a single number is insufficient. | Current capacity is advisory. Future activation checks use verified applicable requirements without deleting existing pupils or records. |
| One Class teacher per Section | Co-class teachers, shared duties and mid-session changes are all normal | Class-teacher responsibilities, each with dates. Since the owner's decision of 3 October 2026 a Section has one at a time and a change mid-session is a dated handover; Rahat has no co-class teacher, and other shared duties are the school's own responsibilities. One is the default: a school that runs two equal Class teachers asks the Rahat team, which builds it for that school (the owner, 5 December 2026, audit F-127) |
| Three streams: Science, Commerce, Humanities | CBSE sets subjects and the rules for combining them, not streams. Schools package subjects very differently. | An optional label. The child's subjects decide. |
| Behaviour from a board name alone | CBSE is the current focus, but text alone cannot identify affiliation, Class/course applicability or the correct historical version. | Board text remains in Settings; verified requirement context and course mapping are planned. |
| A timeless board subject scheme | CBSE schemes and transitional provisions change by Class, course and session. | Dated requirements constrain Class/session offerings and individual choices; school labels remain separate. |
| PRT, TGT and PGT | Formal in some systems, such as Kendriya Vidyalayas, not everywhere | The school's list of designations |
| Test names (Unit Test, PT, Half-Yearly) | Every school has its own assessment calendar | Typed by the teacher. Since step 5a, parts of assessment come from a list the school can extend. |
| A universal pass mark | One percentage cannot express all subject components, school promotion criteria and board results. Until step 6, a Section's "How it is doing" pages draw the school's own single pass mark, and none while it is unset ([part 15](#15-the-transition)). | Reviewed scoped schemes; the existing scalar cannot override mandatory requirements. See the unresolved source interpretation in the configuration model. |
| A universal attendance threshold for all Classes and years | The checked 4 August 2025 circular reiterates 75% for Class X/XII board eligibility in 2025–26, with a shortage process. | [Configuration foundation F4](school-configuration-model.md#the-five-cbse-foundations): versioned eligibility rules and authority decisions; preserve actual attendance and submitted evidence. Built: a rule for each Class and school year, the board's or the school's own ([attendance rules](attendance-rules.md)). |
| One report-card format | Required content and permitted layouts depend on the applicable scheme. | School templates within applicable requirements, with stable issued versions. |
| "The next Class is this Class plus one" | Children repeat, and whether a child in Classes I to VIII can be held back depends on the state. The school orders its own Classes. | Chosen for each child at promotion |
| Attendance once a day | Some schools take it every period | Once a day at first. Each mark will record which part of the day it covers. |

## 12. The model in plain words

A **school** runs one **academic session** at a time, and each session is split
into **terms**. The school has its own ordered list of **Classes**, and in each
session each Class has one or more **Sections**.

A **student** is one lasting person with one or more **admissions** to the
school. In each session the student has a **place in a Section**, with dates and
a roll number.

The school keeps a list of **subjects**. For each session it says which
**subjects are taught in each Class**, and which of them children choose. The
children who are actually taught together form **teaching groups**, drawn from
one Section or several. A child's **subject memberships** say which subjects
they study each session and, once it is set, which teaching group teaches them.

Each member of **staff** has an account kind, can have a **designation**, has
**teaching assignments** to teaching groups, and can hold **responsibilities**
such as Class teacher of a Section.

**Attendance** is one mark per child per day, kept with their Section, taken
by the Class teacher or whoever stands in for her (audit F-046), who Rahat
records. **Tests**
belong to a teaching group, and **marks** belong to a test and a child.
**Settings** hold the school's choices. A **parent** is linked to their child,
and sees the child's records through that link, not through a Section.

| Thing | Belongs to | How many | When it changes |
|---|---|---|---|
| Student | The school | One record for each child | Details are corrected; the child stays the same |
| Academic session | The school | Many over the years; the admin chooses the current one | Corrected: its dates are set by the admin |
| Term | A session | As many as the school uses | Corrected: its dates are set by the admin |
| Class | The school | The school's own list | Corrected: renamed or reordered |
| Section | A Class, in one session | One or more for each Class in each session | Added mid-session; corrected when renamed |
| Admission | A student, at the school | One open at a time. Coming back is a new admission. | Dated: ends when the child leaves |
| Place in a Section | A student and a Section | One current place per session | Dated |
| Subject | The school | The school's own list | Corrected, rarely |
| Subject taught in a Class | A Class and a subject, in one session | Set each session | Set again each session |
| Teaching group | A subject, in one session, drawing from one or more Sections | Many | Its members and teachers are dated |
| Subject membership | A student and a subject, in one session, usually with a teaching group | Many for each child | Dated |
| Teaching assignment | A teacher and a teaching group | A group can have several teachers | Dated |
| Responsibility | A teacher, and a Section, Class or subject where it applies | Any number | Dated |
| Attendance mark | A student, a Section and a day | One for each part of the day | Corrected |
| Test | A teaching group, and a term where it applies | Many | Corrected |
| Mark | A test and a student | One | Corrected |
| Setting | The school | One value for each setting | Changed by the admin |

**Dated** means the old entry ends and a new one begins, so the history stays.
**Corrected** means the entry is simply fixed.

## 13. Built now and later

### The rebuild, step by step

Each step is its own piece of work. The owner looks at each one before the next
starts. When a step is finished, it updates this table and marks the lines of
[part 15](#15-the-transition) that it has made untrue.

| Step | What it builds | Changes the live database? | Status |
|---|---|---|---|
| 1 | This document | No | Done (PR #70) |
| 2 | The admin account, and a "School set-up" area for it | Yes, with the owner's approval | Done (PR #117) |
| 3 | Sessions, terms, Classes, Sections, subjects, the subjects taught in each Class, and settings (the words for Class and Section, and the pass mark, which takes effect in step 6) | Yes, with the owner's approval | Done (PR #124); the school's details and putting Classes in order followed without a database change (PR #134) |
| 4 | Designations, Class teachers and other responsibilities, teaching groups, a "Who teaches what" screen, and a Staff screen where the admin adds staff | Yes, with the owner's approval | Done, both on the live system since 30 September 2026. 4a (PR #178): the school's own kinds of account, designations, the Staff screen, add-staff sign-in and welcome email, sign out everywhere ([staff-kinds.md](staff-kinds.md)). 4b (PR #179): teaching groups made by Rahat for every subject taught to a whole Section and by the admin for the rest, teaching assignments, Class teachers and the school's other responsibilities on the Staff screen, and the "Who teaches what" screen (migration `20260930120000_teaching_groups_and_responsibilities.sql`) |
| 5 | Children placed in, moved between and withdrawn from Sections; attendance and tests move onto Sections and teaching groups; old classes removed; a new staff home page. Details in [part 15](#15-the-transition) and [below](#what-each-remaining-step-must-also-do). | Yes, with the owner's approval, in three parts: 5a, the records, which drops the old classes and carries nothing across; 5b, the rebuilt screens, one page at a time, each page with the database change it needs; 5c, the database tidy-up (#47) | 5a done (PR #195, migration `20261001120000_records_on_sections.sql`): admissions, places, subject memberships, attendance and tests on the new model, the old class tables and pages removed. 5b's first page, the attendance register and the home page that leads to it (PR #199, migration `20261001150000_attendance_by_any_teacher.sql`). 5c not started |
| 6 | The subject-choices grid for Classes IX to XII, and the stream or combination label on each child's place. Applicable reviewed assessment schemes replace the school's single pass mark, which draws the line on a Section's "How it is doing" pages; the existing scalar alone is insufficient. Exports use the Section and subjects. | Reassess when scoped schemes are implemented | Not started |
| 7 | Importing a list of children into a Section, recognising children already on the school's list | No | Not started |
| 8 | A complete NextGen rehearsal on the local copy: a private CBSE school in Delhi, Balvatika-I to Class XII, with six sessions of history (2021-22 through 2026-27; the sixth, the real current session, added by the founder on 15 October 2026, with records stopping on 31 March 2027). Each Class has Sections A-E, starting with 35 children each. The [onboarding checklist](school-onboarding-plan.md) records the agreed scope and open choices. Putting it on the live system would be a separate, approved step. | No | Not started |
| 9 | The first admin account or accounts on the live system | Yes: one data change, with the owner's approval | Not started |

The parents' dashboard resumes after step 5
([below](#the-parents-dashboard)).

NextGen's school brief was approved on 29 September 2026. Its offline data
was generated in its own session on 12–13 October 2026, ahead of the done-gate
of the pre-load sequence in the [onboarding checklist](school-onboarding-plan.md)
("The sequence before loading"), by the founder's order of 9 October 2026; a
second version adding 2026-27 follows the founder's decision of 15 October 2026.
Loading each part waits for a supported, verified destination; step 8 is the
complete local rehearsal. The checklist also covers general document
and interview intake and further configurable operations. It preserves the
requirements below and does not mark them implemented.
NextGen supplies one example configuration and dataset. Its school brief does
not define or limit Rahat's reusable configurable capabilities.

### What each remaining step must also do

On 23 September 2026 the owner went through every open issue. Where an issue's
real fix belongs to a step of this rebuild, the requirement was written here and
the issue was closed, pointing at its line. Each line names the issue it came
from, where the history and the code references are kept.

**Step 4 (done: 4a, PR #178, and 4b, PR #179)**

- **Adding staff.** Built in 4a. The admin's Staff screen adds a member of
  staff: name, email and kind of account. Rahat creates the person's sign-in
  ready to use (they sign in with a six-digit code, never a link) and sends a
  plain welcome email, with no link in it, through Rahat's email provider,
  Resend. This reversed the owner's decision of 22 September 2026 to leave
  staff sign-ins out of the rebuild (#95). A school's first admin is still
  made by the Rahat team ([part 10](#how-a-school-gets-its-first-admin)).
- **Signing a staff member out.** Built in 4a. On a staff member's row the
  admin can "Sign out", for a lost phone or a person who
  has left (the owner's decision, 23 September 2026). The server checks again
  that the person asking is an admin of that same school and the staff member
  belongs to it, so an admin of another school is refused. Removing a staff
  member ends their sessions too. Parents are not included (#137).
- **The access rule's questions.** Step 4a's pull request (#178) put the six
  open questions of the access rule to the owner; the answers are still open
  on #64.

**Step 5 (5a done, PR #195; 5b under way, page by page; 5c to come)**

5a built the database half of each line below; what is left for a screen is
5b's, named on the line. The owner decided on 1 October 2026 that 5b is built
one page at a time, each finished and shown before the next is chosen; the
first page is the attendance register (PR #199).

Children and their records:

- **Finding a child before adding one.** Adding a child looks for them among
  the school's children first, and the same real child entered twice is listed
  for someone to decide ([part 4](#4-five-facts-about-a-student); #76). 5a:
  an admission number another child holds is refused, and a child already on
  the list is admitted again rather than added twice (`admit_student`). Since
  the "Admit a child" page ([admissions.md](admissions.md), step 1), the
  office's form looks first (`possible_same_child`): the same admission
  number is refused with the other child's name, and a child with the same
  name and date of birth is shown for the office to confirm. A list of
  possible duplicates already on the register is still to come.
- **Children not yet in a Section.** The school's list shows who is "Not placed
  in a Section", with a "Place in a Section" action. A child who arrived from an
  uploaded form is placed this way (#77). 5a: a child can be admitted with no
  place, and `place_student` places them; the list and the action are 5b.
- **Leaving a Section is not leaving the school.** Taking a child out of a
  Section ends only that place, with its date. Withdrawing a child from the
  school is a separate action that asks for a date and a reason. A parent still
  sees a child whose place has ended (#78). Built in 5a: `end_enrollment` ends
  a place, marked "withdrawn" from that Section while the admission stays
  open; `withdraw_student` ends the place and the admission with the last day
  and the reason, and with them the child's memberships of the groups they
  were ticked into ([below](#the-children-of-a-group-the-admin-made)). The
  parent functions list the child, marked as left, until the school's days
  after the last day (90 unless it chose another number,
  `family_leaver_access_days`, 20261223140000), and no longer after that
  (20261202200000; `docs/leaving.md`). The screens are
  5b; withdrawing is "Record leaving" on the child's record (documents'
  signing, S3), and a wrong last day is put right there with "Correct"
  (`correct_last_day`, #1871; `docs/leaving.md`, "Correcting a child's last
  day").
- **A child is never deleted.** Adding a child becomes one database step, so
  Rahat never has to delete a child it added only half way. Then nobody signed
  in may delete a child: a child leaves the school by the dated withdrawal
  above. A child's marks, attendance, places and parent links are no longer
  deleted along with the child (`on delete restrict`), as for tests below. A
  form's record can be changed only by the form reader and the Tasks screen,
  and never deleted (#146). Built in 5a. The form reader runs under the
  person's own sign-in, so the database cannot tell it from a direct request
  by the same person: it admits only the kinds that use forms, and nobody
  deletes a form or changes its link to a child. (The form reader was parked
  on 2 October 2026, #210: nothing in the app runs it now.)
- **Admission numbers.** Two children of one school never share one (blanks
  are allowed); a child who comes back keeps theirs; a child's numbers are one
  of a fixed set of kinds ([part 4](#numbers-that-identify-a-child); #86).
  Built in 5a: the number stays on the child, compared the way the form
  reader compares it (spaces and capitals do not make a new number).
- **Old values are kept.** Correcting a child's details keeps the old values in
  Rahat's history, as corrected marks and attendance already do (#98). Built
  in 5a, for a child's details, admissions and places. Decided by Harsh on 5
  Dec 2026 (audit F-010): the history keeps the old value, the new one, who
  changed it and when, and no reason is asked (Kabir's mother changes his date
  of birth from 12 March to 21 March; the record shows both dates, her name
  and the day). Not built yet: the history names only a member of staff, and
  parents cannot correct details yet.
- **The Class a child joins, not "primary or secondary".** When a new child
  arrives from an uploaded form, the office chooses the Class the child joins,
  in place of today's primary-or-secondary question
  ([part 14](#14-the-internal-division); #84). Built in 5a, on the Tasks
  screen, which was parked with the paperwork pipeline (#210). Decided by Harsh on 5
  Dec 2026 (audit F-095): the paperwork pipeline for a school's onboarding
  week stays on hold, and is separate from the everyday upload that lets any
  member of staff put an image, a PDF, a Word or an Excel file into Rahat for
  it to read ([documents.md](documents.md), "Uploads and reading files").
- **One place per child in a parent's list.** A parent confirming their
  children sees each child once, by the child's place in the school's current
  session, with a test in the tenant-isolation suite (#66). Built in 5a.
- **A teacher's uploaded form.** When a teacher's upload creates a new child,
  the form's double-check tasks are linked to that child (#110). Built in 5a:
  the link from the form to the child pins them in the database, so a
  teacher's commit links them too.

Attendance, tests and marks:

- **The child must be in the Section.** The database checks that a child being
  given attendance or a mark is in that Section or teaching group, not only in
  the same school (#87). Built in 5a.
- **Four attendance marks.** The database accepts only the four basic
  attendance marks and the two mark statuses (a mark given, or absent), so it
  can no longer accept a mark the app would refuse or drop
  ([part 10](#10-what-the-admin-controls); #88). Built in 5a.
- **A test is deleted only before it was ever published** (Harsh, 22
  December 2026, audit F-268, pick c: "any time before it's published"):
  the test's own teacher deletes it from its page, after a question that
  names how many marks go with it ("Delete Unit test 2? Its 12 marks go with
  it, for good."), and its marks go too (`delete_test()`, migration
  `20261223045000`). A test that was ever published, even if unpublished
  since to correct a mark, is kept for good (hint `test_was_published`), and
  no other path deletes a test or loses its marks. Only a teacher of the
  test's teaching group can add or change its tests (#73).
- **Notes.** The attendance and marks screens let a teacher add a short note.
  Saving without a note keeps the note already there (#99). Built for
  attendance on the register (PR #199): a note is saved on its own, so a tap
  never wipes it. Marks: with the marks page.
- **Counting days.** Attendance on the staff screens counts one answer per
  child per day, for the current session, by the rule the parents' page uses
  (#83). Since 5a the database holds one mark per child per day; the register
  counts the day's answers (PR #199). A child's totals for the session come
  with the child's page.

Who reaches what:

- **The school's own kinds reach only what they need.** Since step 4a, staff on
  the Accounts, Medical, Library and laboratory, Transport and school-added
  kinds passed the older "any member of the school" rules on old classes, tests,
  uploaded-form records, their links and the documents bucket. The rebuilt
  rules admit only the kinds that need each record, with tenant-isolation tests
  for a school-added kind (the owner's decision of 1 October 2026: fixed in
  step 5, before any school's data is loaded; #187). Built in 5a: tests, forms,
  their links, the scans in the documents bucket, and every new record table
  admit only the five original kinds, and a teaching assignment gives a
  school's own kind no records. The bucket's two rules are applied to the live
  system by hand ([operations](operations.md#the-documents-bucket)). Still open
  to every member of staff, as before: the school's name, the staff list with
  email addresses, the school's lists (vocab) and adding a line to the ledger
  (#64).
- **A kind's ticks take effect.** Done with the access rebuild (#64, #186;
  migration `20261003180000_access_rule_in_force.sql`): the database decides
  attendance, tests, marks and health from a kind's ticks and reach, a
  person's abilities and their responsibilities, and the pages ask it the
  same (`my_codes`, `codes_for_child`, `codes_for_section`). The admin changes
  any kind's ticks, Rahat's defaults included, with "Restore default"
  ([staff-kinds.md](staff-kinds.md#4-the-default-kinds)). The attendance codes
  became "take any Section's attendance" and "see any Section's attendance".

Screens (5b, except where a line says otherwise):

- **The school comes from the address.** Every staff page's address already
  names the school. An address with a mistyped school shows "This page
  doesn't exist". A school that exists but that the person does not belong to
  answers honestly (#228, the owner, 3 October 2026): "This page belongs to a
  school you don't work at." to another school's staff, "This page is for the
  school's staff." to a parent, each saying who they are signed in as; it
  names nothing about that school.
- **Staff who have left.** From the day after a person's "left on" date, every
  page of that school tells them "Your time at <school> ended on <date>."
  instead of showing it (the owner, 3 October 2026). Since #64 the database
  gives them no child's record from that day, and since #307 (26 October
  2026) nothing of the school either: not its own row, its staff list or its
  lists, and no line in the ledger. They still read their own staff row, and
  `my_schools()` names the school, so the page can say so. School set-up already reads and writes the
  school in its address. Step 5 makes every other staff page and action do
  the same, never using the signed-in person's first school, with a test of
  one person in two schools (#34). The home page, the attendance register and
  their actions do since PR #199 (`lib/school/staff-actor.ts`, tested with one
  person in two schools), and the list of children and a child's page since
  #209. Documents and Tasks went with the parked paperwork pipeline (#210), so
  no staff page uses the person's first school any more. Since #312 the
  `/app` entry does not either: a person on the staff of several schools goes
  to the one a remembered address names, or chooses (`app/app/entry.ts`).
- **Reads that cannot be cut short.** A page reads only what it shows (a
  child's page reads that child's marks, not the whole school's), so the
  database's 1,000-row limit on one request never quietly cuts a list short, and every
  read that fails shows an error instead of an empty page (#75).
- **"Does this still exist?" checks tell a failed read apart.** When an action
  checks that a Class, Section, teaching group, test or child still exists and
  the read fails, it answers "Couldn't reach Rahat just now. Try again.", never
  "That class doesn't exist" or "That student isn't in this class". This
  covers the rebuilt attendance, tests, marks and children actions, and the
  Tasks screen's attaching a form to a child (#142).
- **A new staff home page** ("Class teacher of…", "What you teach"), plain and
  clear, with **no tour** (the owner's decision, 23 September 2026; #81).
  Teachers no longer create classes: the admin assigns them in step 4's "Who
  teaches what". The old tour and the empty "Add your first class" page go
  (#80). 5a: the home page says what the person holds today, as plain text,
  and the tour and "Add your first class" are gone. 5b's first page (PR #199):
  "Your class: 8-B" (the owner's heading) with today's attendance so far and
  "Take attendance"; for every teacher, "Another Section";
  no co-class teacher. "What you teach" stays plain text until the
  teaching-group pages (which left the build plan on 20 November 2026,
  `docs/build-plan.md`, decision 13). On 26 October 2026 it became part of "Your
  responsibilities" on every staff home page: "Subject teacher, Mathematics"
  with the Sections taught, beside "Class teacher of 8-B" and the person's
  other responsibilities (`app/[school]/my-responsibilities.ts`). On 27
  October 2026 "Your class: 8-B" became an item of "Waiting for you", until
  every child is marked, and "Another Section" a small
  action under it (`lib/waiting/register-item.ts`; the build plan, decision 3).
- **The old class screens go**, with their untrue sentences and the old
  new-class form that let a Class number be left blank (#85, #79). Done in
  5a: the owner decided on 1 October 2026 that 5a's pull request removes the
  old class pages, their actions, the marks export, the results analysis, the
  roster import and the remark drafter, so the app builds without the old
  tables. 5b brings Section and teaching-group pages and the export back on
  the new model (Section pages came; teaching-group pages left the build plan
  on 20 November 2026); importing a list of children is step 7. The remark drafter
  did not come back: it was retired on 30 October 2026, when the owner decided
  that no AI writes a remark.
- **The rebuilt screens follow School set-up.** They use the whole width, with
  the shared page gutter (#94); error text and form-field edges are dark enough
  to read against the pink backgrounds (#120); and after a save or a removal,
  the keyboard focus stays where the person was working (#121). A row of tabs
  across a Section's pages is named for a screen reader and marks the page the
  person is on, as the old class tabs were (#105).
- **A detail read from a form says so everywhere.** Every page that shows a
  child's details marks a value read from an uploaded form "unconfirmed", as
  the child's page under Students does. The old class pages showed them with
  no tag; they went in 5a (#190).

Step 5c, the database's tidy-up: index the foreign keys that are left
without one, merge the overlapping read rules, make every rule apply only to
signed-in people, and run Supabase's advisor again (#47).

**Step 6**

- **The applicable pass decision.** Replace the school's single pass mark on a
  Section's "How it is doing" pages in Classes with the reviewed scheme for the
  Class, subject and session (#82).
  A school setting cannot override a mandatory requirement. Do not draw a pass
  line where the required scheme is unresolved; keep raw scores available.
  Whether a school uses a pass mark at all, and how it groups its children's
  results, is asked during its onboarding week (the owner, 5 December 2026,
  audit F-122).
- **Exported marks files say what they are.** The Excel file gets a title row
  with the Section, subject and test. File names include the subject, and keep
  names written in Hindi or another script instead of falling back to "class"
  (#91).

**Step 7**

- **Dates in an imported list.** Importing reads the usual Indian ways of
  writing a date (DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, and YYYY-MM-DD), marks a
  date it cannot read in the review table, never saves a date that could not be
  read as a silent blank, and says afterwards how many dates were left empty
  (#109).

**With the parents' dashboard, after step 5**

- **Schools add parents** (#3). Like staff: the parent's sign-in is created
  ready to use, they sign in with a six-digit code, and Rahat sends a plain
  welcome email with no link. The school's office sees when a parent has said
  "This isn't my family". Built for a child admitted from an application
  ([admissions.md](admissions.md), step 9) and one admitted directly (step
  9b), and the office corrects, moves or takes away a parent's sign-in on the
  child's record (step 9a).
- **Parents confirm and correct their child's details** in Rahat, and a
  change takes effect when the parent saves it, with no approval by the office
  (the owner's decision, 23 September 2026; #112). Which details are the
  family's alone, and how a correction and a confirmation work, the owner
  settled on 5 December 2026 ([below](#the-parents-dashboard), "A child's
  personal details are the family's"). In Classes XI and XII they
  also confirm their child's subjects (#127).
- **The staff performance chart** is rebuilt on the same phone-friendly chart
  layout as the parents' chart (#92).

### The parents' dashboard

Agreed with the owner on 21 September 2026: five builds and then a research
step, one at a time, each looked at by the owner before the next starts. Web
first, then Android, then iOS. For each child a parent will see attendance,
every mark so far, a line chart of the child's performance (this session,
with a switch to every session), the teacher's remarks, the school's notices,
and news chosen for the child's Class.

| Build | What it adds | Status |
|---|---|---|
| 1 | A page for each child: attendance, drawn as the class register, and the child's details, using the whole screen | Done (PRs #68 and #69, 21 September 2026) |
| 2 | "Share marks" for tests, and each child's results | Done in step 1's marks flow (October 2026): every shared test in full under the chart, with the class average and "Corrected on" (`app/parent/ResultsSection.tsx`, `/api/parent/children/<child>/results`) |
| 3 | The performance chart | Done in step 1's marks flow (October 2026): one chart per subject, the child's percentage in each test with the class average beside it, the latest mark and its trend in words, and a switch from one session to every session |
| 4 | Remarks, permanent once shared | Done in step 1's remarks flow (30 October 2026): the database (migration `20261030130000`: `remarks`, `parent_child_remarks`), the staff screens (`app/[school]/remarks`: Remarks in the side menu, the write box beside "About the child", the Class teacher's Share), and on each child's page every meeting's shared remarks, the newest first, each under its subject with its teacher's name and the day it was written, several from one teacher in the order written (audit F-267) (`app/parent/RemarksSection.tsx`, `/api/parent/children/<child>/remarks`), with a line in "For your information" when a meeting's remarks are shared. Parents review a child's remarks at the parent-teacher meeting, not as each is written, and no AI writes them (the owner, 30 October 2026; again on 5 December 2026, audit F-074: Rahat keeps the teacher's own words and may only tidy their grammar and language, keeping the meaning; the tidy is not built yet). A remark never names the child's place in the class (`lib/remarks/place-in-class.ts`, #96) |
| 5 | Notices to parents, from whoever is responsible for the audience | Done in group 1 of the [build plan](build-plan.md) (decisions 6 and 6a, 29 October 2026): text only until the file store; once its key is in, JEV answers four yes-or-no questions about the words and Rahat's own code sets the level from them (the owner, 5 December 2026, audit F-136) |
| Then | News from hand-picked, trusted sources, refreshed every day. It starts with a research step; nothing is designed yet | Not started |

Builds 2 to 5 waited for step 5, so that tests belong to teaching groups and
children have dated places in Sections; builds 2, 3 and 5 are built on that
model, and so is build 4.

The owner's decisions:

- **Attendance shows at once. A test reaches parents only when its teacher
  presses "Share marks".**
- **The only comparison is the class average.** Parents never see a rank or a
  child's place in the class (#96).
- **Remarks are permanent once shared.** Every teacher writes remarks about
  each child they teach, for the next parent-teacher meeting, as many in one
  subject as she likes through the term, each with the day she wrote it, which
  the family and the principal see beside it (Harsh, 5 December 2026, audit
  F-267; migration `20261223025000` took away the one-open-remark rule,
  `remarks_one_open_idx`, and gave `parent_child_remarks` the day); parents review
  them at the meeting, and the child's Class teacher then shares her
  Section's remarks, from when the parents read them in Rahat (the owner, 30
  October 2026). Before that a remark can be changed or deleted, and only its
  writer and the child's Class teacher read it; the principal and the admin
  see a Section's remarks in Classes only once they are shared, never while
  they are being written (the owner, 3 November 2026: "I don't want to
  enable the principal to monitor a teacher's work"). Once shared it is never
  edited, withdrawn or un-shared, and the database enforces this (migration
  `20261030130000`, `remarks_guard`). The same tap shows the families the
  term's issued report cards, which carry the Class teacher's remark, and a
  card of that term issued afterwards reaches them at once (migration
  `20261103200000`, `share_with_families()`).
- **Notices** (the owner, 25 October 2026, replacing "at first only the admin
  posts them, to the whole school"). One tick, "Send notices to parents", whose
  reach follows responsibility: the whole school for the Principal kind (the
  Vice Principal included), the office and, since #1051, the admin; a group for whoever is responsible
  for it (an in-charge's Classes, a Class teacher's Section, a subject teacher's
  teaching group, the teacher in charge of a house, a club or a team, in the
  database since `20261223095000`); one child's
  parents for anyone whose work reaches the child. The audience is a group
  Rahat records, never a hand-typed list. Detail in the
  [build plan](build-plan.md), decisions 6 and 6a. The principal reads every
  notice sent, without changing it (the owner, 5 December 2026, audit F-082).
- **Signing in.** Parents sign in with their email and a six-digit code, as
  staff do (the owner, 5 December 2026, audit F-103). Signing in with a mobile
  number is built but switched off until a text-message or WhatsApp company is
  chosen (#60).
- **A child's personal details are the family's** (decided by Harsh on 5
  December 2026). The child's name and surname, date of birth, the parents'
  names, emails and phone numbers, the address, blood group, health conditions
  and the emergency contact are edited only by the parents; the database
  refuses the office and the admin too (audit F-001, F-025). A child's health
  is also kept up to date by the staff of the school's medical room, its
  teacher, nurse or doctor, and the admin sees it but does not record it
  (audit F-003). Since migration `20261221200000` the database refuses the
  office and the admin on changing a child's record (name, date of birth,
  parents' names), a parent's record (name, phone) and a child's link to a
  parent (which parent it names, the relation, the main contact), and only
  the medical room records health. Still open to whoever admits children
  until the family's own screen is built: adding a new parent and linking
  them, as at admission, and removing a link. Aarav's mother and father share the family's one sign-in, as
  the office gives it today: whoever changes a detail, it applies at once and
  the change shows on the family's page (audit F-004). The address is kept once
  for the family, so Kabir's mother changes it once and his sister's record
  shows it too (audit F-007). Aadhaar and PAN may be left blank at admission
  and added later from the family's sign-in; whether a school may ask for them
  is the school's own choice, asked at onboarding (audit F-008). At the start
  of every session each child is "Unconfirmed" until a parent confirms the
  details again, and a school can ask for the same before an event where they
  must be right, such as a trip or a competition (audit F-009). Since
  migration `20261222110000` the database also keeps the family's address
  (once, on the record holding the family's sign-in), the child's Aadhaar,
  each parent's PAN and blood group, the child's regular medicines and one or
  two emergency contacts (shown in the "In an emergency" box), and the family
  changes these, the child's names and date of birth and the parents' names
  and phones only through `family_change_detail()` and
  `family_set_emergency_contact()`, naming which parent is making the change,
  and only while the child is at the school. Each change keeps the old value,
  the new one, who and when, read through `child_detail_changes()` by
  whoever reads that detail (audit F-010). The address is written on the
  record holding the family's sign-in and stays the family's when the office
  moves the sign-in to another parent's record; it is read with the child's
  date of birth, and a parent's PAN and blood group with the family's
  record, each only through `child_record()` and `child_family_contacts()`.
  A parent with a sign-in of their own whom the office linked to a child by
  mistake, or whose yes is still awaited, shows the child's family nothing
  of them, neither their details nor the lines of their changes
  (`family_link_is_theirs()`); the school still sees that link and those
  lines, to put it right. On the family's page each of
  these has "Change" under Details on the child's page
  (`app/parent/DetailsSection.tsx`, through
  `/api/parent/children/[studentId]/details`): the first change of a visit
  asks "Who is this?", naming only the parents the sign-in may speak for (a
  parent with no sign-in of their own, or the one signed in), and Changes
  lists every change as "Updated by Sunita Mehta (mother), 3 January"; a
  parent who signs in separately changes their own details from their own
  sign-in. The admission number and the school are the school's and have no
  "Change". On the child's page the staff who read his personal details see
  his Aadhaar and the family's address beside his date of birth, those who
  read his family see each parent's PAN and blood group, every member of
  staff sees his medicines and the emergency contacts in "In an emergency",
  and "Changes by the family" lists the same changes, each to whoever reads
  that detail; nothing there can be changed. Who hears of a family's change
  was decided by Harsh on 21 December 2026 (Q1 a): a health change puts a
  line in "For your information" for the child's Class teacher and the
  medical room, a change of name or date of birth one in the office's, and a
  phone, address or email change tells nobody; since migration
  `20261222130000` `family_changes_to_tell_me()` gives each member of staff
  those lines, shown under "For your information" on their home page. The
  office keeps the email a parent signs in with, and the parent keeps her own
  contact email (audit F-011): since migration `20261222175000` the record
  holding the family's sign-in has a contact email beside it, which only the
  family sets, after Rahat's server emails a one-time code to the new address
  (`family_email_code_make()`, `family_email_code_check()`; ten minutes, five
  tries), or removes (`family_clear_contact_email()`), each naming who of the
  family did it, and which goes when the office moves or takes away the
  sign-in that checked it (`guardians_contact_email_goes()`);
  `family_contact_email()` gives the address for everything else Rahat emails
  the family (reading 5 of the families plan): today the code to sign a form
  a notice carries. The parent sets it under Parents on the child's page
  (`app/api/parent/children/[studentId]/details/email`). Because the codes to
  sign a form go there, Rahat first emails the address the parent signs in
  with that a new one was asked for, and sends no code when that email can't
  go, so no address is ever used without the parent being told
  (`askContactEmailCode()`, `lib/parent/contact-email.ts`). Every time it is
  set, changed or removed Rahat emails that address again, saying what changed
  and what to do if it wasn't them, and tells the earlier contact email that
  it stopped (`tellContactEmailChanged()`). My details shows
  a parent the email they sign in with and no "Change email", because the
  school's office changes it; a driver or a marshal who is also a parent has
  "Change email" there until their last day (`docs/transport.md`, "Driver and
  Marshal"). Since migration
  `20261222185000` a family confirms each child's details again every session
  and when the office asks (a trip, say), naming which parent confirms
  (`family_confirm_details()`); a session set up early clears nothing before
  its first day, and a confirmation counts only while the sign-in that gave
  it is still the child's confirmed parent. A holder of `pupils.admit` asks a
  Section's or chosen children's families to confirm with a reason
  (`ask_families_to_confirm()`), asks a family to check one detail with a
  note (`ask_family_to_check()`, answered once the family confirms
  with the check on its page, never by a tap on a page opened before it, or by
  its change of a detail the child has only one of) and sees,
  Section by Section, who has not confirmed (`families_not_confirmed()`); an unconfirmed child blocks
  nothing (reading 4), and nothing is due before a school's first session begins.
  The family confirms under Confirmation in Details on the child's page,
  and "Check <child>'s details" waits in its Waiting for you until it does
  (`lib/waiting/details-check-items.ts`), counted on its bell when the office
  asked and not when only a session began; the child's record shows the
  confirmation and the open checks, with "Ask family" for a holder of
  `pupils.admit` for that child
  (`app/[school]/students/[studentId]/FamilyConfirmation.tsx`). Both pages
  leave Confirmation out after the child's last day.
  Rahat also asks by itself when a child's details are about to go on an
  official form (the owner, 22 December 2026; migration `20261225040000`):
  each hour its clock runs `ask_families_before_forms()`
  (`lib/parent/forms-clock.ts`), which asks his family in Rahat's name, as an
  office ask does, and the item says what for ("Needed for: Transfer
  certificate"). For CBSE, Classes 9 to 12 of a CBSE
  school from 1 September to 31 October, days kept only in
  `board_form_window()`; for the transfer certificate, 30 days before the last
  day, or as soon as the school learns of a nearer one. A family that
  confirmed in the 30 days before that is left alone, and each form asks once
  (`family_forms_due()`). A family that takes its leaving notice back, or moves
  the last day far away, is no longer asked for the transfer certificate
  (`family_confirm_state()`, #1639). An unconfirmed child still blocks nothing:
  the office can register him and issue his certificate.
  **Board registration** (`app/[school]/students/board-registration/`,
  opened from the Students page of a CBSE school) is where the office and the
  admin check Classes 9 to 12 before registering them: Section by Section,
  each child's name, birth date, parents' names and APAAR ID, whether the
  family has confirmed, and what is missing, differs from the admission form
  or is not written as CBSE asks (initials, a title, "Late"). They add an
  APAAR ID there; for a name or a birth date they can only ask the family. Only
  whoever admits children, and the admin, may open it, for the children they
  admit (`board_registration()`). From 1 November the page says when Rahat asks
  next, for whoever is in those Classes then, and sets nobody apart as leaving:
  this session's children are registered (`forThisSession()`). CBSE also asks
  for gender and category; the page says Rahat does not keep them yet, until
  the screens for the two details below are in.
  Any other certificate about a child asks at the moment it is wanted, with no
  clock (migration `20261225060000`): as his family asks for one, as somebody
  who admits children or issues certificates starts one for him, or as anyone
  else sends one to be issued (`ask_family_before_certificate()`). A
  confirmation in the last 30 days is enough, a certificate asks once while it
  is still to come, a teacher trying one in the Workspace tells the family
  nothing, and after his last day nobody is asked. The ask falls away when the
  certificate is issued, declined, given on paper or deleted, or its request
  is taken back with nothing on its way, and what the family confirmed before
  stands again (`certificate_ask_counts()`); a confirmation given meanwhile
  answers it for good, should the certificate come back
  (`family_confirmations.asks_set_aside`). The child's teachers read what an
  ask is for, so it names one of the school's own certificates or only
  "Certificate", never the family's or a colleague's own words. It never sets
  aside what the family confirmed for CBSE on Board registration
  (`family_confirm_state()`).
  Since migration `20261225070000` a child's record also holds his gender
  (`students.gender`: girl, boy or transgender, the admission form's words)
  and his category (`students.social_category`: General, SC, ST, OBC or EWS, the list in
  CBSE's notice of 7 December 2026; UDISE+ asks about EWS apart), which both
  forms need. Both are empty until his family gives them, and
  only his family changes them, through `family_change_detail()`. The family,
  the admin and whoever holds `pupils.admit` for him read them, his Class
  teacher and other staff do not, though they may read his date of birth: a
  category is a person's caste, and only whoever fills the forms needs it.
  `child_record()`, `child_detail_changes()` and `child_detail_checks()` keep
  to that, and `board_registration()` gives both to the office. The screens
  come with the app's next change.
  The Students page counts who has not confirmed in each Section that person
  admits children for, names them with "Names", and has one "Ask families" for
  all families, a Class or a Section (`app/[school]/students/confirmation.ts`).
  Since migration `20261225030000` the database also records each parent's
  answer on whether the school may keep the child's record in Rahat, asked at
  the first sign-in (the owner, 22 December 2026; `docs/parents-consent.md`);
  no words are in force and no screen asks yet.
- **Defaults shown at approval on 21 September 2026, not objected to:** the
  class average stays hidden until at least five marks have been entered for
  the test; a teacher can un-share a test (a remark, once shared, cannot be),
  and a corrected mark shows to parents at once; parents see the teacher's name
  under a remark. On 5 December 2026 (audit F-268) the owner asked to be
  asked again, one at a time, about the marks defaults he had not chosen
  himself, and answered on 22 December 2026: the average stays hidden below
  five marks; a test is deleted only before it was ever published, its marks
  with it (pick c); Publish goes ahead with gaps after a warning, the gaps
  left blank (pick b); parents never see a teacher's notes; and only the
  Class teacher is told when a test is published (pick a), parents hearing
  of it when the teacher shares it with them.

Parents read their child's attendance through a narrow database function that
first checks the parent's confirmed link to the child (`parent_child_attendance`),
and reads marks, results and remarks the same way (`parent_child_marks`,
`parent_child_results`, `parent_child_remarks`, which returns only shared
remarks), and the documents the school issued and showed the family
(`parent_child_documents`, migration 20261103160000). None of these record
tables gets a rule for parents, so a teacher's own notes never reach a family.
Since 29 October 2026 the attendance read also says when each mark was made
(`marked_at`, empty for a mark Rahat itself wrote), never who made it, so a
parent can be told "Marked at 9:10 in 4-A's register" (migration
20261029120000). The child's own details on build 1's page come from `students` through the
`students_select_parent` rule, which makes the same link check
(`is_guardian_of`). Since 2 October 2026 the parent endpoints also ask
`parent_children_display()` which children are the caller's own, because a
member of staff reads every child of their school through the staff rules:
the parent side shows only a person's own children, and a member of staff
with no family there is sent to their own home (#202, gap 5).

### Not part of this rebuild

- **The access rule (#64):** which staff see which children's records. Until
  it was built it followed the primary/secondary split
  ([part 14](#14-the-internal-division)), fed by the admin's set-up since step
  5a. It is not one of this rebuild's steps (the owner's decision); since 29
  September 2026 it is sequenced right after step 5, when Class teachers and
  teaching groups exist to scope by
  ([staff-kinds.md](staff-kinds.md#6-enforcement)). The owner
  decided the rule on 3 October 2026 ([below](#the-access-rule-as-decided-on-3-october-2026)).

### The access rule, as decided on 3 October 2026

The owner's answers to #64's six questions, three follow-ups about marks, and
eleven answers on 3 October 2026 (recorded on the issue). **Built** in the
access rebuild (#64, migration `20261003180000_access_rule_in_force.sql`) for
attendance, tests, marks and health, and on a child's page, and in its
tidy-up (migration `20261003230000_access_rule_tidy_up.sql`) for a child's
date of birth and parents' names, the family's records, admissions, places and
subject choices.
How each piece is enforced is in [staff-kinds.md](staff-kinds.md#6-enforcement).

- **Finding a child.** Any member of staff can look up any child in the school
  and see their name, admission number, Class and Section. The admission number
  tells apart children with the same name. Nothing else shows without the rules
  below.
- **Marks.** A subject teacher enters and sees marks only for the teaching
  groups they teach. When a test's marks are finished, the teacher presses
  **Publish**; until then only that teacher sees them, not the admin (the owner, 5 December 2026, audit F-028, in place of #1051's admin). After Publish, the Class
  teacher sees every subject's published marks for their own Section (and
  enters only the subjects they teach), and the principal (for their part of
  the school), the examination in-charge (every test), a head of department or
  subject coordinator (their subject), whoever holds Section allotment for a
  Class (the children coming up to its list of next year, until the first
  day carries the list out), and the office
  and the counsellor (by their tick, which the admin can take off) see
  published marks. None of them
  can change marks. To correct a published mark, the teacher unpublishes
  (everyone else, parents included, stops seeing it), corrects it and
  publishes again. Parents see marks only when the teacher also presses
  **Share marks**, a separate step after Publish. "Above the teacher"
  follows the research in [staff-kinds.md](staff-kinds.md#1-what-a-cbse-schools-staff-looks-like).
- **Health information.** The child's Class teacher, the subject teachers who
  teach the child, the counsellor, medical staff and the principal see it and
  can update it; parents can update it too (#112, not built). Decided by Harsh
  on 5 Dec 2026 (audit F-003): only the parents and the staff of the school's
  medical room (its teacher, nurse or doctor) update a child's health; the
  admin sees it but does not record it. Since migration `20261222130000` the
  family records the standing facts (blood group, conditions, allergies,
  regular medicines) through `family_change_health()`, naming which parent is
  making it, and the medical room writes them as `20261221200000` lets it;
  every change of either is kept, with the old value, who and when (a trigger
  on `student_health`), and the family reads the facts through
  `family_child_health()`. Whoever reads a child's full health but the admin
  adds dated notes ("inhaler used at 10:40 on 3 December", audit F-002 b; the
  families plan, reading 1) through `add_health_note()`, kept in
  `student_health_notes`, read as the health is and never by the family; no
  note is added once the child is archived or his last day has passed. The
  rule is `staff_may_add_health_note()` (`20261222135000`), which
  `add_health_note()` checks and the child's page asks before it offers "Add
  note". The family changes the facts under "Health" on its own page; on the
  child's page "Health" shows the facts and the dated notes, with "Change"
  for the medical room and "Add note" for those the rule allows.
  Each visit to the medical room (Harsh, 22 Dec 2026) is a row of
  `medical_visits` since migration `20261223200000`: when the child came, why,
  what was given, and back to class or sent home (no ending: still there).
  Only the medical room writes one (`staff_may_add_medical_visit()`), for
  today, while the child is at the school; nobody rewrites or deletes one, a
  visit still open is finished once, and one written on the wrong child stays,
  marked as a wrong entry. Pressing Save again after the connection dropped
  never saves a second one (each form carries its own key). The staff read them as the health is read; the
  family through `family_medical_visits()`. The family is told of
  every visit. At a school that allows it, the nurse can keep one from the
  family once the child has reached the age the school chose (Harsh, 22 Dec
  2026): the admin sets the age, 10 to 18, as `private_visits_from_age` (no
  row: never), and `medical_visit_may_be_private()` decides, on the birthday
  itself, and never for a child with no date of birth in Rahat. A later change
  of the age changes no visit already written. The family learns of a kept
  visit only if the child was sent home, without the reason. The child's Class teacher hears of each visit in "For your
  information" (`medical_visits_to_tell_me()`), without the reason where the
  nurse kept it from the family; she still reads it on the child's page. A
  kept visit is also kept from the child's own parent who works at the school,
  whatever the state of the link and however long ago the child left
  (`linked_to_child()`), except from the nurse who wrote it, who has to finish
  it; a nurse whose own save such a visit refuses is not told that there is one
  (`addMedicalVisit()`). It knows a parent by the sign-in on the child's guardian record: a parent
  on the staff whose record carries no sign-in is not recognised. A visit
  changes nothing in the attendance register.
  The nurse writes and finishes visits on the Medical room page
  (`app/[school]/medical-room`, from the side menu: whoever
  `schools_i_record_health()` names, and the admin, who only reads), which
  shows the child's emergency card before anything is written, who is still
  there, and any day's visits; it offers "Tell family" to untick only where
  `medical_visit_may_be_private()` allows it, and elsewhere says that the
  family is told; whoever reads the child's full health sees them
  under "Medical room" on the child's page. The family reads each visit as a
  line under "For your information" and under "Medical room" on the child's
  page of its app (`GET /api/parent/children/[studentId]/medical-visits`).
  Decided by Harsh on 14 Dec 2026 (the memory page plan): every member of
  staff of the school sees an "In an emergency" box at the top of each child's
  page, with the child's blood group, conditions, allergies and the family's
  main contact (name, relation, phone), so whoever reaches a hurt child can
  help; the health notes stay with the readers above. Built as
  `child_emergency_card()` (migration `20261214020000_emergency_box.sql`),
  which since `20261222110000` also gives the child's regular medicines and
  the family's emergency contacts for the box to show. A bus's marshal is not
  among them: on the road the marshal reads the blood group, the allergies and
  the phones of the children on that bus, and no condition, medicine or note
  (`bus_safety()`, [transport.md](transport.md#the-boarding-record-20261224030000)).
- **Personal details** (date of birth, address) and **family contact details**
  (parents' names, phone numbers and emails) are two abilities. The Class
  teacher (their own Section), subject teachers (the children they teach), the
  office, the principal and the counsellor hold both. Transport and Accounts
  get only what their work needs once those features exist. Decided by Harsh
  on 5 Dec 2026: only the parents edit them (audit F-001, F-025;
  [the parents' dashboard](#the-parents-dashboard)), and each kind of staff
  reaches the children in its care, so a bus driver and the bus in-charge see
  only the children on their own bus, while anyone on staff can still look a
  child up and see the name, surname, admission number and basic details
  (audit F-042). Not built yet: the database lets the office and the admin
  change these details, and the Library and Transport kinds reach every
  child.
- **The admin** sees everything about the school, health included (reversing
  the 22 September and 3 October decisions that the admin never sees health).
  This rule had the admin change nothing in children's records (no attendance,
  marks, health or details) and kept a test's unpublished marks the teacher's
  working copy, from the admin too. The owner's rule of 21 November 2026
  replaced that: the admin may do anything inside the school except open the
  case file, so the admin admits children (#1025), keeps every child's record,
  takes any register and keeps any group's tests and marks, unpublished ones
  included (#1051; [What the admin controls](#10-what-the-admin-controls)).
  Set-up and staff stay the admin's. On 5 December 2026 the owner turned the
  rule around (audit F-041): the admin does everything except a list of
  exceptions that grows over time, which takes out a child's personal details
  and health (built, migration `20261221200000`), and unpublished marks (built, migration
  `20261208110000`) ([part 10](#10-what-the-admin-controls)).
- **Admitting a child** and placing them in a Section is the office's work,
  and the admin's too (the owner, 21 November and 5 December 2026, audit F-032:
  when the office clerk is away, the admin admits); **moving children into new
  Sections at the start of the year** is a responsibility the admin gives to a
  person they choose, of any kind (Section allotment), who starts from a list
  Rahat fills the school's way, by keeping each Section together unless the
  school spreads by results (audit F-172).
- **NTT** (pre-primary) teachers take attendance and look after their class;
  they get no tests or marks screens for now. **Accounts, Library and
  laboratory, and Transport** get a minimal honest home until their features
  exist.
- **Kinds of account.** The admin can change the ticks of any kind, Rahat's
  defaults included, with a "Restore default" button; school set-up and
  managing staff stay the Admin's alone
  ([staff-kinds.md](staff-kinds.md#4-the-default-kinds)).
- **Someone in charge of part of the school** (a Vice Principal or In-charge
  of, say, Classes I to V) sees what the principal sees, but only for those
  Classes ([staff-kinds.md](staff-kinds.md#8-presets-and-adding-a-person-decided-3-october-2026)).
  Today the admin sets them on the Staff page, as the responsibility "In charge of a
  part of the school". Decided by Harsh on 5 Dec 2026 (audit F-036): which Classes
  she is in charge of is asked of the school during its onboarding week, and the
  Rahat team sets them when the school joins.
- **Exactly one Class teacher per Section at a time**, by default
  ([above](#class-teachers); audit F-127). A handover is recorded
  from a date and the old one ends the day before (School set-up since #233;
  the database since the tidy-up).
- **When responsibilities change.** From a date the admin picks, today by
  default: from that day a person sees the new Section's children and no longer
  the old one's, and the marks and attendance they entered keep their name.
- **Staff who have left** are told so on every page and get nothing from the
  database from the day after their left-on date. The one exception: for two
  days after it (a number each school sets) they keep their own payslips,
  files, relieving letter and messages to the office ([leaving.md](leaving.md);
  the owner, 5 December 2026, audit F-063).

Attendance was decided on 1 October 2026 ([part 9](#attendance)).

### Designed now, built later

These are designed so that nothing built now has to be torn up to make room for
them. Each one attaches to something already in the design. The appendix gives
their intended shape.

| Later | What it attaches to |
|---|---|
| **Timetable and periods** | Built (the database) on 15 November 2026: a lesson joins a period of the day, a teaching group, a teacher and, where needed, a room. Each session's bell times and each Section's week are set in School set-up › Timetable (`docs/timetable.md`) |
| **Substitution** | Built (the database) on 15 November 2026: a substitute or supervision for one lesson on one date; the timetable itself stays as planned (`docs/timetable.md`) |
| **Rooms and labs** | Built (the database) on 15 November 2026: a room is named on a lesson, so the timetable shows where it happens. The admin names the school's rooms in School set-up › Timetable (`docs/timetable.md`) |
| **Houses, clubs and teams** | Built (the database, the admin's set-up page, giving children their houses, each one's own page with its captains and, for a club or a team, its children, and the child's page and the family's app) on 22 December 2026: their own groups, with dated memberships that cross Classes and Sections (part 7) |
| **Wings, campuses and shifts within one school** | Labels on Classes, Sections and staff, with their own timings |
| **A CBSE Branch School, or any separately recognised branch or shift school** | A separate school in Rahat |
| **Board registration and exam roll numbers** | The child's identifiers, for each board and each exam |
| **Transfer certificates** | Admissions, places, subjects and attendance, which Rahat keeps since step 5a |
| **Promotion rules and a year-end promotion screen** | Next session's places, made from this session's, with each child's next Section chosen by the school. The owner decided on 5 December 2026 (audit F-172) how it works, and on 22 December 2026 that Rahat fills the lists the school's own way. Next year's lists are built in the database (part 8, migration `20261224230000`); they are arranged on Next year's Sections (`app/[school]/next-year/`); the first day that makes the places is not built yet |
| **Period-wise attendance** | The same attendance marks, with one mark for each period and the teaching group |
| **Multigrade teaching** | A teaching group that draws from Sections of different Classes. The owner decided on 1 October 2026 that Rahat refuses one until multigrade teaching is designed, and on 5 December 2026 that a teaching group mixes Sections of the same Class only (Sanskrit for 9-A and 9-C, never 9-A and 10-A), so Rahat keeps refusing one (audit F-121); Who teaches what offers the Sections Class by Class and refuses a group of two Classes (#188) |
| **Grade scales** | A school list. Since step 5a each test records how it is scored (`assessments.grading`); only marks so far, and grade scales widen it. |
| **Report cards** | Tests, terms, parts of assessment and attendance, laid out by the school's own template |
| **Starting a new session from the last one** | A new session's Sections and subjects taught in each Class, copied in one step from the session before it; until then each session is set up on its own |
| **Using the school's board and UDISE code** (on exports and report cards) | The school's details in Settings, which record both from 23 September 2026 |
| **A school's own attendance marks** (such as half day or late), each saying whether it counts as present, absent or leave | The four basic attendance marks; totals and the parents' page count each of the school's marks the way it says (#88) |

### Open questions for the owner

**To confirm, each with the default the design follows until then:**

These earlier decisions remain unless explicitly extended below. The CBSE
configuration model adds dated requirements; examples in this historical
decision list are not substitutes for checking the relevant curriculum version.

1. **Two sign-ins for a principal who is also the admin.** Answered on 22
   September 2026: the admin is a proper separate user. When a principal (or a
   vice principal) needs admin, the Rahat team gives them a separate admin login;
   admin is never combined with their own account.
2. **The admin and health information.** Answered on 22 September 2026 (the
   admin does not see it), and answered again on 3 October 2026: the admin
   sees everything about the school, health included, and changes nothing in
   children's records, which held from #64 until #1051. Answered a third time
   on 5 December 2026 (audit F-003): the admin sees a child's health but does not record it;
   the parents and the medical room's staff do. Built: since migration `20261221200000`
   the database refuses the admin.
3. **The word for Class.** When a school switches Class to Grade, "Class teacher"
   stays "Class teacher", and a grade on a test result (A1, B2) is unaffected.
   Default: yes.
4. **Subject choices below Class IX.** Answered on 23 September 2026: the
   subject-choices grid starts at Class IX. The owner's picture: up to Class X
   every child takes the same subjects apart from one language choice (English
   or German, for example), and the language a child chooses in Class IX
   carries into Class X, because CBSE teaches IX and X as one course. Streams
   are chosen in Classes XI and XII.

**Not designed yet, and what happens until they are:**

5. **A Class renamed between sessions**, such as UKG becoming Balvatika 3. Until
   then, past sessions also show the new name.
6. **Different start dates for different Classes** within one session. Until
   then, one set of dates covers the whole school.
7. **Merging or closing a Section** in the middle of a session. Until then,
   children are moved out and the Section stays, empty.

**Asked with step 3, each with the default the build follows until then:**

8. **A Class that matches none of the usual Classes** (the admin's answer
   "None of these" to "Year"). It counted as primary
   for the hidden split ([part 14](#14-the-internal-division)), as the plan
   said, until the split was retired on 4 October 2026; the answer is always a
   deliberate choice, never a blank left by accident (issue #79). Default: yes.
9. **One subject in two choices of one Class**, such as Sanskrit as both a
   second and a third language in Class VI. Default: not for now; each subject
   appears once in a Class's subjects for a session.

## 14. The internal "division"

Rahat used to keep an old, hidden split of children into two groups,
**primary** and **secondary**, which the code called a "division". **It was
retired on 4 October 2026** (migration
`20261004120000_retire_the_hidden_split.sql`, #64): the columns that held it,
the triggers that copied it and the functions that worked it out are gone.
The access rule had already stopped reading it: marks, tests, attendance and
health with `20261003180000`, and a child's details, family, admissions,
places and subjects with its tidy-up, `20261003230000`
([staff-kinds.md](staff-kinds.md#6-enforcement)). The app stopped reading it in
#241.

Before #64 it limited who could see and change each child's marks, and who
could change a child's details, admission, places, subjects or their link to a
parent. A teacher who taught a teaching group drawn from a primary Section, or
was Class teacher or co-class teacher of one, reached every primary child in
the school and none of the secondary children; the principal, the office, the
counsellor and the admin reached every child. It was worked out from each
Class's level number (Classes I to V, the pre-primary Classes and a Class with
no level number were primary; Classes VI to XII secondary) and copied onto
Sections, places, attendance, marks, the child and the child's parent links
and claims.

"Primary" and "secondary" were Rahat's own labels, left over from the old app.
They do not match what schools mean by the words: nationally, Classes VI to
VIII are the Middle Stage (often called upper primary) and Classes IX to XII
the Secondary Stage.

One lesson stays. **In many schools "Division" is simply another word for
Section**, so Rahat never uses the word on screen for anything else
(principle 10). The split was never shown: the student list, a student's page
and the tasks queue stopped showing it on 23 September 2026 (#84), and step 5a
replaced the tasks queue's "Primary or Secondary" question for a new child with
the Class the child joins.

## 15. The transition

### What Rahat does today

As checked in the code and on the live system on 22 September 2026 (the live
system has held no school data since the wipe of 30 September 2026, #8). Step
5a removed the old classes on 1 October 2026; each line below says, in
brackets, what replaced it.

- **An old class is one Section's one subject.** Each old class has a name, a
  subject, an optional number (labelled "Grade" on screen; only the app limits it
  to 1 to 12), an optional Section written as free text, and a year written as
  text, like "2026-27". Staff see its name, subject and year ("Class 4C",
  "Mathematics · 2026-27"); parents see only its name. The number and the Section
  are never shown. A Section taught Mathematics and Hindi needs two old classes,
  whether one teacher teaches both subjects or two do. *(Step 5a removes old
  classes: a child holds a dated place in a Section, and studies each subject
  in a teaching group.)*
- **There is no academic session, Class, Section or Class teacher of its own.**
  The year is only text written on each old class. Nursery, LKG and UKG have no
  number, so Rahat cannot tell them apart or put them in order. Before the
  wipe, one test school on the live system had recorded "Class teacher" as an
  old class's subject, because there was no other way to say it. *(Step 3
  gives the admin academic sessions, terms, Classes (Nursery, LKG and UKG
  included, in the school's order) and Sections in School set-up. Step 4b adds
  each Section's Class teachers, as dated responsibilities on the Staff
  screen. Step 5a puts the children and their records on them.)*
- **Adding a child by hand, or importing a list of children into an old class,
  always makes a new child**, even if that child is already on the school's list.
  Only uploaded forms look for an existing child, by admission number. A child
  who arrives from an uploaded form is placed in no old class at all. *(Step
  5a: an admission number another child holds is refused, a returning child is
  admitted again rather than added, and a child from a form is admitted and
  waits as "Not placed in a Section". Adding by hand and the search before it
  returned with the "Admit a child" page on 5 October 2026; importing a list
  is step 7.)*
- **Nothing moves, promotes or withdraws a child, and no screen decides which
  teacher teaches which old class.** The Rahat team links teachers to old classes
  by hand. "Remove" on a roster hides the child from the whole school. It records
  when, but not a leaving date or a reason, and "Restore" undoes it. *(Step 4b's
  "Who teaches what" puts teachers on teaching groups, and since step 5a what a
  teacher reaches comes from it and from Class teachers. Step 5a adds the
  database's place, move, end-a-place and withdraw; their screens are 5b.
  "Remove" and its roster went with the old class pages; nothing archives a
  child any more. Since then "Record leaving" withdraws a child and "Move" moves
  one to another Section mid-year, both on the child's record.)*
- **Every member of staff sees every old class in the list, and can add or
  archive (hide) any of them.** What is inside an old class is limited by the
  hidden split ([part 14](#14-the-internal-division)). *(Gone with step 5a.)*
- **Records hang off the old class.** Attendance is one mark per child, per old
  class, per day. Tests belong to an old class. Deleting an old class would
  delete its attendance, tests and marks. The app has no delete button, but the
  database would allow it. *(Step 5a: attendance is one mark per child per day
  on their Section, a test belongs to a teaching group, and a Section, group,
  test or child that holds records cannot be deleted.)*
- **Two different pass marks are built in:** 40% on the results-analysis page
  and 33% in the remark drafter. *(Step 3 lets the admin store the school's pass
  mark. Both pages left with the old class pages in step 5a; the results
  analysis returned on 3 November 2026 as a Section's "How it is doing" pages
  in Classes, which draw the school's own pass mark and no line while none is
  set, and the remark drafter was retired on 30 October 2026.)*
- **The session is assumed to start in April** when Rahat suggests the current
  year. *(Step 3's sessions carry the school's own dates. Step 5a retired the
  old new-class form and the April guess with it.)*
- **There is no admin, and no screen for managing staff.** The Rahat team adds
  staff by hand. The database would still let a principal or an office member
  change any staff member's account kind, including their own, through a direct
  request. *(Step 2 adds the admin and closes this: only an admin, or the Rahat
  team, can now give or change an account kind. Step 4a adds the admin's Staff
  screen, where the admin adds staff, each with a sign-in ready to use and a
  welcome email with no link, gives each a kind of account and a designation,
  removes them, and signs them out of all their devices. The Rahat team still
  creates a school's first admin.)*

### How we get from here to there

The rebuild uses **short maintenance windows**. The owner chose this for this
rebuild only:

- A step that changes the database (steps 2 to 5) may leave the live app broken
  for the few minutes between the database change and the new version of the app
  going live. Step 5 is promoted in parts, so between 5a and 5b the staff pages
  that read the old classes would be out of action for longer than a few
  minutes. Nobody would notice, since the live system holds no school and
  nobody can sign in (#8), but it is longer than the window the owner agreed.
  5a's pull request must also build without the old tables. The owner decided
  on 1 October 2026 that 5a removes the old-class pages: between 5a and 5b the
  staff can use the home page, the register, a child's page, capture, Tasks
  and School set-up, but cannot take attendance or enter marks.
- Everything else stays strict. Every database change is written as a numbered
  file, rehearsed on a local copy first, and applied from one exact version of
  the code, with the owner's approval naming that version and that change. It is
  checked afterwards without changing anything.
- Nothing is built only to keep the old app working alongside the new one.
- This is a deliberate exception to the rule in `CLAUDE.md` that a database
  change must never break the live app (its "Backward-compatible migrations"
  rule), for this rebuild's steps only. The owner chose not to edit the rules file for it; all other work
  follows `CLAUDE.md`.
- The normal, stricter rules come back the moment a real school is using Rahat.

**Step 5 carries nothing across.** The owner decided on 29 September 2026
that the live system's test-era data would be wiped before step 5 reached it,
and it was wiped on 30 September 2026 (#8). So step 5 drops the old classes
(`classes`, `class_assignments`) outright and starts the new records empty
(the pre-load sequence in the [onboarding checklist](school-onboarding-plan.md)).
It comes in three parts:

- **5a, the records:** admissions, dated places in Sections, subject
  memberships, attendance and tests on Sections and teaching groups, and the
  functions that place, move and withdraw a child. The old class tables go,
  and the local sample data and the tenant-isolation suite are rewritten for
  the new model.
- **5b, the screens:** the staff pages move to Sections and teaching groups: a
  new home page ("Your class: 8-B", "What you teach"), and Section and
  teaching-group pages in place of old-class pages (teaching-group pages left
  the build plan on 20 November 2026, `docs/build-plan.md`, decision 13). Exports come back on the
  new model (the remark drafter was retired on 30 October 2026 instead).
  Built one page at a time (the owner,
  1 October 2026); the first is the attendance register (PR #199).
- **5c, the tidy-up** of the database (#47), described in
  [part 13](#what-each-remaining-step-must-also-do).

The parents' pages keep working through 5a: the parent functions keep their
names and signatures and read the new tables
([appendix](#appendix-names-in-the-code)).

The live system holds no school data. The wipe removed every test school,
member of staff, child, uploaded form and sign-in account; only Rahat's 22
built-in list entries, such as the four attendance marks, remained, and 5a
adds five more (the parts of a subject's assessment). Nobody can sign in until
the loading tools (phase 7 of the pre-load sequence) create the first school
and its admin.

## 16. Sources

- **"Indian School Terms"**, the owner's vocabulary note (September 2026):
  Class, Section, period, Class teacher and subject teacher.
- **"Source of Truth for How Indian K–12 Schools Are Organized and Operated"**, a
  research report commissioned by the owner (September 2026). It draws on the
  primary sources below.

Where this document states a fact about Indian schools, it comes from that
report or from the owner's vocabulary note. We have not re-checked each primary
source ourselves. The two documents are held by the owner; they are not in this
repository.

The 28 September CBSE design update is grounded separately in the
[configuration model's checked sources and research limits](school-configuration-model.md#4-source-backed-foundations-and-research-limits).
That bounded review does not revalidate every source in the older report below.

The main primary sources cited by the report:

- UDISE+ (Department of School Education & Literacy): the national school data
  system, <https://udiseplus.gov.in/>, and its 2025-26 reports,
  <https://dashboard.udiseplus.gov.in/>.
- APAAR (Ministry of Education): the student identifier and its link to the PEN.
  <https://apaar.education.gov.in/>
- NCERT, *National Curriculum Framework for School Education 2023*, May 2026
  file: the curricular stages and multigrade teaching.
  <https://ncert.nic.in/pdf/NCFSE2023_May2026.pdf>
- CBSE, *Curriculum 2026-27*, <https://cbseacademic.nic.in/curriculum_2027.html>,
  including the Senior Secondary scheme (Classes XI and XII as one two-year
  course; subject rules),
  <https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Curriculum_SecP2_2026-27.pdf>.
- CBSE, *Affiliation Bye-Laws*: records, attendance, the principal's duties,
  houses. <https://www.cbse.gov.in/cbsenew/aff-bye-laws.html>
- CBSE, *Affiliation Bye-Laws (Branch School)-2025*, notification of 25 February
  2025.
  <https://www.cbse.gov.in/cbsenew/documents/Notification_AFF_Branch_School_25022025.pdf>
- CBSE, Circular 06/2026 (number of Sections and built-up area).
  <https://saras.cbse.gov.in/saras/Circulars/Circular06_2026639077258461431986.pdf>
- CBSE, Circular 11/2025 (40 per Section, and exceptions).
  <https://www.cbse.gov.in/cbsenew/documents/Circular_Exemption_School_Strength_23072025.pdf>
- Ministry of Education (PIB), 23 December 2024: the change to the no-detention
  policy for Classes V and VIII in schools under the central government and some
  Union Territories (states and other UTs made their own choices), and the Class
  teacher's role in it.
  <https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2087535>
- CISCE, *ICSE Year 2027 Regulations for Examination* (February 2025), read from
  a copy hosted by a school: academic year, attendance, subject groups,
  languages, promotion from Class IX to X.
  <https://www.sfcjhs.org/img/NoticeBoard/ICSE_2027_Regulations.pdf>
- Kendriya Vidyalaya Sangathan: PRT, TGT and PGT posts
  (<https://kvsangathan.nic.in/en/updates/>), the powers and duties of school
  heads (<https://kvsangathan.nic.in/en/powers-and-duties-of-officers-and-employees/>),
  and transfers (<https://kvsangathan.nic.in/en/transfer-policy/>).
- Directorate of Education, Delhi: morning, general and evening shifts
  (<https://www.edudel.nic.in/upload/upload_2025_26/schoolbranch2_guidelinesforhosregardingadmissioninentrylevelclassesingovtSV_dt_26022026_104.pdf>
  and
  <https://www.edudel.nic.in/upload/upload_2025_26/Schoolbranch_OrganizationofAbhibhavakShikshakSamvaad_dt_14072026_313.pdf>),
  the move from Nursery, LKG and UKG to Balvatika
  (<https://www.edudel.nic.in/upload/upload_2025_26/976_dt_24102025.pdf>), and
  the annual school calendar
  (<https://www.edudel.nic.in/upload/upload_2025_26/260_dt_11042025.pdf>).
- Two real schools' published documents, as working examples: Grace Academy,
  Dehradun (<https://www.graceacademyindia.com/>, with its timetables, calendar,
  transfer certificate and staff details) and Abhinav Bharati High School (Class
  XI subject combinations,
  <https://abhinavbharati.co.in/wp-content/uploads/2026/02/Download-Subject-Combinations.pdf>).

---

## Appendix: names in the code

This appendix is for engineers, and the rest of the document does not depend on
it. It lists the database names behind each word used above: built for steps
2 to 5a, planned for later steps. Each step corrects this appendix if a
name changes when it is built. None of these names
ever appears on screen.

Rules for every new table: row-level security on, grants written out
explicitly, `unique (id, school_id)`, composite foreign keys that keep each row
inside its school, and `on delete restrict` from structure tables (sessions,
Classes, Sections, subjects, teaching groups) to record tables (attendance,
assessments, marks). Structure tables (sessions, terms, Classes, Sections,
subjects, subjects taught in a Class, teaching groups, settings) are read by
`is_school_staff()` and written by `is_admin()`.

As built in step 3 (migration `20260922180000_school_structure.sql`):

- Each new table starts with `revoke all … from anon, authenticated,
  service_role` and then grants `select, insert, update, delete` to
  `authenticated` only (issue #46), and every foreign key has an index whose
  leading columns match it (issue #47). Policies are one per command, `to
  authenticated`.
- Between structure tables: `sections` points at its session and its Class with
  `on delete restrict`, and `class_subjects` at its subject; the parts of a
  thing go with it (`session_terms` with their session, `class_subjects` with
  their session or Class). Deleting a whole school still cascades to all of it.
- The rules are triggers, each raising with a stable `HINT` that
  `lib/school/setup-errors.ts` turns into words: a school's sessions do not
  overlap; a term lies inside its session and terms do not overlap; the current
  session is not archived and only the admin changes it (`schools_current_session_guard`);
  a school's first session becomes current (`academic_sessions_first_is_current`);
  an unnamed Section is its Class's only Section that session (`sections_guard`);
  a Section keeps its Class, session and school, and a term its session. Each
  trigger first steps aside for a signed-in caller who is not the admin, so the
  policy refuses them and no rule's wording describes another school.
- Terms are ordered by their dates (they cannot overlap), so they carry no
  `sort_order`. Class names and short names, subject names, session names and
  term names are unique case-insensitively.

For steps 4 and 5: `sections` also has `unique (id, session_id, school_id)`, so a
place in a Section or a teaching group shares the Section's session. Step 5a
extends `academic_sessions_guard` so a session's dates cannot be narrowed past
its places, subject memberships, attendance days or tests
(`session_would_strand_records`). The set-up screens keep each
`class_subjects` row's identity (they update in place and delete only what the
admin removed), because step 4b hangs teaching groups on those rows. Step 4b's
triggers on `sections` fire only when a Section is added
(`sections_sync_teaching`) or removed (`sections_remove_teaching`). Any later
trigger on `sections` should use `update of … when (…)`. (Until 4 October 2026
`class_levels_division_follows` updated every Section of a Class whose level
changed, and `sections_division_follows_records` carried the split on; both
went with the split, part 14.)

As built in step 5a (migration `20261001120000_records_on_sections.sql`): every
record table follows the rules above, with explicit grants and one policy per
command; nothing is deleted through the API except a mark, which a teacher may
clear and the ledger keeps. The rules are BEFORE triggers with stable HINTs
(listed in the migration's header), each stepping aside for a signed-in caller
who holds none of the five original kinds in the row's school, so the policy
refuses them. Places, admissions and memberships are dated, never overwritten:
once made, they can only be ended (and a roll number, the Class admitted into
or a leaving reason corrected), but for a child's wrong last day, which only
`correct_last_day` takes back and records again (20261226210000); the last day
is inclusive (`valid_to`, `left_on`). Three helpers make the rules readable: `has_original_kind(s)` (the
admin, principal, teacher, office or counsellor, the floor for every record
until #64), `sees_every_child(s)` (the admin, principal, office and counsellor)
and `may_change_child(s, stu)`. The access rule (`20261003180000`, #64) made
the guards on attendance, tests and marks run for whoever holds the ability;
its tidy-up (`20261003230000`) made the guards on places, admissions and
subject choices step aside exactly when the table rules refuse a person's
write (those on places and subject choices still check every write made from
another trigger), and dropped the three helpers.

| Word in this document | Name in the code (built, or planned for its step) | Step |
|---|---|---|
| Admin | `staff.role = 'admin'`; `is_admin(s)` and `is_school_staff(s)`; `has_role()` re-poured so an admin passes every role check, with health information (`student_health_rw` re-created with `and not is_admin(school_id)`) kept out of the admin's reach until #64; `staff_admin_write` replaced by `staff_insert_admin`, `staff_update_privileged` and `staff_delete_admin`; the `staff_role_write_guard` trigger (only an admin of that school, or a connection with no JWT, adds or removes staff, changes a role, `user_id` or `school_id`, or edits an admin's row; the last admin with a login and no last day cannot be removed, `20261227110000`; it sorts after `staff_role_vocab_check`). In the app, `lib/roles.ts` (`roleSatisfies`) mirrors `has_role()`. Migration `20260922120000_admin_account.sql` | 2 |
| Academic session | `academic_sessions` (name, `starts_on`, `ends_on`, `archived_at`), and `schools.current_session_id` as a composite foreign key (no action on delete, so the current session cannot be deleted). Each session's dates replace `schools.academic_year_start_month`, which nothing reads | 3 |
| Term | `session_terms` (name, `starts_on`, `ends_on`), inside its session | 3 |
| Class | `class_levels` (`name`, `short_name`, `sort_order`, `standard_level smallint null` from −3 to 12: zero and below is pre-primary, null counts as primary), until 4 October 2026 with a `division` set by trigger from `derive_division(standard_level)` (retired, part 14) | 3 |
| Section | `sections` (`name` null for the unnamed one, `capacity`), unique by `(session_id, class_level_id, lower(coalesce(name, '')))`; the label comes from `lib/school/labels.ts` and `section_label()`, which share one rule and are tested against each other | 3 |
| Subject | `subjects` (`name`, `short_name`, `archived_at`) | 3 |
| Subject taught in a Class | `class_subjects`, with `taught_to` (`whole_section` or `by_choice`) and `choice_block` (the choice's name, required for `by_choice`), unique by session, Class and subject | 3 |
| Setting, and the words for Class and Section | `school_settings` (one row per chosen setting: `term_for_class`, `term_for_section`, `pass_mark_percent`, `quiet_hours`, `parents_may_message`, `standing_answer_hours`, the cover settings `cover_max_a_day`, `cover_principal` and `cover_order` of `docs/timetable.md`, `late_work_step_days` of `docs/communication.md`, "Late work moves up the line", and the notice period's `staff_notice_days`, `family_notice_days`, `leaver_access_days` and `family_leaver_access_days` of `docs/leaving.md`; a long leave's `long_leave_plan_days` of `docs/leave.md`; the medical room's `private_visits_from_age`; `homework_hand_in` of `docs/homework.md`; the school bus's `bus_handover_class` and `bus_phone` of `docs/transport.md`; no row means the default), checked by `school_setting_is_valid()`; the registry in `lib/settings/registry.ts`; the words in `lib/terms.ts`, used by all new Class and Section copy | 3 |
| Designation (post title) | `staff_designations` (name, `sort_order`, `archived_at`; a designation in use cannot be deleted, it is archived; since `20261003120000` also `kind_id`, the kind it belongs to, `built_in_key`, the Rahat preset it came from, fixed once set, and `usual_level_from`/`usual_level_to`, the Class levels it usually teaches), `staff.designation_id` (composite key into the same school). Every school is seeded with the 43 presets of `lib/school/presets.ts` by `seed_default_staff_designations` from the schools trigger. Migrations `20260929120000_staff_kinds_and_designations.sql` and `20261003120000_staff_presets_and_abilities.sql` | 4a, #225 |
| Kind of account | `staff_kinds` (name, description, `codes` from the permission catalogue, `built_in_key` for Rahat's twelve defaults, `base_role`, `no_sign_in`, status draft/active/retired, `version`), `staff_kind_proposals` (what Rahat proposed and what the admin decided), `staff.kind_id`; `staff.role` is DERIVED from the kind by `staff_a_kind_derives_role` (a signed-in caller gives a kind, never a role word; the five built-in kinds keep their words, every other kind derives `custom`); `seed_default_staff_kinds()` runs from a trigger on `schools`; `staff.joined_on`, `staff.left_on`; `auth_account_id()` and `auth_end_sessions()`, service role only. `is_school_staff()` and `students_select_school_staff` admit `custom`; `staff_role_write_guard` re-poured so the kind, the designation and the joined and left dates are the admin's too; `vocab_admin_write` narrowed from the principal to the admin. The catalogue is `lib/permissions/catalogue.ts`; the check `can()` in `lib/permissions/check.ts`, used since the access rule (#64, #186), for example by the attendance register; `students_select_school_staff` became `students_select_staff` in the tidy-up ([staff-kinds.md](staff-kinds.md)) | 4a |
| Responsibility, including Class teacher | `responsibility_assignments` (`staff_id`, `code`, optional `section_id`, `class_level_id` and `subject_id`, `valid_from`, `valid_to`, `note`); the codes are the vocab domain `responsibility`: the global row `class_teacher`, which requires a Section (`class_teacher_needs_section`), and the school's own rows, added from the Staff screen. The global `co_class_teacher` row went in the access rule's tidy-up (#198), which also holds a Section to one Class teacher at a time (`class_teacher_taken`, the Section locked while it checks). One open row per person, code and Section; a row keeps its person, code and Section (`responsibility_moves`) and is ended, never deleted (no delete policy or grant). A person's last day, set or moved earlier, ends their rows and their teaching assignments that run past it (`staff_left_ends_assignments`, a trigger on `staff`, #323). Migrations `20260930120000_teaching_groups_and_responsibilities.sql`, `20261110120000_leavers_assignments_end.sql` | 4b |
| Department (a team the admin sets up), its members, head and named jobs | `departments` (`name`, `purpose`, `is_on`, `work_goes_to`, Rahat's `built_in_key`), `department_members` (`staff_id`, `valid_from`, `valid_to`, `is_head`, and since `20261121120000` the head's own days `head_from` and `head_to`, inside the place), `department_jobs` and `department_member_jobs`; a subject's department is worked out by `subject_department_staff()`. A switched-on department never has nobody who can sign in (`department_would_be_empty`, `department_needs_member`; #901), the Office is never switched off (`office_stays_on`) and takes in the school's first admin as it switches on (`office_takes_its_people()`); nobody else joins it by themselves, the admin adds each clerk (audit F-167, `20261222050000`), and a removal leaves a `department.member_removed` line that only the database writes. Written by the admin, read by the school's staff. A request can reach a department (`request_recipients.department_id`, `job_id`, and `handed_at` when the head or the admin hands it to someone), read by everyone in it today and by the admin. A place's `carries_access` (true unless the admin unticks it) gives Finance's `pay.manage`, Medical's `health.manage` and, while the school uses Rahat's transport, Transport's `transport.manage` (`department_gives()`, read by `my_abilities()`); a salary question goes to Finance through `pay_finance_route()`; a staff notice reaches one through `notices.department_id`. `docs/departments.md`. Migrations `20261120220000_departments.sql`, `20261121120000_department_heads_dated.sql`, `20261121180000_work_reaches_departments.sql`, `20261121211000_hand_over_waits_for_its_person.sql`, `20261122040000_office_takes_new_clerks.sql` (its joining rule taken away by `20261222050000_nobody_joins_the_office_by_themselves.sql`), `20261122050000_acceptance_follows_handler.sql`, `20261122070000_departments_carry_access.sql`, `20261122080000_pay_goes_to_finance.sql`, `20261122090000_notice_to_a_department.sql`, `20261223120000_transport_in_the_menu.sql` | Groundwork D1 to D7, #929, #948 |
| Teaching group | `teaching_groups` (`session_id`, `subject_id`, `kind` `whole_section` or `custom`, `class_subject_id` for a whole-section group, `name` for a custom one, `closed_on`) and `teaching_group_sections` (one row per Section the group draws from, sharing the group's session through `unique (id, session_id, school_id)`). A group keeps its session, subject, kind and school (`group_moves`); a custom group needs a name (`group_needs_name`); a group is closed, never deleted by a person (no delete grant or policy); the one exception is an empty Section's own whole-section groups, which go with the Section (`sections_remove_teaching`, below), and closing a group ends its teachers on that day (`teaching_groups_closed_ends_assignments`): a row with no last day, or a last day still ahead, is brought to the closing day, one that already ends sooner is left as it is (#652), and one that begins after the closing day is removed, since it never began (#1065). Migrations `20260930120000`, `20261108010000`, `20261216160000` | 4b |
| Teaching assignment | `teaching_assignments` (`staff_id`, `teaching_group_id`, `valid_from`, `valid_to`, `note`); one open row per teacher and group; keeps its teacher and group (`assignment_moves`), is not made on a closed group to run past its closing day (`group_closed`; one that stops by then is, so a class a cleared last day gives back comes back up to the closing day, #995), and is ended, never deleted by a person; Rahat itself removes one that never began, when its group closes first (#1065), a long-leave plan that gave it is ended, or its teacher's last day comes first (#995). `teaches_group(g)` says whether the signed-in person holds, today, an assignment on a group (date-aware since step 5a); it decides who adds and changes a group's tests (#73). Migration `20260930120000` | 4b |
| How whole-Section subjects fill themselves | `sync_section_teaching(section)`, trigger-only, called after a Section is added and after a `class_subjects` row is added, changes `taught_to` or is removed: one open whole-section group per subject taught to the whole Section, closed (on the day in India) when the subject stops being taught that way, never touching a custom group. Removing a `class_subjects` row whose group has any teaching assignment is refused (`subject_in_use`); an empty Section still goes and takes its own whole-section groups with it (`sections_remove_teaching`), and one with a teacher or a Class teacher on record refuses through its foreign key. Step 5a adds the children: `sync_student_subjects(student, session)`, trigger-only, run when a place is made or ended, when a whole-section group gains a Section (`teaching_group_sections_follow`) and when an exemption is recorded or ended, keeps one open `section_default` membership per open whole-section group of each Section the child holds an open place in, ending it with the place, with the group (`teaching_groups_closed_ends_memberships`, which also brings an end still to come, such as a leaver's last day, to the closing day: `20261124200000`; removes one that begins after the closing day, and in a school's loaded history brings a past end back too: `20261127120000`) or the day before an exemption; it never touches a `chosen` row, and a signed-in person cannot write a `section_default` one (`membership_section_default`) | 4b and 5a |
| Admission | `student_admissions` (`admitted_on`, `class_level_id`, the Class admitted into, empty only for a child a form added by itself until their first place fills it, `left_on`, `leaving_reason`, and since `20261120200000` the four `entered_in_error_` columns that mark an admission taken back as a mistake: when, by whom, their note and the admission number the record gave back; `docs/admissions.md`, "An admission entered in error"); one open admission per child, never overlapping. The admission number stays on the child (`students.admission_no`), not on the admission: the owner's decision that a returning child keeps it (23 September 2026) makes it the child's. It is unique per school through `students_admission_no_uq` on `normalize_admission_no()`, which compares it the way the form reader's `normalizeAdmissionNo` does; blanks are ignored (#86). An uploaded form still writes its number to `identity_claims` too, as the register alarm and as provenance. Since the access rule's tidy-up, read by the admin, whoever holds `pupils.admit` or `pupils.place` and those the details rule reaches; written with `pupils.admit` | 5a, #64 |
| Place in a Section | `enrollments`, rebuilt: `admission_id`, `section_id`, `session_id` (from the Section), `status` (`active`, `section_changed`, `promoted`, `repeated`, `withdrawn`, `completed`, and since `20261120200000` `entered_in_error`; open means active), `valid_from`, `valid_to`, `roll_no`; one open place per child per session (`enrollments_open_uq`), places never overlap and lie inside their admission and session; a place entered in error is the one place that ends the day before it began, so that no day finds the child in it, and only `enter_admission_in_error()` makes one; an open place lasts at most to its session's last day, so next session's places can be made before this session's are ended. No `position`: a roster is ordered by roll number. The stream or combination label arrives with step 6. Read by every member of staff (the catalogue's "every child's name and Section"); since the access rule's tidy-up, a child's first place is written with `pupils.admit` (`child_never_placed`) and every other place and move with `pupils.place` for the Section (`sections_in_scope`) | 5a, #64 |
| Subject membership | `subject_enrollments` (student, session, subject, optional teaching group, `source` `section_default` or `chosen`, `status` `active` or `exempt`, `valid_from`, `valid_to`); the end date says a subject was dropped. An exemption, or a choice not yet in a group, stands alone for its subject; grouped memberships (theory and a practical batch) may sit side by side. Since the access rule's tidy-up, read by the admin, `pupils.admit`, the group's teachers and those the details rule reaches; written with `pupils.admit` and by the child's Class teacher (`children_i_class_teach()`). The admin ticks the children of a group they made through `set_group_children(group, children)` (security definer, signed-in only, admin of the group's school only; it repeats the place, exemption and marks checks of `subject_enrollments_guard()`, which steps aside for a caller with neither `pupils.admit` nor the child's Class; hints `group_fills_itself`, `group_session_over`, `group_children_too_many`, `group_child_not_placed`, `group_child_exempt`, `group_child_has_marks`). Migration `20261109120000`, reverse `supabase/reverse/20261109120000_group_children.sql` | 5a, #64, My calendar 7 |
| Attendance mark | `attendance`, rebuilt: `section_id`, `session_id`, `day`, `slot` (only `'day'` for now), `teaching_group_id` (empty, kept for period-wise attendance), `status`, `notes`; unique by child, day and slot. A mark requires the child's place in that Section on that day (`attendance_needs_place`, #87). `validate_status_vocab` accepts only Rahat's own rows, so attendance takes only the four global marks (#88). Since step 5b: `marked_by` and `marked_at`, filled by `attendance_guard` from the signed-in person who set the status (never from the request; a note alone keeps them); the same guard refuses a signed-in change to a day older than the six before today (`attendance_locked`) or still to come (`attendance_future`), and lets Rahat's own housekeeping through on any day. Read and recorded by the access rule since #64 (`attendance.see`, `attendance.mark`; [staff-kinds.md](staff-kinds.md#6-enforcement)); before it, read by the five original kinds and recorded only by the Teacher kind. Migration `20261001150000` | 5a and 5b |
| Test | `assessments`, rebuilt: `teaching_group_id`, `session_id` (the group's), `term_id` (a term of that session), `name`, `component` (the vocab domain `assessment_component`: theory, practical, internal assessment, project and oral, and a school's own rows), `grading` (only `marks` until grade scales), `max_marks`, `conducted_on` (inside the session, never empty since migration `20261222190000`, audit F-164), `archived_at`. Read and written by the access rule since #64 (before it, read by the five original kinds and added and changed by a teacher of the group or staff who saw every child); no delete grant; `marks` references it `on delete restrict` (#73). A mark requires the child's active membership of the test's group on the day it was held (`mark_needs_membership`, #87), and is never above the maximum | 5a |
| Placing and moving children | `admit_and_place_student` (a new child, their admission and, given a Section, their place, in one transaction), `admit_student` (a child already on the list, coming back), `place_student`, `move_student` (the old place ends the day before, `section_changed`), `end_enrollment` (`promoted`, `repeated`, `completed`, or `withdrawn` from the Section while the admission stays open) and `withdraw_student` (the place and the admission end with the last day and the reason); `correct_last_day` (security definer, for whoever admits that child) moves a recorded last day, and `preview_last_day` answers what it would change and saves nothing (migration `20261226210000`). The others are security invoker, so the table rules decide; each writes a ledger line. `move_preview` (security definer, for whoever holds `pupils.place` for both Sections) makes a move and puts it back, answering the groups that end, those that begin with the day each begins, and the subjects left with no group, counting places from the first day on, those that start later included (migration `20261222215000`). `enter_admission_in_error` (security definer, for whoever holds `pupils.admit`) takes a fresh admission back as a mistake: the place never stood, the record is archived and gives its admission number back (#575) | 5a |
| Re-poured with the same signatures | `in_division()` (from today's teaching assignments on open groups and Class-teacher and co-class-teacher responsibilities, for the five original kinds only; dropped in the access rule's tidy-up), `teaches_group()` (date-aware), and the parent functions `parent_children_display()`, `parent_pending_confirmations()` (both label a child by the open place in the school's current session, so each child appears once, #66) and `parent_child_attendance(stu)` (one row per day: `class_label` is the Section's label, `section` its name, `subject` empty, `grade` the Class's level, `academic_year` the session's name) | 5a |
| A Section's roster | the `class_roster` view, rebuilt: the open places of each Section (`section_id`, `session_id`, `enrollment_id`, `roll_no`, `valid_from`) with the child's name, admission number and record details; security invoker. Since the access rule's tidy-up it carries no date of birth or parents' names, which `child_record` gives by the rule | 5a, #64 |
| The child's identifiers | `identity_claims`, with `claim_type` checked against `admission_no`, `pen`, `apaar`, `board_registration` (#86). A claim stands until `valid_to` closes it: one number of a kind belongs to one child of a school among the standing claims (`identity_claims_standing_value_key`), and a child has at most one standing APAAR ID and one PEN (`identity_claims_one_standing_id_key`). After admission the office (`pupils.admit`) and the admin type a child's APAAR ID and PEN on the child's record, correct a wrong one and take one typed on the wrong child off (`set_child_id()`: a correction or an empty box closes the old claim and keeps it; a record taken back as entered in error gives its number back); the admin, `pupils.admit` and the child's confirmed family read them (`child_ids()`), teachers do not, and the family's page shows them with no way to change them. The transfer cover page prints the standing ones, and is printed again when one changes after it (`transfer_cover_wanted()`). Migration `20261222170000` | 5a, families P6 |
| The form reader's commit | `commit_document_identity(…, p_class_level_id, p_division, …)`: a new child is admitted into the Class the office chose (#84), or on the automatic path into no Class yet (until 4 October 2026 with the capturer's one half; `p_division` now only marks that path); a number another child holds is `register_conflict`. Its link from the form to the child fires `document_links_pin_tasks`, which pins the form's open tasks to the child (#110) | 5a |
| Forms, their links and the scans | `documents` (read, add and change by the five original kinds; no delete), `document_links` (read and add only) and the documents bucket's two rules (`has_original_kind` on the school's folder, applied to the live system by hand, `supabase/storage/documents_bucket.sql`) (#187, #146). Parked since #210: the tables are granted to no one signed in, the bucket has had no rules since 2 October 2026, and the access rule's tidy-up dropped the tables' rules with `has_original_kind` | 5a |
| A child is never deleted | no delete policy or grant on `students`; `marks`, `attendance`, `enrollments`, `student_admissions`, `subject_enrollments` and `student_guardians` refer to the child `on delete restrict`; changes to a child, an admission or a place are copied to the ledger (`students_history`, `student_admissions_history`, `enrollments_history`, #98) | 5a |
| The internal division, retired | `derive_division()`, the `division` columns on Classes, Sections, places, attendance, marks, children, parent links and claims, and the triggers that copied it (`student_division_follows` and others) were dropped by `20261004120000_retire_the_hidden_split.sql` (#64, part 14) | 3 to 5a; gone 4 October 2026 |
| Today's old class, removed | `classes`, `class_assignments`, dropped in step 5a with nothing carried across | 5a |

### Designed later: intended shapes

Sketches only. Each is confirmed or corrected when it is built.

| Later | Intended shape |
|---|---|
| Timetable and periods | Built as `timetable_periods` (ordered by start time, no order column) and `lessons` (always a teaching group, never a bare Section); `docs/timetable.md` |
| Substitution | Built as `staff_absences` and `substitutions`; `docs/timetable.md` |
| Rooms and labs | Built as `rooms` (school, name; no kind yet), named on lessons; `docs/timetable.md` |
| Houses, clubs and teams | Built as `student_groups` (school, kind, name, colour, note, `closed_on`), `student_group_members` and `student_group_posts`, both dated; staff duties through `responsibility_assignments.student_group_id`; a club's Classes in `student_group_classes`; the families' yearly choice in `club_choice_rounds`, `club_choice_round_clubs`, `club_choice_answers` and `club_choice_places` |
| Wings, campuses and shifts | School lists referenced from `class_levels`, `sections` and staff; a separately recognised school is its own `schools` row |
| A house's points | Built as `house_points` (house, day, points up or down, what for, who gave them, and when and by whom they were taken back) |
| Board registration and exam roll numbers | `identity_claims` rows with a claim type for each board and exam |
| Transfer certificates | Built from `student_admissions`, `enrollments`, `subject_enrollments` and `attendance`; the issued certificate is kept as a write-once document |
| Promotion | `next_year_lists` (one for each Class of next year: open, saved or done) and `next_year_list_children` (one line for each child for next year: a Section, leaving, or not yet placed, and what filled it), built (migration `20261224230000`); a first-day step that ends this session's places (`promoted` or `repeated`) and makes the next session's from saved lists, not built yet |
| Period-wise attendance | `attendance` rows with `slot` set to a period and `teaching_group_id` filled in |
| A school's own attendance marks | `vocab` rows in `attendance_status` for the school, each with what it counts as (`present`, `absent` or `leave`); totals and `lib/parent/attendance.ts` fold by that instead of dropping an unknown code |
| Multigrade teaching | `teaching_group_sections` rows drawn from Sections of different Classes, refused today by `teaching_group_sections_one_class` (hint `group_one_class`, migration `20261001130000_small_rules_before_the_first_school.sql`) and by `createGroup` and `addGroupSection` in `app/actions/setup-teaching.ts` (#188) |
| Grade scales | `grade_scales` and their bands (label, lowest and highest percentage); tests with `grading = 'grade'`, and a place on `marks` for the grade given |
