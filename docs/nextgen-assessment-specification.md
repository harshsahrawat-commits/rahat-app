---
purpose: The assessment and reporting rules the NextGen records follow, with their sources
read_when: Generating or checking the NextGen package, or changing the NextGen plan
kind: plan
delete_when: The NextGen package is generated, validated and loaded, and anything lasting has moved into the living documents
verified: 2026-10-15 at 985bba4
---
# NextGen assessment specification

**Final version 1, approved 29 September 2026. School data generated and validated
from it on 12–13 October 2026, ahead of the pre-load done-gate in the
[onboarding plan](school-onboarding-plan.md) by the founder's order of 9 October 2026.**
**Version 2: revised and approved by the founder on 15 October 2026.** It adds the
sixth session, 2026–27, whose records stop on 31 March 2027, and moves the new IX
scheme to its real year (below); every other rule is unchanged.
This supersedes the historical suggestions in the earlier research notes, whose
sources and page locators are now in this document, the
[current rulebook](nextgen-current-rulebook.md) and the
[source registry](nextgen-reference-sources.json). The founder accepted the assessment/reporting basis and examination windows. It is
an offline record specification, not a new Rahat result-calculation implementation.

## Authority, versions and the simulation

Use the current CBSE course documents, applicable Delhi directions, and the
specific transition in the [school brief](nextgen-school-brief.md). Every scheme
has its official publication/effective dates and its **separate simulated
applicability**, with a source URL, page/section and checksum. Do not change the
publication year printed on an official reference to fit the simulated dates.

The new IX scheme applies to the 2026–27 IX cohort, its real year, from 1 April
2026 for every component, R3 included (the founder's decisions of 1 October 2026,
#191, one start date for everything, and of 15 October 2026, the real year;
officially R3 became compulsory from 1 July 2026). Version 1, which ended in
2025–26, applied it a year early to that session's IX cohort; in version 2 the
2025–26 IX cohort returns to the continuing course. Earlier IX and every in-scope
X cohort, including X in 2026–27 (Acad-49/2026: continuing X keeps two languages
in 2026–27), use their continuing-course version. Lower-stage and
senior-secondary requirements are frozen across the six sessions. This preserves
the founder's accepted transition rather than inventing a fresh transition every
year. No pandemic two-term scheme is recreated.

The July 2022 Delhi assessment table is the selected IX/XI weighting basis;
the different weights in its 2019 promotion enclosure are not the operative
assessment table. Delhi's August 2026 order changes **new IX** promotion and
subject structure. It does not change XI's table into a school-selected formula.

Sources, each pinned in the [source registry](nextgen-reference-sources.json):

- [Delhi assessment order 365–374, 1 July 2022](https://www.edudel.nic.in/upload/upload_2021_22/365_374_dt_01072022.pdf)
  (`delhi-assessment-2022`), pp.5 and 8–11, tables checked visually: IX major
  subjects theory 30 mid-year + 50 annual, plus internal 20; 50 + 50 subjects
  20/20 mid-year and 30/30 annual; XI 70 + 30 splits 20/10 and 50/20; XI 80 + 20
  splits 30/10 and 50/10. Its closing clause includes recognised unaided schools.
- [Delhi promotion order 400–407, 7 July 2022](https://www.edudel.nic.in/upload/upload_2021_22/400_407_dt_07072022.pdf)
  (`delhi-promotion-2022`), first two pages and the enclosed 2019 rules: reinstates
  IX/XI promotion and is the basis of the earlier-IX and XI promotion rules below.
  The August 2026 order incorporates it. Its elementary provisions, superseded by
  the October 2022 order, are not revived.
- [Delhi new-IX order 619–629, 17 August 2026](https://s3-noi.aces3.ai/franciscan/SchImg/LCSDLI/Notice/Notice_820133140665.pdf)
  (`delhi-new-ix-2026`), 8 pages: the original department letter, hosted by
  Loreto Convent Delhi; p.8 applies it to private schools. It settles new-IX
  promotion, not every Class X Board interpretation.

No later superseding private-school order was found. This was a bounded source
review, not an exhaustive legal-compliance audit.

## Common record and calculation rules

An assessment definition identifies Class/course/version, purpose, components,
raw maximum, duration where relevant, eligible group, syllabus scope, dates,
weight/target maximum, selection rule, rounding point and assessor. Its outcomes
identify the pupil and their membership on that date. Preserve original raw
marks and the calculation's intermediate contributions.

- Store marks exactly as decimal values; use decimal/rational arithmetic for
  weighting. Where the Delhi directions call for integer marks, round half-up
  at the specified contribution and final-result boundary; retain the unrounded
  value and rule. Never round every intermediate multiplication arbitrarily.
- Half-up round the III–VIII attendance percentage to an integer before applying
  its prescribed bands: 96–100→5, 91–95→4, 86–90→3, 81–85→2, 76–80→1, ≤75→0.
  Derive the denominator from that pupil's eligible enrolment days. School closures
  and pre-admission dates cannot become pupil absences.
- `present`, `absent_unexcused`, `absent_approved`, `not_enrolled`, `exempt`,
  `pending`, and `missing_source` are different states. A genuine zero mark is
  not a substitute for any of them. A pending/missing required mark prevents a
  final computed result until an authorised resolution is recorded.
- Approved medical/late-admission/sports exceptions may use the applicable
  retest or redistribution provision, with dated evidence and authority. Keep
  the missed event and the substitute assessment. Unexcused absence yields the
  prescribed no-credit result while retaining the absence state.
- Transfers and mid-year arrivals are excluded from v1; do not manufacture
  previous-school credit or pre-admission exam events. Transfer rules are
  future coverage, not part of this package.
- Attendance eligibility and authorised condonation are separate from attendance
  marks and academic pass criteria. Store evidence for the applicable 75% rule
  where required; ordinary synthetic pupils remain safely above it. Include
  a bounded authorised-shortage case with its fictional evidence.
- An accommodation does not automatically mean exemption. Record the actual
  scope, valid dates, permitted additional time/format and supporting authority.

## Foundational and elementary stages

| Stage | Records and formal maxima | Annual calculation / outcome |
| --- | --- | --- |
| Balvatika–II | Competency observations and children's work mapped to the adopted HPC; teacher narrative, age-appropriate child reflection and parent input | Developmental progress/support, no numeric subject-failure or formal written-exam scheme |
| III–V | English, Hindi, Mathematics, TWAU/EVS: mid-year and annual papers each **50 marks / 2 hours** | Mid-year contribution 20 + annual contribution 50 + internal 30 |
| VI–VIII | English, Hindi, Sanskrit, Mathematics, Science, Social Science: each paper **60 marks / 2.5 hours** | Mid-year contribution 20 + annual contribution 50 + internal 30 |
| III–VIII Computing/CTAI | Activity/project evidence and term competency rubrics | School learning-area progress, not an invented additional Board examination |
| VI–VIII vocational work | Three projects, dated skills/participation evidence and term rubrics | Kaushal Bodh evidence and progress; not optional IT 402 |
| III–VIII arts/music/PE/work and social-emotional areas | Applicable participation/skill observations | Delhi co-scholastic A/B/C descriptors where applicable, alongside HPC narrative |

For each elementary core subject, the 30 internal marks are **six components of
5**: attendance, subject enrichment, project-based work, portfolio, multiple
assessment and periodic tests. Two school periodic tests out of 20 are selected
for III–VIII; use their mean proportion to contribute 5. Each is scheduled in
the first two periods, leaving the rest of the day available for teaching. There
is one distinct piece of assessed evidence per credited component; an activity
is not credited again as a different internal component merely to fill marks.

III–V annual papers assess Term II; VI–VIII annual papers cover the whole year.
Term I reports show actual mid-year performance and evidence to date; they do
not pretend that the annual 50-mark contribution has already been earned.
For example, a III pupil's 40/50 mid-year paper contributes **16/20**, not 40
marks to the final annual result.

**Promotion:** no academic detention in Balvatika–IV or VI–VII. Learning needs
remain visible and receive support. For V, passing requires 33/100 per core
subject and at least 18/70 in the combined weighted mid-year/annual component.
For VIII, require 33/100 and at least 13/50 in the weighted annual component.
Applicable grace is at most 10 total and at most 5 per subject, only after the
specified exam minimum is met. Preserve the original mark and grace separately.

V/VIII re-examination is within two months of result declaration in each failed
subject, using the annual paper pattern (V 50 raw; VIII 60 raw), scaled to 70;
carry the internal 30. Passing requires at least 18/70 and 33/100 overall, with
no retest grace. Additional teaching and the dated result precede a repeat
classification. Do not label a child “failed” on the first annual result and
silently repeat them without the required opportunity. Any selected V/VIII retest cases clear their retest. Forced repeat-year examples
are not required in the canonical history or fixtures for this version.

Basis: [Delhi 7 October 2022 order](https://www.edudel.nic.in/upload/upload_2021_22/717_727_dt_07102022.pdf)
(`delhi-elementary-2022`), §§1.12–1.13, 2–4, 6–11; [private-school endorsement, 22 August 2023](https://www.edudel.nic.in/upload/upload_2023_24/7435_39_dt_22082023.pdf)
(`delhi-private-endorsement-2023`), pp.1–2, with the 2022 order enclosed.
These are identified older operative dependencies, corroborated in current
school practice; their dates are not concealed. All twelve pages of the 2022
order were reviewed visually. Where its rules are: rounding §1.12;
attendance-mark bands §4.1; co-scholastic grading §§6–7; V/VIII pass, grace and
re-examination §8; repeat decisions §9; exam absence §10; attendance eligibility
and condonation §11. Encode these precisely from the pinned PDF, not as a generic
single pass mark. The order applies officially from 2023–24 and expressly
includes recognised unaided schools; the endorsement confirms private-school
application from 2023–24 and parent notification. Record 2023–24 as the official
effective date, separate from the simulated applicability in all six sessions.

## IX and continuing X school/internal assessment

Major subjects use 80 theory + 20 internal. The internal 20 comprises periodic
tests, multiple assessment, portfolio and subject enrichment, **5 each**.
Conduct three periodic assessments and average the best two proportional scores
for their contribution. The agreed school PT raw maximum is 25, with dates in
July, November and January. This is a school test maximum, not a change to the
formal 80-mark paper. Source: the
[secondary curriculum 2026–27](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart1/Curriculum_SecP1_2026-27.pdf)
(`cbse-secondary-2026`), assessment section, PDF pp.24–28. The legacy IX version
is in the 2025–26 secondary curriculum, §§4–4.2.4, PDF pp.23–27 (see the
[current rulebook](nextgen-current-rulebook.md)).

For IX, the raw mid-year and annual major-subject papers are each 80; their
annual theory contributions are respectively **30 and 50**. An 80-paper score
is not overwritten with its weighted contribution. Internal assessment remains
20. For continuing X, the Board paper supplies the external 80 and the prescribed
school internal assessment supplies the other 20. Periodic school tests contribute
through that internal rubric. Ordinary mid-year/pre-board practice scores are not
automatically added as extra Board theory marks.

The compulsory internally assessed areas of earlier IX and continuing X (Art
Education, Health and Physical Education, Work Experience; [brief](nextgen-school-brief.md) section 3)
follow their own legacy scheme, not the new IX Art Education or Physical Education
and Well-being schemes. Take that scheme from the continuing course documents,
pinned before generation uses them.

Optional IT 402 is **50 theory + 50 practical**. For IX the Delhi annual scheme
allocates mid-year theory/practical 20/20 and annual theory/practical 30/30.
Preserve the course-specific practical-test, file, project and viva components
from the current IX/X syllabuses; they are not four generic five-mark components.
For X, Board theory and the prescribed submitted practical 50 are separate from
school practice. The internal breakdowns differ: [IX IT](https://cbseacademic.nic.in/web_material/Curriculum27/sec/402-IT-IX.pdf)
p.3 (`it402-ix-2026`); [X IT](https://cbseacademic.nic.in/web_material/Curriculum27/sec/402-IT-X.pdf)
pp.2–3 (`it402-x-2026`, pinned 12 October 2026): practical 50 = practical
examination 20 + viva voce 10 + project 10 + practical file 10.

### New IX compulsory areas in 2026–27

| Area | Selected assessment |
| --- | --- |
| R3 Hindi or Sanskrit | 100 internal: listening/speaking 40, creative writing 15, reading 20, writing 10, project 15; qualified at 33. Use the July framework, not an ordinary final paper. |
| Vocational Education / Kaushal Vikas | Adopt the officially hosted NCERT draft textbook's suggested 100-point rubric: written 25, demonstration/oral 20, site-visit notes 5, portfolio 30, teacher observation 20. This is explicitly the school's adoption of an official suggestion. |
| Art Education | Official scheme: theory 40; practical 60 obtained by averaging Visual Arts, Music, Theatre and Dance scores. Each art form preserves the 40 practical/performance + 20 internal breakdown and its own rubric. |
| PE and Well-being | Official scheme: theory/viva 20, project/sports file 40 and practical skills 40. Keep project visit, file, participation and skill components separately. |
| Individuals in Society | Ongoing interdisciplinary project, reflection and participation evidence with competency descriptors; no invented official numeric paper/weight where a detailed current scheme was not retrieved. |
| CT/AI module | School module with activities/project evidence and completion status. Its catalogue link was unavailable; no unsupported Board paper, code or pass threshold is invented. |

The official [Art syllabus](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart1/Art_Education_SecP1IX_2026-27.pdf)
pp.15–17 and [PEWB syllabus](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart1/PEWB_SecP1_2026-27.pdf)
p.10 supply the formal breakdowns. The [NCERT vocational book](https://cbseacademic.nic.in/web_material/Curriculum27/publication/secondary/Vocational_Education_%28Kaushal_Vikas%29_book.pdf)
printed p.xvi supplies **suggested**, rather than mandatory universal, assessment
weights. R3 follows [Acad-46/2026](https://cbseacademic.nic.in/web_material/Circulars/2026/46_Circular_2026.pdf).

For vocational work, evaluate each of the three projects using that rubric;
the final practical 75 averages the three project practical proportions. Use
mid-year and annual written checks each out of 25, contributing 10 and 15 to the
written 25. The 40%/60% term allocation is a **NextGen school selection** for this
new vocational rubric, not a clause claimed from the old Delhi subject table.
The annual paper still has its own raw maximum and 25% annual minimum for new-IX
promotion. Other school-assessed new IX areas report their year-long evidence
and annual components, not an automatic copy of the 30/50 major-subject weights.

**New IX promotion:** the six core subjects are R1, R2, Mathematics, Science,
Social Science and Vocational Education. Require 33% separately in the weighted
external and internal/practical components, plus at least 25% in each annual
examination. All conditions apply together. R3 non-qualification alone does not
prevent promotion; retain the outstanding qualification/support for X. R3 and
optional IT cannot replace a failed core subject in this new IX scheme.

Grace: at most 10 total/5 per subject, theory only, provided the annual minimum
and internal/practical minimum are met. No grace for compartment. Eligibility
for compartment is at most three failed core subjects; failed theory/practical
components and carried components remain distinct. Applicable internal reassessment
requires the specified authority evidence. Unsuccessful/ineligible pupils receive
the prescribed essential-repeat outcome. Schedule compartment in April's
second/third week. For the 2026–27 IX cohort that April (2027) falls after the
31 March 2027 cutoff, so a pupil awaiting compartment keeps a pending outcome. Basis: Delhi order 619–629, 17 August 2026, §§13–17, preserved
on [Loreto's official notice page](https://www.loretodelhi.com/menu/Notices/FullNotice.aspx?NId=396).

Do **not** carry that order's original R3 Board-entry prohibition into the package.
A 19 August 2026 Delhi correction was reported, but its original was never
retrieved; do not claim it was verified. The prohibition conflicts with CBSE's [15 May clarification](https://cbseacademic.nic.in/web_material/Circulars/2026/33_Circular_2026.pdf)
and is outside the new IX cohort's in-scope years: that cohort reaches X in
2027–28, which is not generated. The [10 July circular](https://cbseacademic.nic.in/web_material/Circulars/2026/49_Circular_2026.pdf)
separately governs later R3 qualification for the pass certificate. No future
Class X result is invented to demonstrate a regulation beyond the six sessions.

**Earlier IX promotion:** apply the continuing five-main-subject scheme under
Delhi's reinstated rules: 33 overall in each main subject and the 25% annual
minimum, applicable component conditions for practical subjects, bounded grace,
and compartment in no more than two failed main subjects. These remain reference rules. The simplified canonical history does not include
a forced repeat-year case; final outcomes must support normal progression.

## XI–XII subject components and XI weighting

| Subject | Formal scheme | Component evidence to retain |
| --- | --- | --- |
| English Core | 80 + 20 | Listening 5, speaking 5, project 10 |
| Mathematics | 80 + 20 | Best two of three PTs contribute 10; mathematical activities 10 |
| Physics | 70 + 30 | Two experiments 7+7, record 5, activity 3, investigation 3, viva 5 |
| Chemistry | 70 + 30 | Volumetric 8, salt analysis 8, content-based experiment 6, project 4, class record/viva 4 |
| Biology | 70 + 30 | Major experiment 5, minor 4, slide 5, spotting 7, record/viva 4, project/viva 5 |
| CS | 70 + 30 | XI: programming 12, file 7, viva 3, project 8; XII: Python 8, SQL 4, file 7, project 8, viva 3 |
| Psychology | 70 + 30 | XI: experiment file 5, project file 5, viva 5, one experiment/report 15; XII: file/case-profile 10, viva 5, two tests/report 15 |
| PE elective | 70 + 30 | Fitness 6, game/sport 7, yoga 7, record 5, viva 5, with prescribed adapted options |
| Accountancy | 80 + 20 | Class-specific project/file and viva scheme; select financial-statement analysis in XII, not the unoffered computerised-accounting option |
| Business Studies | 80 + 20 | Project participation 2, presentation 2, content/research 4, analysis 4, viva 8 |
| Economics | 80 + 20 | Topic relevance 3, content/research 6, presentation 3, viva 8 |
| History / Political Science | 80 + 20 | Their distinct staged project rubrics and viva, retained from each Class's syllabus |

**XI–XII source matrix.** Each 2026–27 syllabus below is pinned in the
[source registry](nextgen-reference-sources.json) under its file name.

| Subject | Formal total | Syllabus and pages |
| --- | --- | --- |
| English Core 301 | 80 written + 20 internal | [English Core](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/English_core_SecP2_2026-27.pdf), XI pp.8–9 (listening, speaking and project) |
| Mathematics 041 | 80 written + 20 internal | [Mathematics](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Maths_SecP2_2026-27.pdf), XI pp.2, 5 and XII scheme |
| Physics 042 | 70 theory + 30 practical | [Physics](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Physics_SecP2_2026-27.pdf), XI pp.2, 7 and separate XII scheme |
| Chemistry 043 | 70 + 30 | [Chemistry](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Chemistry_SecP2_2026-27.pdf), XI pp.2, 4 and separate XII scheme |
| Biology 044 | 70 + 30 | [Biology](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Biology_SecP2_2026-27.pdf), XI pp.3, 6 and separate XII scheme |
| Computer Science 083 | 70 + 30 | [Computer Science](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Computer_Science_SecP2_2026-27.pdf), pp.1, 3, 5, 7 |
| Psychology 037 | 70 + 30 | [Psychology](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Psychology_SecP2_2026-27.pdf), XI pp.2, 5–6 |
| Physical Education 048 | 70 + 30 | [Physical Education](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/PhysicalEducation_SecP2_2026-27.pdf), XI pp.3, 12 and XII scheme |
| Accountancy 055 | 80 theory + 20 project | [Accountancy](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Accountancy_SecP2_2026-27.pdf), XI scheme p.2 and separate XII scheme |
| Business Studies 054 | 80 + 20 project | [Business Studies](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/BusinessStudies_SecP2_2026-27.pdf), XI scheme p.2 and separate XII scheme |
| Economics 030 | 80 + 20 project | [Economics](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Economics_SecP2_2026-27.pdf), XI scheme p.2 and separate XII scheme |
| History 027 | 80 + 20 project | [History](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/History_SecP2_2026-27.pdf), XI p.3 and XII scheme |
| Political Science 028 | 80 + 20 project | [Political Science](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/PoliticalScience_SecP2_2026-27.pdf), pp.3, 10, 17–18 |

The [senior-secondary initial pages](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Curriculum_SecP2_2026-27.pdf)
(`cbse-senior-2026`), PDF pp.2 and 10–11, keep the compulsory internal areas
(HPE, Work Experience, General Studies) separate from these subjects; a
sixth-subject PE 048 enrolment does not replace HPE.

Class-specific subcomponents are taken from these syllabuses; the generator must
transcribe them into its versioned scheme catalogue
and validate their totals against the preserved PDFs. Do not substitute a generic
“practical score” or reuse XI's Psychology rubric for XII. Preserve the published
subject-level experiment/activity/file minima as evidence entries, even though
only the agreed representative files reproduce selected student work in full.

**XI school-year result weights from Delhi's 1 July 2022 table:**

| Formal scheme | Mid-year contribution | Annual contribution | Total |
| --- | --- | --- | --- |
| 70 theory + 30 practical | Theory 20 + practical 10 | Theory 50 + practical 20 | 100 |
| 80 theory + 20 project/internal | Theory 30 + project/internal 10 | Theory 50 + project/internal 10 | 100 |

Use formal raw papers of 70 or 80 respectively; the table describes result
contributions. A project can develop over both terms: preserve staged evidence
rather than pretending each checkpoint is a new completed project. Where the
subject prescribes a full-year IA selection (notably Mathematics best-two-of-three),
retain that calculation and show the term checkpoint separately; do not replace
it with a different periodic-test average just to fill the two 10-mark columns.
The final IA total must still match the official full-year subject rubric.

XI promotion follows the Delhi rule's subject/component and annual-minimum
conditions, with at most one failed main subject eligible for compartment and
no compartment grace. No compulsory repeat-year example is generated in this version.
Additional-subject substitution must preserve the scheme of studies and English;
no arbitrary “best five” aggregate is presented as a Board rule.

## Class X and XII internal and external assessment clarified

School-assessed work is part of the final result where the subject scheme says so.
Class X major subjects combine Board theory 80 with school IA 20; the periodic-test
contribution is 5, alongside the other three 5-mark components. Class XII Mathematics
combines theory 80 with IA 20 (best-two-of-three tests 10 and activities 10). English
Core combines theory 80 with listening 5, speaking 5 and project 10. These school
contributions must be traceable to their underlying evidence and final submission.

Practical subjects are different. For example, XII Physics is theory 70 plus
practical 30: experiments, records, activity, project and viva are all within that
30. Preserve ongoing school lab work and the final practical separately, without
adding another invented 30 marks or automatically averaging practice exams into
the Board practical result.

[CBSE's 2026 practical SOP](https://www.cbse.gov.in/cbsenew/documents/Guidelines_SOP_Practical_Examination_01122025.pdf),
PDF pp.5–6, distinguishes examiner arrangements: none is appointed externally by
CBSE for X; specified XII practical/project subjects have a Board-appointed
external and school-appointed internal examiner. A practice lab assessment and
a final Board practical must have different event purposes. Record the submitted
component, assessor role, appointment source and assessment date; no operational
upload to CBSE is performed.

The [official subject-wise table](https://www.cbse.gov.in/cbsenew/documents/Notice_Marks_Distributions_2025_XII_18112025.pdf),
pp.1–4, supplies this NextGen mapping, read with the current subject syllabuses:

| XII component | NextGen subjects | External examiner appointed by CBSE |
| --- | --- | --- |
| Practical 30 | Physics, Chemistry, Biology, CS, Psychology, PE | Yes |
| Project 20 | Accountancy, Business Studies, Economics, History, Political Science | Yes |
| Internal 20 | English Core, Mathematics | No |

The SOP also keeps final submitted practical/IA marks from premature disclosure.
School progress reports may contain the appropriate formative evidence, but must
not automatically publish confidential Board submissions. After results are
issued, a separately identified Board result supplies the official outcome.
Retain school report corrections separately from the Board's restricted submission
rules; do not invent a free edit of marks already submitted to CBSE.

## Board records, grades and bounded source uncertainty

X/XII have their own entry/eligibility, subject list, practical/internal submission,
exam attempts and issued results. In this current-rulebook simulation, X uses
the current **two-opportunity** pattern across the synthetic history. The first
exam is mandatory subject to the actual exceptions; the second is for eligible
improvement/compartment cases, not a second term weighted into the first. Retain
one internal submission and the applicable better-subject result selection.
XII keeps its separate main/supplementary pattern. The agreed exam windows are
February–March, May for X's second opportunity, and July for XII supplementary;
results and corrections may fall after the school session ends.

Plan 20 X second-opportunity candidates per session (15 improvement and 5
single-subject compartment) and five XII single-subject supplementary candidates
for each of 2021–22 to 2025–26. They are selected from eligible, coherently scored
pupils; all finish their in-scope Board outcome by 28 September of the following
year, inside the 31 March 2027 cutoff. The 2027 examinations of 2026–27 are sat in
February and March 2027, but their results, second opportunity and supplementaries
fall after the cutoff and are not generated: those candidates' outcomes stay
pending. Use the original [25 June 2025
policy](https://www.cbse.gov.in/cbsenew/documents/PR_Two_Board_Examinations_Class_X_2026_25062025.pdf)
(`board-x-two-opportunities-2026`), English portion PDF pp.4–6,
not its earlier consultation draft. It applies officially from the 2026
examination; both opportunities cover the full year's syllabus, and internal
assessment happens once. Record 2026 as its official effective examination,
separate from its simulated use across the history. Exact dates are explicitly fictional, not
purported actual CBSE examination dates for the old session labels.

**Class X source ambiguity is retained, not voted away.** The current curriculum's
pass sentence contains both “separately” and combined-total wording, while
continuing-X guidance preserves the prior scheme. This review does not claim to
have resolved every borderline case. Canonical synthetic pass cases satisfy both
component and aggregate interpretations; failed cases fall below either threshold.
Do not generate a disputed borderline pupil and silently decide their Board status.
Board result records are explicitly fictional issued outcomes, not claims that
Rahat has implemented CBSE's result engine. Include the ambiguous threshold case
among separate fixtures with expected outcome `requires_rule_clarification`.
The open interpretation remains tracked in #157 without blocking this bounded
valid-history design. The same rule avoids inventing Board discretion/grace.

IX uses the published absolute grade bands: 91–100 A1, 81–90 A2, 71–80 B1,
61–70 B2, 51–60 C1, 41–50 C2, 33–40 D. A grade alone is not a promotion decision
when a separate component/annual minimum is unmet. Keep the result status and
support narrative. XI school reports use an explicitly labelled school absolute
scale with these bands; III–VIII numerical reports need not invent a national
positional grade. Foundational HPC descriptors remain developmental.

X/XII Board grades are positional, not fixed local percentage bands. For the demo,
create a separate **synthetic external reference distribution** per subject and
cohort to support consistent issued grade boundaries. It is not a national
student register or another school's real data. Include that reference in the
validation evidence, not the importer input. Do not calculate national octiles
from NextGen's 175 pupils. Do not place a fabricated Board-wide aggregate or
ranking on the report.

## Reporting, corrections and validity

Use the four official HPC stage templates as structural references, with NextGen's
language, subjects and numerical annexures as needed:
[Foundational](https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf/Holistic-Progress-Card-%28Foundational-Stage%29.pdf),
[Preparatory](https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf/Holistic-Progress-Card-%28Preparatory-Stage%29.pdf),
[Middle](https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf/Holistic-Progress-Card-%28Middle-Stage%29.pdf),
[Secondary](https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf/Holistic-Progress-Card-%28Secondary-Stage%29.pdf).
The Foundational reference is the August 2025 edition; the edition and checksum
of all four official downloads are in the source registry (`hpc-foundational`,
`hpc-preparatory`, `hpc-middle`, `hpc-secondary`, pinned 12 October 2026). A
report records the card it follows by that registry id rather than printing the
edition, which would be an anachronism on a 2021–22 card. Record child/peer/parent
input as age-appropriate evidence, without fabricating unavailable input as a
teacher's signed observation. The first report is a dated snapshot; the second
is the school annual record. Stage-end summaries draw on the complete evidence.
Board results, retest outcomes and corrections are separately issued supplements.

Stage mapping: the Foundational card for Balvatika–II (PDF p.4, with profile and
activity/feedback sections from p.7; no written-exam marks), Preparatory for
III–V, Middle for VI–VIII, and Secondary for IX–XII, with separate IX–X and XI–XII
assessment summaries that keep theory, internal, practical, project and R3 results
distinct. Each report shows the pupil, Class/Section, session, reporting period,
issue date, version and responsible staff, and records the card edition used and
NextGen's adaptations.

A corrected mark creates a dated correction and new report/result version. The
previous issued artifact, source evidence and reason remain available. Six planned
report corrections per session (34 across six sessions: in 2026–27 the annual ones that would fall after the
31 March 2027 cutoff are not generated) exercise mark correction, name spelling,
attendance and narrative changes; none alters a person ID. A later correction
cannot appear in an earlier as-of view.

This specification is complete enough to generate the agreed bounded school
history, and the generation session of 12–13 October 2026 did so. It is not a claim to have resolved every possible
future Board case, implemented an assessment backend, or generated every exam
answer booklet. The [package contract](nextgen-generation-contract.md) defines
complete record coverage and the separately limited source fixtures precisely.
Version 2 (15 October 2026) extends it to the sixth session, 2026–27, as set out
at the top of this document.
