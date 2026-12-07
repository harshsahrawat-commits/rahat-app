---
purpose: The approved description of NextGen, the fictional CBSE school whose made-up records Rahat is tested with
read_when: Generating or checking the NextGen package, or changing the NextGen plan
kind: plan
delete_when: The NextGen package is generated, validated and loaded, and anything lasting has moved into the living documents
verified: 2026-12-07 at 2c93c5b
---
# NextGen school brief

**Final version 1 — approved by the founder on 29 September 2026.**
The founder reviewed revision 2, accepted the explanations and requested finalisation:
“Looks good. Let's finalize the next school brief, And then close the session.”
This approval covers the complete school brief and its linked assessment,
planning and package specifications, including the retained school settings and
explicit demo exclusions. The agreed values are now final for version 1.

**Decided by Harsh on 5 Dec 2026 (audits F-241 and F-243):** NextGen keeps only
the five finished sessions, 2021–22 to 2025–26, as version 1 does, and some
children leave or change Section during the year, so the leaving screens can be
tested. Not built yet: neither version has that movement, and version 2 below
still holds the sixth session.

**Version 2: revised and approved by the founder on 15 October 2026** ("Approve, start Stage B"). On
15 October 2026 the founder added a sixth session, **2026–27** (1 April 2026 to
31 March 2027), reversing the earlier choice of five sessions, so that Rahat can
later hold a school in use today. Records stop on **31 March 2027**: the 2027
Board papers are sat, but their results, the May second Class X examination,
the summer supplementaries and the April school re-examinations are not
generated, so those outcomes stay pending. The new Class IX scheme moves to its
real year, 2026–27 (section 9). Version 2 is generated into
`artifacts/nextgen/v2/`, beside version 1, which stays unchanged in
`artifacts/nextgen/v1/`. Every other agreed value below is unchanged.

**Generated on 12–13 October 2026, ahead of the loading dock.** The founder first
ordered (29 September 2026) that the offline package wait for the pre-load
done-gate (phase 8 of "The sequence before loading" in the
[onboarding plan](school-onboarding-plan.md)); on 9 October 2026 the founder moved
generation ahead of it. The generation session executed the approved package
scope without reopening settled school choices; the package and its validation
report are in `artifacts/nextgen/v1/`. Loading it into Rahat still waits for the
loading dock and the done-gate. **English only (the founder, 12 October 2026):**
every file in the package is in English; the spoken-language lines below describe
the fictional school and produce no Hindi or mixed-language material, and Hindi
and Sanskrit appear only as subjects.

This brief, the [assessment specification](nextgen-assessment-specification.md),
the [package contract](nextgen-generation-contract.md) and the small
[planning configuration](nextgen-plan.json) form the approved specification for the generation session.
[Planning validation](nextgen-planning-validation.md) checks its arithmetic.
The earlier conversations are archived in the
[decision history](https://github.com/harshsahrawat-commits/rahat-app/blob/e8a220dd7f063320bd9daa5fbeb46c4c7e89a3d4/docs/nextgen-decision-history.md).
Where it or earlier research says an item is still open, this final brief
and its explicit source limitations take precedence.

## Latest direction: current guidance for the demo

**Agreed:** use a current-rulebook simulation, with the rulebook frozen at
**28 September 2026**, prioritising official 2024–2026 material. Keep six
sessions, **2021–22 through 2026–27** (the sixth added by the founder on
15 October 2026). The first five form a fictional history; they are not a
reconstruction of the rules, closures or pandemic arrangements of those years.
2026–27 is the real current session, so its rules are the ones in force. Older provisions still incorporated by current authority remain
identified dependencies, not the default simply because they are familiar.

**Language policy revised after the founder's review:** English is the teaching
medium throughout and the usual textbook language for non-language subjects.
Teachers may explain in Hindi when helpful. School conversation may use English,
Hindi or a mix. Hindi and Sanskrit remain language subjects where offered.
There is no separate Hindi-medium option or formal alternative-medium bridge
programme in this demo. This supersedes the earlier acceptance of that proposal.

**Selected demo scope:** the founder also excluded reserved-admission/quota
records. These exclusions are deliberate limits of the fictional package, not
claims that real schools are exempt from the referenced requirements. Preserve
the official research separately; do not generate fake compliance or exemption
evidence for omitted provisions. Learning support and the agreed specialist staff
remain included; rejecting a reserved-seat allocation does not remove support.

This task produces a school specification and offline records. It does not
implement Rahat's configuration screens, managed agents, onboarding system or
backend, and does not load or wipe a database. Item 1's configuration foundation
is already accepted. Rahat's configurability was decided separately on
29 September 2026 ([product architecture](rahat-product-architecture.md), #171).
Any work entering those areas must be flagged as scope drift.

## 1. School, sessions and people

| Item | Specification | Basis |
| --- | --- | --- |
| Identity | NextGen Public School, a fictional private, co-educational CBSE day school in Delhi, with transport | Agreed school type and fictional name |
| Management | Unaided, non-minority school run by a fictional non-proprietary educational society; own-site campus in the Rohini area, not a DDA-allotted-land case | Agreed fictional management/site assumptions |
| Classes and Sections | Balvatika-I, II, III, then I–XII; Sections A–E in every Class | Agreed |
| Opening strength | 35 per Section, 175 per Class, 75 Sections and 2,625 pupils each session | Agreed; opening roster is a dated fact, not a six-year identity count |
| Sessions | 1 April–31 March; 2021–22, 2022–23, 2023–24, 2024–25, 2025–26, 2026–27 | Agreed; 2026–27 added by the founder on 15 October 2026 |
| School terms | Term I: April–September; Term II: October–March | Agreed school-year arrangement |
| Record dates | The last school session ends 31 March 2027, and nothing later is generated; 2025–26's later results and corrections (May–September 2026) fall inside that span | The founder, 15 October 2026: records stop on 31 March 2027; one complete history, not two viewing modes |
| Admission ages | Normal age on 31 March before entry: Balvatika 3+, 4+, 5+; I 6+, then coherent progression | Agreed; steady-state simulation, not Delhi's actual phased rollout |
| Identity | One immutable ID per person; separate admissions, session enrolments, Section/subject memberships and effective dates | Agreed |

Dates of birth and identities persist as pupils advance through the Classes.
Opening 2021 records may contain earlier admission dates, but there is no extra
pre-2021 session dataset. School and Board identifiers are visibly fictional.

**Agreed starting population:** 2,625 children in 2,000 families: 1,425 one-child,
525 two-child and 50 three-child families. Keep coherent sibling/guardian links,
twins, non-parent guardians, different surnames within a family, staff children,
home languages and spelling variations.

**Simplified six-year history:** remove the manufactured mid-year arrivals,
withdrawals, transfers, returns, repeat-year and Section-shuffle cases. Pupils
normally advance one Class each year. Each later year adds 175 new Balvatika-I
pupils, while the previous XII cohort completes school. This ordinary progression
is needed to keep ages, identities and the opening strengths coherent; it is not
a transfer-testing scenario. Preserve Sections where practical; the agreed XI
stream allocation may change a pupil's Section when they enter XI.

The resulting distinct-pupil count is **3,500**: 2,625 initially plus five intakes
of 175. Every session still has 75 Sections and 2,625 opening pupils; the six
opening rosters contain 15,750 places. Generate no extra pupil churn or forced
repeat enrolments to test additional workflows. If an assessment needs support
or a retest, its dated outcome must remain compatible with the selected normal
progression; do not silently reintroduce repeat-year scenarios.

**Reserved admissions excluded:** generate no allocation of 44 reserved places,
EWS/DG/disability admission quotas, allotment documents or statutory-entitlement
fee-waiver scenarios. Retain voluntary school concessions and the accepted
learning-support provision. This is a demo coverage limit, not a repeal or
reinterpretation of the reference rules.

**What the record dates mean:** 31 March 2027 is the end of the final school
session, and nothing after it is generated. A Board result issued in May 2026
belongs to 2025–26 and falls inside that span, so 2025–26 stays complete. In
2026–27, X and XII pupils sit their Board papers in February and March 2027, but
the results (May 2027), the second Class X examination, the XII supplementaries
and the April 2027 school re-examinations and compartments come after the cutoff.
Those outcomes are recorded as pending: X pupils' move into XI is not yet made,
XII completions record the finished school course with the Board outcome
pending, and a pupil awaiting an April re-examination has no final outcome. We do not build separate date-viewing
features. School reports and later results retain their real sequence: a March
report cannot already contain a result first issued in May.

## 2. Calendar and school day

**Agreed week:** Balvatika Monday–Friday; I–XII Monday–Saturday except second
and fourth Saturdays. Sundays are closed. Holidays override the normal week.

**Agreed Balvatika day:** 8:30 am–12:30 pm. This is NextGen's four-hour setting;
research did not establish a CBSE mandate for those exact clock times. Use welcome
and conversation, play/language/numeracy activities, outdoor movement, creative
work, snack, hygiene and rest. Do not impose a secondary-style examination or
lecture timetable on young children.

**Agreed I–XII day and blocks:** 7:30 am–1:45 pm.

| Time | Use |
| --- | --- |
| 7:30–7:45 | Assembly and welcome |
| 7:45–10:25 | Four 40-minute learning periods |
| 10:25–10:55 | Meal and break |
| 10:55–1:35 | Four 40-minute learning periods |
| 1:35–1:45 | Dispersal |

I–II use age-appropriate activity blocks within this envelope. Working Saturdays
retain the day but allow projects, arts, sport, skills and support lessons.
Assembly, meal, dispersal and examinations are not automatically counted as
instructional hours.

**Agreed closures:** summer 21 May–30 June; winter 1–7 January; five days centred
on the dated Diwali holiday; year-end 28–31 March. The dated holiday list in
[nextgen-plan.json](nextgen-plan.json) borrows official government-office calendar
dates as school choices, without claiming those office circulars bind NextGen.
Overlapping holidays are counted once. No pandemic history is recreated.
The founder noted that these vacations are shorter than in many real schools
and explicitly accepted that simplification for this demo. Do not reopen or
lengthen them merely to make the example more realistic.
Any exceptional closure has its own scope, reason and replacement lessons.

| Session | Balvatika days | Ordinary I–XII days |
| --- | ---: | ---: |
| 2021–22 | 207 | 229 |
| 2022–23 | 209 | 233 |
| 2023–24 | 208 | 232 |
| 2024–25 | 210 | 232 |
| 2025–26 | 210 | 231 |
| 2026–27 | 208 | 230 |

The elementary calendar has at least 200/220 working days and 800/1,000 hours for
I–V/VI–VIII respectively. Even reserving 80 hours per year for examinations and
non-instructional events leaves over 1,140 hours. The final lesson-level check
must still demonstrate the actual hours; this planning margin is not a substitute.
Board Classes have separate February/March exam and study-leave eligibility.

**Agreed assessment windows:** mid-year in September; school annual papers in the first
three weeks of March, avoiding holidays and pupil clashes; school retests in
April/May within the applicable limits. III–VIII periodic tests are in July and
January; IX–X use three in July, November and January, with best-two selection
where prescribed. XI has formative checks alongside its formal mid-year/annual
scheme. XI/XII Mathematics also has the three prescribed periodic tests, scheduled
in July, November and January. X/XII have mid-year and December/January pre-board practice; ordinary practice-paper totals do not
automatically become Board theory marks. Prescribed school internal assessment
and subject-specific practical/project marks do contribute to the final result. Exact dates are generated within these
windows and validated against the calendar and course enrolments.

## 3. Language, learning areas and teaching groups

**Agreed English-medium policy:** non-language teaching and textbooks are in
English throughout the school. Teachers may explain in Hindi when it helps.
Conversation among pupils and staff may be English, Hindi or mixed. Hindi and
Sanskrit classes use the relevant language. This is the entire selected medium
policy for NextGen: no Hindi-medium stream, 50-pupil alternative-medium intake or
separate familiar-language instruction programme. Home-language information may
remain a pupil/family fact without changing the teaching medium.

### Balvatika–VIII: accepted learning-area table

| Classes | Learning areas |
| --- | --- |
| Balvatika-I–III | Hindi/English language development, early numeracy, surroundings, art/music/movement, physical development, personal/social habits and play |
| I–II | English, Hindi, Mathematics; environmental awareness through integrated activities; Art, Music and Physical Education |
| III–V | English, Hindi, Mathematics, Environmental Studies / The World Around Us; Computing, Art, Music and Physical Education |
| VI–VIII | English, Hindi and Sanskrit; Mathematics, Science, Social Science, Computing, Art, Music, Physical Education and Work/Skill Education |

Current CT/AI provision sits within Computing and integrated work: **50 annual
hours in III–V, integrated with subjects; 100 in VI–VIII: computational thinking 40,
introductory AI 20 and interdisciplinary projects 40**
([CT/AI framework](https://cbseacademic.nic.in/web_material/CurriculumMain27/CTAI_Pri_2026-27.pdf),
printed pp.8, 17–18, 22 / PDF pp.10, 19–20, 24). Subject and Computer teachers
share the work, and assessment is by activity and project. Count integrated
minutes once in the school day; do not count these hours again as a separate
Computing subject. VI–VIII also have **110 hours of Kaushal Bodh** (CBSE
Skill-81/2025; see the [current rulebook](nextgen-current-rulebook.md)),
with three projects covering work with life, materials/machines
and human services. Use gardening, simple making/repair and community-service
projects suited to the fictional facilities. Computing and optional IT do not
replace vocational education. These current lower-stage arrangements are frozen
across the six sessions.

### IX–X: accepted individual choices and agreed transition

| Simulated session | IX | X |
| --- | --- | --- |
| 2021–22 to 2025–26 | English plus individually chosen Hindi or Sanskrit; legacy course version | Continue each pupil's two main languages from IX |
| 2026–27 | English R1; chosen Hindi or Sanskrit R2; the other Indian language as school-assessed R3 | Continue the two-language course from IX in 2025–26 |

For example, a pupil who chose Hindi in IX in 2025–26 keeps English and Hindi in
X in 2026–27, as CBSE's Acad-49/2026 keeps two languages for continuing X in
2026–27. A pupil entering IX in 2026–27 who chooses Hindi also studies Sanskrit
as R3; that pupil's X year (2027–28) is not generated. 2026–27 is the scheme's
real year. Record the real circular dates (Acad-33/2026, 15 May 2026, which made
R3 compulsory from 1 July 2026; Acad-49/2026, 10 July 2026) separately from
NextGen's effective date: the whole scheme, R3 included, applies from 1 April
2026 (the founder's choice of 1 October 2026 of one start date for everything,
kept on 15 October 2026 when the scheme moved to its real year; section 9, #191).

Earlier/continuing courses retain English Language and Literature 184, Hindi B
085 or Sanskrit 122 as applicable, with Mathematics, Science 086 and Social
Science 087. These pupils also have the compulsory internally assessed areas Art
Education, Health and Physical Education and Work Experience, with Work Experience
integrated as their scheme prescribes. These areas are separate from the new IX
Art Education and Physical Education and Well-being courses, and from XI–XII
PE 048. New IX course/level versions are identified
separately; do not relabel the new English course “English Language and Literature”
or automatically assign the old Hindi B code. Use verified official codes where
published and a stable local course ID otherwise, with a reason for a blank
external code. **French and German are not offered.**

The new IX cohort also studies Mathematics, Science, Social Science, mandatory
Vocational Education/Kaushal Vikas, Individuals in Society, Art Education,
Physical Education and Well-being, and CT/AI modules under the current scheme.
This whole course transition accompanies the already accepted language transition.
The founder accepted using the common curriculum without the optional Advanced
Mathematics/Science courses for this first package; no pupil is denied the compulsory common curriculum. Continuing X retains
its Basic/Standard Mathematics arrangements. Optional **IT 402** starts in IX and
continues in X; it is additional to the compulsory areas. Computer Applications 165
and Artificial Intelligence 417 are not offered alongside it, and IT 402 is a
different course from XI–XII Computer Science 083.

**Agreed initial choices:** 140 Hindi / 35 Sanskrit per IX/X Class, with 70 pupils
opting for IT. These are starting distributions, not yearly quotas: continuation and new cohort choices determine later totals. Continuing X starts with 140 Standard
and 35 Basic Mathematics choices; later cohorts have individually recorded choices.
The 2026–27 IX cohort's X year (2027–28) is not generated.

Standard (041) or Basic (241) Mathematics is the pupil's Class X Board-paper
choice, made at X registration
([CBSE Acad-03/2019](https://www.cbse.gov.in/cbsenew/Examination_Circular/2019/03_Circular_2019.pdf),
10 January 2019, PDF p.1; to pin before generation uses it). Syllabus, classroom
teaching and internal assessment are common, and IX has no two-level examination,
so the Board-paper choice does not create separate school Mathematics groups.
Record each course with its stage: secondary Basic 241 is not senior-secondary
Applied Mathematics 241, which NextGen does not offer.

### XI–XII: accepted combinations

English Core 301 is in every main-five combination.

| Combination | Four subjects in addition to English Core |
| --- | --- |
| PCM with Computer Science | Physics 042, Chemistry 043, Mathematics 041, Computer Science 083 |
| PCB | Physics 042, Chemistry 043, Biology 044, Physical Education 048 |
| PCMB | Physics 042, Chemistry 043, Mathematics 041, Biology 044 |
| Commerce with Mathematics | Accountancy 055, Business Studies 054, Economics 030, Mathematics 041 |
| Commerce without Mathematics | Accountancy 055, Business Studies 054, Economics 030, Physical Education 048 |
| Humanities | History 027, Political Science 028, Economics 030, Psychology 037 |

One optional sixth subject may be **PE 048 or CS 083**, excluding a subject already
in the main five. Main-five order and sixth subject remain explicit. HPE, Work
Experience as prescribed, and General Studies remain distinct internal areas;
academic PE does not replace them.

Sections A/B are Science (70 pupils), C/D Commerce (70), E Humanities (35).
Agreed initial combinations: PCM 30, PCB 30, PCMB 10; Commerce Maths 35 and
without Maths 35; Humanities 35. Start with 15 PE and 15 CS sixth-subject pupils
per Class, selected from eligible combinations. Individual choices continue
XI→XII; subsequent totals are derived, never forced by switching continuing pupils.
The school's own X pupils are allocated to the accepted XI Section/stream
arrangement; v1 has no new XI admissions (see the
[package contract](nextgen-generation-contract.md)).

### Timetable, groups and facilities

Whole-Section teaching is normal through VIII. IX–X common subjects use Sections,
with cross-Section language/option groups. XI–XII English uses Sections; other
subjects combine pupils across compatible Sections where useful. Theory groups
are at most **35**, and Science/CS/Psychology/IT practical batches at most **18**.
Batch membership and the practical teacher are dated independently of the Section.
Main-five and sixth-subject pupils may share one course group, within the 35 cap.
A full 35-pupil practical group splits 17 + 18. PE activities use their own
spaces and are not laboratory batches. Different combinations may share a Section;
a pupil's Section does not determine their subjects.

**Timetable explanation:** eight 40-minute periods each Monday–Friday means
40 lesson slots per Section per week, not 40 hours and not one teacher teaching
all 40. Five periods of a subject equal 200 minutes weekly; seven equal 280.
A double practical occupies two adjacent periods (80 minutes) within that subject's
allocation. Working first/third/fifth Saturdays add the agreed day's slots for
required projects, skills, arts, PE, clubs and support. A teacher's separate
28-period workload ceiling leaves time for preparation and other duties.

The generator will allocate subjects, groups, teachers and rooms to those slots
and verify there are no clashes. The founder need not choose every slot.
Senior main subjects normally receive 5–7 periods weekly, including practicals;
an optional sixth receives its own adequate lesson/practical allocation, not
“free periods” in which the pupil is simultaneously taught another subject.
The final timetable must deliver each adopted syllabus's time requirement and
cannot double-book pupils, staff, rooms or vehicles. Allocate integrated CT/AI
and vocational hours explicitly before filling discretionary enrichment slots.

**Agreed facilities:** 75 home classrooms; separate Physics, Chemistry, Biology
and Psychology labs; four computer labs with 36 workstations each; two skill
workshops, which are NextGen's fictional composite skill lab (Skill-13/2026 in the
[current rulebook](nextgen-current-rulebook.md)); art/music spaces, library,
sports areas, counselling/support rooms, infirmary and accessible circulation/toilets. Practical batches remain at most
18 even where the room has more seats. Facility records cover teaching/service
availability, not an inventory or fabricated real affiliation certificate.

## 4. Assessment, reports and family meetings

The [assessment specification](nextgen-assessment-specification.md) is part of
this brief. It separates raw paper maxima, weighted result contributions,
qualitative learning evidence, promotion decisions and Board-issued outcomes.
Neither earlier 100-mark/50-mark examples nor the four-PT example is a requirement.

| Stage | Selected basis |
| --- | --- |
| Balvatika–II | Observation and children's work; developmental/competency records and HPC; no invented formal examination papers |
| III–V | Core written mid-year/annual papers out of 50; Delhi result weighting 20 mid-year + 50 annual + 30 internal |
| VI–VIII | Core written papers out of 60; same 20 + 50 + 30 weighting |
| IX major subjects | Raw 80-mark papers; Delhi school-year theory 30 mid-year + 50 annual, plus 20 internal |
| IX IT | 50 theory + 50 practical, with dated component work and Delhi mid-year/annual weighting |
| New IX other compulsory areas | Their own current course schemes; R3 is a 100-mark multi-component internal assessment, not a 100-mark exam |
| XI | Subject-specific 80+20 or 70+30 schemes and applicable Delhi school-year weights |
| X/XII | Board theory plus the prescribed school internal/practical/project contribution; ordinary practice exams and formal school reports remain separately identified |

**Clarification about internal and external marks:** school-assessed work does
contribute where the subject scheme requires it. Class X major subjects normally
combine 80 Board-theory marks with 20 school internal marks, including the
prescribed periodic-test component. Class XII Mathematics has 80 theory plus
20 school internal marks (tests 10, activities 10). Physics has 70 theory plus
30 practical marks. Its record/project work and final practical assessment sit
within that 30; an internal and an external examiner do not create two extra
30-mark components.

CBSE appoints no external practical examiner for Class X. For specified XII
practical/project subjects, the school appoints an internal examiner and CBSE
appoints the external examiner. English Core and Mathematics have school internal
assessment rather than that external-practical arrangement. The assessment
specification preserves the subject-by-subject mapping, evidence and submitted
marks. School practice reports and confidential Board submissions remain distinct.

**Two formal school reports and their issue dates are agreed:** mid-year on the last eligible school
Friday in September and annual on the last eligible school Friday on/before
27 March. Reports may record a provisional outcome or outstanding reassessment;
a later supplement/correction does not rewrite the original. X/XII annual school
reports explicitly say the Board result is pending when it has not arrived.
Choose/adapt the official NCERT/PARAKH HPC formats for each curricular stage,
retaining useful numerical annexures and narrative progress. All pupils active
at each issue date receive their report: **31,500 initial report documents**
across six sessions, plus separately counted amendments. There are no withdrawal/leaving-summary scenarios in this version; normal XII
completion is recorded separately.

**Four PTMs are agreed:** July, October, December and March, plus need-based
meetings. The agreed ordinary dates are second Saturdays in July/October/December
and fourth Saturday in March. Where these coincide with a festival/vacation,
move to the nearest preceding available non-holiday second/fourth Saturday and
publish the dated change. PTMs are appointments, not automatically whole-school
pupil attendance days. Record invited families, actual participants, absence,
rescheduling and meeting notes separately. Include a curriculum-orientation
meeting when the new IX scheme begins.

Ongoing personalised feedback is additional to formal reports and meetings.
The package contains complete scheduled monthly teacher-feedback records for
active pupils, linked to the evidence available at that date. This does not claim
that Rahat already generates all these forms of feedback in the product.

**Basic authority only:** subject teachers own subject records; the Class teacher
owns the consolidated pupil overview/report; the Principal holds school-level
release responsibility. The school office records authorised changes. Preserve
issued versions and correction reasons. No four-stage human approval chain is
required. The planned managed agents will coordinate work within school authority.

## 5. Leadership, staff and support

The [researched leadership structure](nextgen-staff-and-authority.md) is accepted:
one Principal, Junior/Senior Vice Principals, five stage coordinators, department
heads, a separate School Administrator and specialist/operational teams.
There is **one Class teacher per Section and no co-Class teachers**. Temporary
substitution is a dated assignment, not a standing second Class teacher.

Junior VP covers Balvatika–V (1,400 pupils); Senior VP covers VI–XII (1,225).
The five coordinator scopes remain Balvatika–II, III–V, VI–VIII, IX–X and XI–XII.
Coordinators and HoDs are responsibilities of existing teachers, not duplicate
employees. The governing society/SMC/Manager hold their applicable governance
roles; they do not automatically gain Rahat accounts or access permissions.

**Agreed funded roster: 286 staffed posts**, including contracted operational
staff, plus a visiting medical practitioner recorded as an external service.

| Staff group | Posts |
| --- | ---: |
| Qualifying general/subject teachers, including coordinator/HoD holders | 160 |
| Principal and two Vice Principals, additional to the 160 | 3 |
| Physical Education teachers | 10 |
| Wellness / career counsellors | 6 / 2 |
| Special Educators | 6 |
| Early-years assistants, not co-Class teachers or qualifying teacher posts | 15 |
| Librarians / laboratory assistants / IT technicians | 2 / 4 / 2 |
| School Administrator | 1 |
| Accounts / admissions / records / reception | 2 each |
| Nurses | 2 |
| Transport manager / dispatcher | 1 each |
| Drivers / bus attendants, including cover | 20 each |
| Security / housekeeping / premises | 8 / 12 / 3 |

The 160 qualifying posts exceed the Section-ratio floor of 113; they cannot be
filled by counting the same teacher's three responsibilities three times.
Agreed allocation: 24 early-years, 40 primary, 45 middle/secondary, 31 senior
subject teachers and 20 cross-stage language/art/music/Computing/skills/cover
teachers. Qualifications and actual assignments govern who can cover a lesson.
Teachers normally have at most 28 forty-minute contact periods weekly; five
coordinators have at most 18, and ten HoDs at most 22. Plan the required teacher
working/preparation time and at least 50 annual CPD hours, including the required
external/in-house allocation. Stage leaders are not automatically extra hires.

Six Special Educators cover the agreed initial needs of 10 Balvatika, 20 primary,
12 middle and 12 secondary/senior pupils, with two primary and two older-stage
specialists among them. Later caseloads are derived from actual histories and
checked against the Special Educator norms of 1:10 (primary) and 1:15 (upper
primary), sourced in the [current rulebook](nextgen-current-rulebook.md), and
required competence. Six
wellness and two career counsellors are separate appointments. Support provision
is tied to need; marks and behaviour must not be assigned from disability labels.

Generate dated staff continuity and turnover: eight teacher and two operational
replacements per year after the initial opening, plus leave and covered
substitutions. Retain IDs on genuine returns. Vacancies cannot leave required
teaching, care, transport or release responsibility uncovered. A workload total
alone is not proof that the eventual timetable is feasible.

## 6. Houses, councils and activities

**Agreed houses:** Udaigiri green, Nilgiri blue, Himgiri yellow, Vikrant red.
Membership persists across sessions; siblings normally share a house. Balance
new allocations without moving continuing pupils solely to force equal totals.

**Agreed councils:** 16 junior posts and 16 senior posts each year: Head Boy,
Head Girl, their deputies, Sports Captain/deputy, Cultural Captain/deputy, four
House Captains and four House Vice-Captains. Junior leaders are from V and deputies
from IV; senior leaders XII and deputies XI. Appointments run May–March, use pupil
nominations and teacher selection under the Principal, and have dated replacement
records. No procedural approval questionnaire is required. Include one vacancy
and replacement in each council per year.

The agreed ten clubs cover reading, English/Hindi expression, Sanskrit/heritage, science,
mathematics, computing, environment, visual art, performing arts and community
service. Every III–XII pupil has one main club, with additional sports/team
membership where chosen; younger children have integrated activity participation.
There are 24 dated major events per session, including sport, arts, exhibitions,
service and house competitions. Record cancellation, participation, awards and
house points independently. Agreed house points: first 10, second 6, third 4;
ties share the average of the occupied place-points, with the next rank skipped.
Cancelled events award none. School total and each pupil/team's contribution
must reconcile. These counts and rules are school choices, not CBSE quotas.

## 7. Fees and financial records

**Agreed fictional monthly tuition, flat across all six sessions:**

| Stage | INR/month |
| --- | ---: |
| Balvatika | 4,000 |
| I–V | 5,000 |
| VI–VIII | 6,000 |
| IX–X | 7,000 |
| XI–XII | 8,000 |

Bill tuition in 12 monthly instalments, due on the 10th. All selected pupil enrolments cover the full school session, so no mid-year
admission/withdrawal tuition-proration cases are required. Transport is separate,
INR 1,500 / 2,000 / 2,500 monthly by the assigned distance band, excluding June;
pro-rate changes and charge no transport before a service starts or after it ends.
No development charge, capitation, compulsory donation, automatic late fine or
fictional annual fee increase is needed for this package. Rates are made up;
CBSE does not prescribe this tariff. Record a fictional existing approved schedule
without pretending to settle current Delhi fee litigation or fee-fixation procedures
(sources in the [current rulebook](nextgen-current-rulebook.md)).

Reserved-category entitlement billing is excluded from this demo.
Voluntary school concessions remain 10% tuition for an eligible younger sibling, 50%
for staff children, and 50% dated hardship awards. Apply the largest applicable
school concession, not stacked percentages. Do not generate the removed statutory-entitlement cases.
Allocate fee relief to individual children even when siblings share a payer.

Keep charges, concessions, payments, receipt numbers, allocations, credit notes,
refunds and arrears separate. Use integer paise and half-up rounding at the charge
line. Include UPI/bank/cash/cheque receipts, partial, late and advance payments, a returned
cheque, duplicate bank-notification handling and a corrected allocation.
Never turn unpaid fees into a pupil's absence, failed result or a missing report.
Maintain complete ledgers for every liable pupil through the cutoff, with complete
record-level receipts; representative receipt PDFs are counted separately.
Payroll, general accounts, vendor procurement and inventory are outside this package.

## 8. Transport

**Agreed service:** school-managed contracted CNG buses within the fictional
Rohini catchment, with ordered stops, pupil seating capacity, licensed driver,
attendant and dated vehicle validity/safety records. No real vehicle or employee
identifiers are copied. Recorded school safety responsibilities and adult handover
are based on the official guidance and school example in the
[current rulebook](nextgen-current-rulebook.md).

Opening uptake: 840 I–XII pupils on 18 routes, plus 105 Balvatika pupils on three
separate services. Use 18 operating buses and one spare, each with **48 pupil
seats plus two adult passenger seats**, with the driver separately accommodated.
Three buses may serve both timings only where their actual route durations and
turnaround fit. Older pupils arrive by 7:20 and depart after 1:45; Balvatika arrives
by 8:20 and leaves after 12:30. Validate each trip rather than assuming a bus can
be in two places because both routes fit its seating capacity.

Uptake later follows the pupils' choices and vacancies, rather than forcing 945
riders every year. Add dated stop changes, temporary authorised pickup, bus/driver
substitution and cancellations. Maintain AM/PM trip manifests and boarding/handover
records for every scheduled user, including absent/not-travelling states.
Transport attendance and classroom attendance are separate records. Fleet capacity,
staff cover and valid service dates are required throughout; transport charges
follow the effective assignment, not the opening roster alone.

## 9. Generation boundary

The founder's final approval preserves the agreed school choices and
simplifies the selected demo coverage. Dates and timetable are explained above.
The complete-package contract now uses 3,500 distinct pupils over six sessions
(3,325 over five in version 1) and omits pupil churn, reserved admissions and
alternative-medium scenarios. Source limitations
remain visible; this is a CBSE-informed demo, not a claim that every real-school
regulatory requirement is represented.

The founder asked for the **entire offline package** to be generated in its own
session, first after the pre-load done-gate in the [onboarding plan](school-onboarding-plan.md)
and, by the order of 9 October 2026, ahead of it. That session (12–13 October
2026) used this approved brief and the [generation contract](nextgen-generation-contract.md),
generated and validated locally without restarting the interview, and resolved
only genuine conflicts, recording each choice in the package's `README.md`.
Version 2 is generated the same way, in its own session from 15 October 2026,
after the founder approved this revision that day; it does not change version 1's files.

**Current status:** final brief approved; onboarding item 2 complete. School-data
generation (item 4) is done for version 1: 57 independent checks pass with zero
failures, the manifest is complete and a second generation reproduces the package
byte for byte. Version 2, which adds 2026–27, was approved by the founder on
15 October 2026 and generated into `artifacts/nextgen/v2/` the same day: 59
independent checks pass with zero failures, the manifest is complete and a second
generation reproduces it byte for byte. No database loading or backend work is authorised; loading waits
for the loading dock and the done-gate.

**Version 2 decisions** (the founder, 15 October 2026):

1. **A sixth session, 2026–27, in full**, 1 April 2026 to 31 March 2027, following
   the same patterns as the others: 175 new Balvatika-I pupils, the 2026 XII pupils
   complete school, 35 per Section, and eight teacher and two operational
   replacements. CBSE's circular Aff-07/2023 sets the session as 1 April to
   31 March.
2. **Records stop on 31 March 2027.** The 2027 Board results, the second Class X
   examination, the XII supplementaries and the April 2027 re-examinations and
   compartments are not generated; those outcomes stay pending. The founder chose
   this over continuing to September 2027.
3. **The new Class IX scheme moves to its real year, 2026–27** (decision 1 below).
   The 2025–26 IX pupils return to the continuing course, so their IX marks and
   reports differ from version 1's.
4. **Closures for 2026–27** use the rest of the pinned Delhi 2026 list (April to
   December, Diwali on 8 November 2026) and, for January to March 2027, the central
   government's 2027 list for its Delhi offices (`holiday-dates-2027`), as 2021–24
   did, because Delhi's own 2027 list had not been notified.

**Two later decisions** (#191). Two questions came up on 1 October 2026 while the
earlier research was folded into this brief; the founder answered both that day.
Neither changes an approved value.

1. **The new IX scheme starts on 1 April, for everything.** The earlier
   research (the decision history linked above) left the simulated effective
   date open. In reality the new IX course began with the 2026–27 session, and
   Acad-33/2026 made R3 compulsory only from 1 July 2026. Version 1 applied the
   whole scheme, R3 included, from the start of the 2025–26 session, its final
   session. **Version 2 (the founder, 15 October 2026):** with 2026–27 added, the
   scheme moves to its real year and applies from 1 April 2026, for everything,
   R3 included; the 2025–26 IX cohort follows the continuing course.
2. **Where Class X Basic Mathematics (241) pupils go in XI.** Whether they may
   take Mathematics 041 is a CBSE rule, not a school choice. CBSE sets it in
   year-specific permission circulars: the
   [examination-circular index](https://www.cbse.gov.in/cbsenew/examination_Circular.html)
   lists ones of 8 August 2022, 25 May 2023, 2 May 2024 and a 2025 entry. Before
   placing XI pupils, the generation session reads and pins the
   [2025 circular](https://www.cbse.gov.in/cbsenew/documents/Circular27052025_041.pdf);
   do not infer a rule from a blanket ban in a curriculum paragraph. 75 of the 175
   XI places include Mathematics 041 (PCM 30, PCMB 10, Commerce with Mathematics
   35); the other 100 do not, so they can hold the 35 Basic pupils of the opening
   X cohort. If the circular leaves this unclear, Basic pupils go only to the 100
   XI places without Mathematics 041 (PCB 30, Commerce without Mathematics 35,
   Humanities 35), which can never break a CBSE rule. **Read and pinned on
   12 October 2026** (`cbse-basic-maths-xi-2025`): a Basic pupil may take
   Mathematics 041 in XI when the Head of School is satisfied of the pupil's
   aptitude and ability. The package records each such decision
   (`aptitude_records`: 16 across the six sessions, 12 of them in version 1's
   five); every other Basic pupil takes an XI place without
   Mathematics 041.
