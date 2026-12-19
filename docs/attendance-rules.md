---
purpose: Attendance rules for each Class as built. The least attendance a Class needs in a school year, set by its board or by the school; how Rahat counts a child against it; who sees what; the warnings sent to families; and what is still to come
read_when: Changing attendance_rules, attendance_warnings, the home page's Attendance rules tile, Classes › Attendance rules, a Board rule's shortage list, save_attendance_rule(), remove_attendance_rule(), record_attendance_warning(), attendance_rule_counts(), parent_child_attendance_rules(), parent_child_tests() or child_attendance_rules_to_check(), lib/attendance-rules/, School set-up › Attendance rules, the Rahat bar's attendance_rules or child_attendance_rules, or any screen or Rahat bar answer that says where a child stands against a rule
kind: living
verified: 2026-12-16 at 225833a
---
# Attendance rules for each Class

Aarav is in 10-A at a CBSE school. The Board lets him sit the March exams only
if he was in school on at least 75% of the school days up to 1 January
(CBSE's circular of 4 August 2025). Before this flow Rahat knew no such line:
his mother told the school of a wedding leave without knowing he was already
at 77%, his Class teacher worked the percentages out by hand in December, and
on 3 January the principal found three children of 10-A short, four days
before the Board's deadline, with no record that their parents had ever been
warned, which the Board asks for.

The owner, 22 November 2026: "The only time school is strict about a child's
attendance is if that class has a strict attendance policy set by the school
or the board the school is under", Classes 10 and 12 needing 75% to sit the
Board exams, and other Classes possibly having one too. His answers to the
plan, the same day (1a 2a 3a 4a 5a):

1. **The parent always sees the rule** and where the child stands: the child's
   figure and "can miss N more school days", and on the leave form what the
   leave would do to it.
2. **The Class teacher gets an item** when a child of hers comes close or falls
   below, with a letter Rahat drafted that she edits and sends to the family
   with one press; it is kept as the school's record.
3. **Every day away counts as away**, approved and medical leave included; the
   medical days are listed apart, as the evidence a shortage case needs.
4. **After the rule's day the principal gets the list** of Class 10 and 12
   children below the Board's line, with their medical days, leave reasons and
   the warnings sent, to download. The Board's proforma comes later.
5. **Retests stay in the school's own words**: written in its rulebook in the
   onboarding week, answered by the Rahat bar from there, and on no screen.

This is foundation F4 of [what a CBSE school can configure](school-configuration-model.md):
a lower board line is pointed out, never refused, an actual shortage is warned
about and left to the Board's own process, and the text "CBSE" alone switches
nothing on. Decided by Harsh on 5 Dec 2026 (audit F-158): a board's rules
inform the school and are never enforced; Rahat tells the school where a line
may fall short of the board's.

## The rule

- **One rule of each kind for a Class in a school year**: the board's, and the
  school's own. Each has the least attendance in whole percent, the day it is
  counted up to (empty means the school year's last day, so a changed year end
  carries it along), how many school days left to miss count as "close" (5
  unless the school says otherwise), and where it comes from in words.
- **The admin sets it** in School set-up › Attendance rules, one row for each
  Class, the board's rule and the school's own side by side, under a note
  that says who sees where a child stands (the family, the Class teacher for
  their own Section, the principal and the admin on Classes › Attendance
  rules)
  (`app/[school]/admin/attendance/`, `app/actions/setup-attendance-rules.ts`).
- **Any line from 1 to 100 saves, and a line below the board's is said
  beside it** (audit F-158). Mrs Rao (admin) can set Class 10's own line at
  70%, or the board's own line for Class 10 at 70%, and the rule reads "CBSE
  asks for 75% in Class 10, so this line is below the board's." at a school
  whose board on Settings says CBSE. A school's own line below the board's
  line recorded for the same Class reads "The Board's rule for this Class is
  80%, so this line is below the board's." (`boardGap()` in
  `lib/attendance-rules/setup.ts`; the words in
  `app/[school]/admin/attendance/copy.ts`). Rahat knows CBSE's own line only;
  Classes 10 and 12 are found by their number (`class_levels.standard_level`),
  never their name. Before migration `20261208233000`, `save_attendance_rule()` refused
  these three lines (`attendance_rule_board_floor`,
  `attendance_rule_not_stricter`, `attendance_rule_school_lower`). A child under both rules still
  takes the worse band, so a lower school line never hides the board's.
- **Proposals only fill the form.** At a school whose board on Settings says
  CBSE, Classes 10 and 12 get CBSE's rule proposed: 75%, counted up to the
  1 January inside the school year, "CBSE circular of 4 August 2025". A rule
  of last school year is proposed again for the new one, its day moved to the
  same day of the new year, ahead of CBSE's. Nothing changes until the admin
  presses Save.
- **A change is a new row**; the rule it replaces is marked removed, once, and
  kept, and so is a rule the admin removes. The ledger has
  `attendance_rule.saved` and `attendance_rule.removed` on the school year.
- **A rule never stops a leave, a mark or anything else.** It only informs.

## How a child is counted

`lib/attendance-rules/count.ts` holds the one rule, with a test that pins it,
so every screen and the Rahat bar agree; `attendance_rule_counts()` and
`record_attendance_warning()` count the same way in the database.

- **The count is the report card's**: present days out of the days the
  register was taken for the child, in the rule's school year, in any Section,
  up to the rule's day or today, whichever comes first. A child who joined
  mid-year is counted from the first day the register was taken for them.
- **A child is under the rules of the Class they are placed in on the last
  day counted**, so a child moved to another Class during the year counts
  under the new Class's rules, and the family reads the same ones
  (`attendance_rule_counts()` and `parent_child_attendance_rules()` pick the
  Class the same way).
- **The line is compared with the exact figure, and the percentage shown keeps
  one decimal**: 373 of 500 days is 74.6%, under 75%. Decided by Harsh on 5 Dec 2026
  (audit F-061). The figure is rounded down to its tenth, so a child at 74.96% reads
  74.9% and never 75.0% while short of the line. It always shows its decimal
  ("74.6%", "80.0%"), on every screen, letter, file and Rahat bar answer that gives
  where a child stands (`percentDown` and `shownPercent` in
  `lib/attendance-rules/count.ts`). The rule's own line ("at least 75%") stays a whole
  number. A Section's term table ("Attendance this term"), the Section's own figure
  and a Class's side-by-side table count the term instead (or the whole session,
  when the Class page is asked for it), and show one decimal, cut down, the same
  way, as does a report card's "Attendance" (decided by Harsh on 8 Dec 2026, #1237;
  `termAttendanceOf` in `app/[school]/classes/section-parts.ts`, the card's
  `attendance.percent` in `lib/documents/card-records.ts`).
- **No verdict before 10 days are marked** ("early"): two absences in the first
  week are not a child at risk.
- **Can still miss**: the school days still to come for the child's Class up to
  the rule's day, by the school calendar (from tomorrow, and today too while
  the child has no mark today), assuming the register is taken on each. With
  P present of M marked and R to come, the child can miss k and still meet a
  line of m% while 100 (P + R − k) ≥ m (M + R). The school days still to come
  that a leave already told covers come off k, since they are days away
  already. It is worked out each time it is read, so a holiday added to the
  calendar, or a leave told or taken back, changes it at once.
- **Bands**: below the line; "close" when the child meets it but can miss only
  the rule's close days or fewer, and fewer than the school days left (not
  counting the days a leave already told covers); otherwise met. A child who
  could miss every school day left and still meet the line is met, and "can
  still miss" never names more days than are left. **Once the rule's day has
  passed** the figure stops moving and only met or below remain, except for
  a child with no day marked at all, who gets no verdict. The
  register's seven-day window means the 1 January figure can still be
  corrected until 7 January, CBSE's deadline for shortage cases, and never
  after.
- A child under two rules takes the stricter band (`worseBand`).

## What the family sees

- **Above the register on the child's page**, each rule of the child's Class
  this school year: "The Board's rule for Class X: at least 75% attendance,
  counted up to 1 January 2027", then where the child stands ("Aarav is at 83.3%
  and can miss 6 more school days up to 1 January 2027 and still meet it",
  close or under the line in the warning colour, "and meets it, with no
  school days left up to 1 January 2027" once no school day is left to miss,
  no verdict before 10 days are marked, the final figure once the day has
  passed (with "The register for the last few days up to 1 January 2027 can
  still be corrected until 7 January 2027, and the figure is final after
  that." for the week the register stays open, so the figure is not taken as
  closed while it can still change), and "That counts the 3
  school days of leave already told" when a leave told ahead takes some of
  the days still to come; when such a leave takes more days than the child
  has to spare, the page says the line can no longer be met, as the leave
  form does, even while the child meets it today), every kind of day away
  with the medical days apart, and where the rule comes from
  (`app/parent/AttendanceSection.tsx`, words and choices in
  `app/parent/attendance-rule-view.ts`). A Class with no rule shows nothing.
- **On the leave form**, under the days chosen, what the leave's school days
  would leave the child able to miss under each rule ("This leave is 4 school
  days counted under the Board's rule: Aarav could then miss 2 more school
  days up to 1 January 2027 and still meet it", "Aarav would still meet it,
  with no other school days left up to 1 January 2027" when the leave takes
  every school day left, or that it would put the line out of reach; a day a
  leave already told covers is not counted again, and
  no verdict is given before the page gives one), and the tests that fall
  inside it ("A test falls inside this
  leave: Mathematics, Unit test 2, on Friday, 27 November 2026"). Only words:
  nothing stops the telling (`LeavePanel`'s `about`, given by
  `app/parent/LeaveSection.tsx`). What the school does about a missed test
  stays in its rulebook (the owner's answer 5a).
- **Through the parent's endpoints only**, the contract the phone apps reuse:
  `/api/parent/children/[studentId]/attendance-rules` counts the child's
  standing from the parent's own reads of the rules, the register, the
  calendar and the child's leaves with `lib/attendance-rules/parent.ts`, and
  gives the school days still to come that a leave is counted against; `…/tests`
  gives the child's tests from today on. The child's page reads the rules once
  for both sections and again after a leave is told or taken back.

## What the Class teacher sees

- **On Your Class**, when the Class has a rule this school year, "Attendance
  rules": each rule, how the Section stands ("2 below the line, 3 close to it,
  28 meet it, 2 with too few days marked to say", or "Every child meets it"),
  and each child below or close, the ones needing care first, with the
  child's figure and what the child can still miss ("72.4%, can still reach it
  by missing no more than 2 of 30 school days left", "74.0%, can no longer reach
  it", or "83.3%, can no longer meet it, after 3 school days of leave already
  told" when a leave told ahead takes more days than the child has to
  spare), the warning already kept ("Family warned on 20 November 2026,
  close", or "Family warned on 1 December 2026, before the rule changed" for
  one given before the rule last changed), and "Message family", whose name for a screen reader says
  which rule the letter is about ("Message family: Aarav Sharma, about
  the Board's rule", starting with the button's own words for a person who
  clicks by voice), since a child under two rules has one for each. The
  children's list marks a child close
  or below beside the name, by the stricter of the Class's rules
  (`app/[school]/your-class/page.tsx`, words in
  `lib/attendance-rules/staff.ts`).
- **In "Waiting for you"** (among the later work: it does not ring the bell), one item for each child of her
  Sections close to a rule's line or below it whose family has had no warning
  about that rule at that band or a worse one: "Aarav Sharma is close to the
  Board's 75%" (or "can no longer meet the Board's 75%" when a leave already
  told puts it out of reach), with the figure and "The family has not been
  warned yet." (or, for a family warned before the rule last changed, "The
  family was warned on 1 December 2026, before the rule changed.", and for a
  family warned "close" whose child is now below, "The family was warned on
  20 November 2026 that the child was close to the line."),
  opening the letter. It leaves once the warning is kept or the child is no
  longer close; a family warned "close" is asked about again once the child
  falls below, and a family warned "below" is not asked about again for that
  rule until the rule changes (`lib/attendance-rules/section.ts`, `attendanceRuleItems`, read in
  `app/[school]/waiting.ts`).
- **The letter** (`/[school]/students/[studentId]/attendance-letter?rule=`):
  Rahat drafts it from the register, by the child's first name and never a
  pronoun: the figure up to today, the rule (with "A child under it may not
  be allowed to sit the Board exams." for the Board's rule of Class 10 or 12),
  what the child can still miss or that the line is out of reach (once the
  rule's day has passed, "Aarav was under it on 1 January 2027, the day it is
  counted up to."), the leave
  already told and the medical days, the ask, and the sender's name with
  "Class teacher, 10-A". She edits it and presses "Send": it
  goes to the family in Messages as a message about the child
  (`send_request()`), and `record_attendance_warning()` keeps it as the
  warning against that message. One key is kept for the letter across edits,
  so a second press after a dropped answer returns the letter already sent.
  A family told another way is kept in a few words (up to 300 letters)
  instead; the same person's warning for the same rule, child and band in
  the same words within ten minutes is the same press, kept once, and the
  same words later are a new warning. A family with nobody signed in to
  Rahat is told so after the press, since the letter cannot reach them here
  (`app/actions/attendance-warning.ts`). The page is for the child's
  Class teacher, the principal and the admin; anyone else of the staff is
  told so (#228) and sees nothing of the child's days.
- **Each child is counted by the one counting rule**, from
  `attendance_rule_counts()` run as the person, so the register's own read
  rule decides which marks count. Until the rule's day it is asked with the
  Section named, so the other Sections' children never come back with no days
  counted; the leaves told, the warnings and the school calendar complete the
  count (`app/[school]/your-class/attendance-rules-read.ts`). Once the rule's
  day has passed, it is asked for the whole Class and the count is of the
  children placed in the Class on that day, each listed in the Section they
  are in today: a child who moved Section after the rule's day is with their
  Class teacher today, who is the one who can warn the family, and a child
  who joined the Class after it is not counted under the rule.
- **A warning counts until the rule changes.** Every save makes a new row,
  so a warning kept under an earlier row of the same kind, for the same Class
  and school year, still counts for the rule in force as long as no save in
  between changed the rule: correcting only where a rule comes from (its
  source) never asks again about a family already warned. Decided by Harsh on
  5 Dec 2026 (audit F-050): every change of a rule asks again. A change is a
  new line, a new day the rule is counted up to, or new "close" days (a rule
  with no day of its own is counted to the school year's last day, so naming
  that day is no change); raising a line and putting it back is two changes.
  So when Mrs Rao raises Class 10's line from 75% to 80%, Ms Pillai gets a
  fresh item for Kabir, whose family was warned under 75%, and may send a
  second letter; the item says "The family was warned on 1 December 2026,
  before the rule changed." and the line under Kabir's name "Family warned on
  1 December 2026, before the rule changed". A family warned "close" is still
  asked about again once the child falls below
  (`warningsBelongTo()` in `lib/attendance-rules/section.ts`, used by both
  readers).

## What the principal and the admin see

- **On the home page**, under "Your school at a glance", the "Attendance
  rules" tile while any Class has a rule this school year: how many children
  are below a line, large ("4 below"), how many are close ("9 close to the
  line"), and one line for each Class with either ("Class 10: 3 below, 5
  close"), each child counted once at the worst of their Class's rules, with
  "See list". The principal of the whole school has it beside the other
  tiles; the admin has it too, the one tile on their home
  (`readRulesTile` in `app/[school]/classes/attendance-rules-read.ts`, words
  in `lib/attendance-rules/school.ts`).
- **The list** (`/[school]/classes/attendance-rules`, under Classes): each
  Class with a rule in the school's order, each of its rules (the Board's
  first, with where it comes from), and each Section with its counts and its
  children below or close, as Your Class shows them: the figure, the warning
  kept, and "Message family", which opens the same letter. Each Section
  links to its "Attendance this term". Only the Sections whose register the
  person reads are counted (the admin reads every one; a principal in charge
  of only some Classes reads theirs): each rule is counted once by
  `attendance_rule_counts()` and only those Sections' children are kept, so a
  child is never shown with no days because their days could not be read,
  and a rule of a Class none of whose Sections the person reads is still
  listed, with no child under it. A rule whose day has passed counts the
  children placed on that day, in the Section they were in then, so a child
  who moved since is counted once, where the register had them; such a child
  is marked "No longer in 10-B: moved Section or left the school after 1
  January 2027." and has no letter there, since the letter counts a child
  where they are today: their Class teacher today has them, with the letter,
  on Your Class.
- **On a Section's "Attendance this term"**, when the Class has a rule, a box
  under the term's dates with each rule's line and how the Section's children
  stand against it, "Counted over the school year up to each rule's day, not
  over this term.", and "All Classes"; in the table, "Below, 69.2% this
  school year" or "Close, 86.0% this school year" beside a child's name, since a
  child with a full term can still be under a line the year's earlier
  absences decide. A read of the rules that fails is said in the box's
  place, and the term's table still opens. The box and the tags are shown
  only to a person who reads the Section's register, as the list counts
  (`registersRead()`): a principal in charge of other Classes opening this
  Section would otherwise be told every child has too few days marked.

## The shortage list

The owner's answer 4a of 22 November 2026: on 2 January the principal gets
the list of the children of Classes 10 and 12 under the Board's 75%, with
their medical days, the reasons for their leaves and the warnings sent, to
download. The Board's own form comes later, as its own small flow.

- **Where.** `/[school]/classes/attendance-rules/[ruleId]`, for a Board rule
  only (a rule of the school's own, or a removed one, is not found), reached
  from "Shortage list" under the rule's counts on the list once its
  day has passed, and from "For your information": "Shortage list for Class
  10: the children under the Board's 75% on 1 January 2027", with "See list", from midnight in India on the day after the rule's day (the school
  year's last, for a rule that names none), for 30 days, for the admin and
  the principal of the whole school, as the tile is; it is kept by the Class
  and the day, so a change to the rule that keeps its day does not bring a
  cleared item back
  (`readShortageNews` in `app/[school]/classes/shortage-news.ts`). The
  principal and the admin open it (seesClasses), and only the Sections whose
  register the person reads are counted, as the list counts them.
- **Before the day** it says "The list is made once the rule's day has
  passed, on 2 January 2027." and counts nothing.
- **Above the table** it says once "Leaves and warnings up to 1 January 2027,
  the rule's day.", since the list (rightly, for the Board) leaves out a
  warning kept after that day, which the list by Class still shows.
- **From the day after**, the children counted under the rule who were under
  the line on its day, by Section and then name, each in the Section the
  register had them in on that day: the name, the admission number, the
  Section, the days in school out of the days marked, the attendance, the
  days absent, on leave and on medical leave, every day away counted as away;
  the leaves the family told this school year up to the rule's day, none
  taken back, each with its days and their year, its reason ("No reason
  given" while none came) and the teller's words; and the warnings kept under
  any of the Class's rules this school year up to the rule's day, a removed
  rule included, each with its day, its line ("under 75%", "close to 80%"),
  whether it was a letter in Rahat or how the family was told another way,
  and who warned them. A child counted
  with no day marked is named apart, since Rahat can't say. Outside the admin
  and the principal of the whole school, a child's leaves and warnings are
  read only while the child is placed in the person's own Section or in the
  Classes they are in charge of (`children_i_read_leave_of()`, asked about the
  children under the line alone), so for a child who has since left them, or
  in a Class whose register alone the person reads, both say "Not shown to
  you. The principal or the admin sees them." on the page and in the file,
  rather than "None".
- **Each day of the register stays open for seven days**, so until 7 January
  the page says the register for the last few days up to 1 January 2027 can
  still be corrected, and the list always follows the register as it stands.
- **Download list** saves "Shortage list, Class 10, 1 January 2027.csv":
  one row a child with the page's columns, the days in school and the days
  marked in columns of their own, the leaves and the warnings each in one
  cell, the UTF-8 mark first so Excel on Windows reads Hindi names, and
  the formula guard on every field (`shortageCsv` in
  `lib/attendance-rules/shortage.ts`). It is made in the browser from the
  list on the page, with no second read.
- Rahat does not send the list to the Board, fill its form or work out
  condonation; the list is the evidence a shortage case needs.
  (`readShortageList` in `app/[school]/classes/attendance-rules-read.ts`;
  the list, its words and the item in `lib/attendance-rules/shortage.ts`.)

## Who sees what

| Who | What they read |
| --- | --- |
| Every member of the school's staff | The rules (`attendance_rules`) |
| A confirmed parent | The rules their own child is under, those of the Class the child is in on each rule's last day counted, never who set them (`parent_child_attendance_rules()`), and their child's tests from today on, for the leave form (`parent_child_tests()`, never a mark) |
| Whoever already reads a child's register | That child's days under a rule (`attendance_rule_counts()`, run as the caller, so the register's own read rule decides). Places are read school-wide and marks are not, so a Class teacher who reads one Section's register gets the Class's other Sections' children back with no days counted: Your Class and the letter pass her Section until the rule's day, and after it keep only the rows of her Section's children today |
| Rahat's server alone (the memory page's nightly checks) | For the children it checks, each child's rules this school year and every mark they count, up to the same day as `attendance_rule_counts()` (`child_attendance_rules_to_check()`, `20261214050000`); what it finds reaches staff only through `child_patterns`, which the nightly code gives every counted mark as proof, so its read rule shows the line only to someone who reads them all |
| The child's Class teacher, the principal and the admin | The warnings sent to the child's family (`attendance_warnings`, read as a child's leave is read) |

## The warnings

- `record_attendance_warning()` records that the family was warned about a
  rule as the child came close or fell below it: either a message the person
  sent the family about the child through Rahat (a request whose recipient is
  the child's family), or a few words on how the family was told another way.
  The child's days are counted there, from the register, never taken from the
  screen. The same message pressed twice gives the same warning.
- Only the child's Class teacher today, the principal (or someone in charge of
  the child's Class in the principal's place) or the admin records one, for a
  child placed in the rule's Class that school year.
- A warning never changes and is never deleted; the ledger has
  `attendance_rule.warned` on the child, without the message's words.

## The Rahat bar

- **Staff ask `attendance_rules`** (`lib/agent/tools/attendance-rules.ts`):
  "Who in 10-A is below 75%?", "Where does Aarav stand?", "Can Aarav take
  three days off next week?" and "How many children are below the line?". A
  child's or a Section's answer is the Class teacher's read
  (`readSectionRules()`), the school's answer the principal's
  (`readSchoolRules()`), both under the person's own sign-in, so the bar says
  what Your Class and Classes › Attendance rules say. Only the Sections whose
  register the person reads are answered (`sections_in_scope_list()`, one
  list that is never cut at the API's 1,000 rows, #989; the admin
  every one); another is said to be one they don't read, never shown empty,
  and in the school's answer a Class none of whose Sections they read is said
  to be one, apart from a Class with no Section this school year. The
  school's answer, each Class's and each rule's, and each rule of a
  Section's answer, say how many children are counted and how many of them
  have too few days marked for a verdict ("Every
  child counted has enough days marked for a verdict."), so the bar repeats
  those numbers rather than working them out.
- **Whether the family was warned, and the leave they told,** are read under
  the person's sign-in too, and fewer people read those than read a register:
  the child's Class teacher or in-charge, the principal and the admin (the
  office too, for leaves), as the Board's shortage list asks it
  (`evidenceReach()`). For anyone else the bar says they are not shown, never
  "not warned yet" or no leave told, and a leave being thought of says a day
  the told leave covers may be counted as new.
- **A child is asked for by name or admission number.** The search hands back
  the first 50 children in name order, so when more match and one could be
  past them, the bar asks for the full name or the admission number rather
  than answer for the wrong child; an admission number it found answers.
- **A leave being thought of** is counted as the family's leave form counts it
  (`leaveLines()`): its school days still to come by the calendar of the
  child's Class, a day a leave already told covers not counted again, no
  verdict while too few days are marked, and a leave after the last day the
  rules count up to said not to count under them. Rahat only informs.
- **Parents ask `child_attendance_rules`** (`lib/agent/tools/parent-rules.ts`),
  through the reads the child's page makes: each rule and where the child
  stands, in the page's words (`ruleLines()`); with a leave's days, what it
  would do, how many school days still to come it holds by the calendar of
  the child's Class (and which of those days are not school days), and any
  test inside it, with buttons to the child's attendance and leave, where
  telling the school stays the family's own press. Asked about a number of
  days ("three days off next week"), the bar takes that many first school
  days of the week (from today, for this week), says which it took and counts
  them, rather than asking for the days; the days the answer names and counts
  both start at the first day still to come. When a holiday falls inside, it
  asks once more with the leave made longer.
- **A missed test** is the school's own rule, kept in its rulebook (the
  owner's answer 5a). Rahat is not given the rulebook yet (capability 6, A12),
  so the parent's answer says the Class teacher can say; once the rulebook
  reaches the bar, the answer comes from it, and still on no screen.

## Built so far, and what comes next

| Pull request | What | State |
| --- | --- | --- |
| 1 | The records and their reverse (migration `20261122100000_attendance_rules.sql`), the counting library, School set-up › Attendance rules | Built |
| 2 | The parent: the rule's line on the child's page, the leave form's effect line, the test inside a leave named on the form | Built |
| 3, part 1 | The Class teacher: Your Class and the children's list, her item in "Waiting for you", the letter Rahat drafts and the warning it keeps | Built |
| 3, part 2 | The principal and the admin: the home page's tile, the list by Class, Section and child, the rules on "Attendance this term" | Built |
| 3, part 3 | The Board's shortage list on the day after the rule's day (2 January for CBSE's), with the medical days, the leaves told and the warnings kept, to download | Built |
| 4 | The Rahat bar's answers, staff and parent | Built |

The readings taken, each the owner's to change: a school's own marks such as
half day or late (#88) stay later, and each will say how it counts when it
comes; Rahat does not work out the Board's condonation or fill its proforma;
in the onboarding week Rahat's week-two plan lists the rules under "What
Rahat will set up" and applies them through the same save (capability 6,
A12).

Decided by Harsh on 5 Dec 2026 (audit F-169), built: any month's attendance
register of a Section downloads as a PDF or an Excel file, so the office can
hand 4-A's November register to an inspector. Both of a Section's attendance
pages (the one where the Class teacher takes it, and the read-only one under
Classes) offer "Download a month", with "PDF" and "Excel", to its Class
teacher, the principal, the admin and the office
(`mayDownloadRegister`, `lib/attendance/register-download.ts`); never to
another teacher, who reads every Section's marks but does not keep it, nor to
someone covering it for a day. The file has a row for each child with their
roll number and a column for each school day up to today (and any day that
holds a mark), each cell P present, A absent, L leave, ML medical leave or
– not marked (blank on a day the child was not placed in the Section; a mark
wins over the place), and each child's totals at the end
(`lib/attendance/month-register.ts`; the route is
`app/api/sections/[sectionId]/attendance-register/route.ts`). The shortage
list still downloads as a CSV file.
