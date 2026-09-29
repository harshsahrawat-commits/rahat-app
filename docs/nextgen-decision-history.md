<!-- Archived deliberations; the consolidated NextGen school brief is authoritative. -->
# NextGen decision history through 29 September 2026

This is an archived working draft. Its open questions and proposals are historical,
not additional requirements. Read [the consolidated brief](nextgen-school-brief.md)
and its linked contract for the current proposal.

<!-- Records NextGen's agreed choices separately from proposals and research gaps before generating its complete offline five-session history. -->
# NextGen school brief and offline package agreement

**Status: working brief, not yet approved for generation.** Started 28 September
2026. This is onboarding item 2, followed by the complete offline package in
item 4. The founder's acceptance of item 1 and its worked examples stands.

Read this with the [onboarding checklist](school-onboarding-plan.md),
[focused task prompt](nextgen-brief-and-data-prompt.md),
[accepted configuration model](school-configuration-model.md) and
[school architecture](school-architecture.md). This brief supplies NextGen's
particular choices; it does not redesign Rahat or turn proposed diagram entities
into SQL tables.

## Latest direction: current guidance for the demo

**Latest instruction, 29 September 2026:** complete the entire brief using official
requirements and prominent-school examples; choose routine fictional details and
ask only for input that is genuinely necessary. The founder also accepted an
English-medium school with a documented familiar-language bridge for young pupils
and a Hindi-medium option from Class III where chosen, following Acad-30/2025.
This supersedes the earlier pending status of that implementation, while retaining
English as the usual medium. Full-package generation still waits for confirmation
of the consolidated brief.

**Founder steering, 28 September 2026:** NextGen's operating model should follow
the latest applicable official CBSE guidance as of this date, with research based
on 2024–2026 material rather than older circulars used as a default. Pupils,
parents, staff, marks and other school records remain fictional. A later Rahat
demo video is the intended use; video production is not part of this task.

**History mode agreed, 28 September 2026:** keep all five sessions, 2021–22
through 2025–26, as a **current-rulebook simulation**. The founder selected this
explicitly instead of reconstructing historical regulations. Preserve 2,625
opening pupil places per session and coherent identities and histories. Do not
add a sixth session or rename the agreed years.

The package, manifest and source fixtures must distinguish the real rulebook
snapshot (as of 28 September 2026) from simulated academic/event dates. Older
year labels are fictional demonstration history, not a claim about CBSE rules
in force in those years. Do not automatically insert real 2021 pandemic rules
or the old 2021–22 board weighting into this simulation. Any current scheme's
cohort transitions must be mapped consistently through the fictional histories;
one publication date does not mean every Class/cohort uses identical rules.

Current official material can incorporate older binding provisions. Do not
discard such a requirement just because its original publication predates 2024;
identify its current authority and flag any unavoidable older dependency for the
founder. Publication date, retrieval date and effective academic session remain
distinct. The older research below is retained as evidence, not automatically
the selected rulebook under the new direction.

The [current-rulebook register](nextgen-current-rulebook.md) is the active research
entry point. The accepted configuration model remains the product foundation. Complete the
current-rule review for the agreed NextGen record families before calling the
brief final; the earlier bounded research is not proof that every CBSE obligation
has already been checked. Preserve accepted school choices where compatible and
surface any verified change required by the selected current scheme.

### Research before further questions

The founder asked for credible-source research across the remaining areas before
more questions. The [cross-area research](nextgen-remaining-areas-research.md)
now records findings, proposals and unresolved source interpretations separately.

**New evidence requiring a specific review:** CBSE's May/July 2026 circulars
supersede the April deferral of IX's third language. New IX requires three;
continuing X retains two. The accepted English plus Hindi/Sanskrit main-language
choice below is preserved as the decision record, but cannot be treated as a
complete current IX specification. The research proposes adding the other Indian
language as R3 for the affected cohort. **The founder has now accepted preserving
the individual main-language choice with the other Indian language as R3.** The
five-session language transition mapping is **now confirmed**: after the worked
explanation, the founder accepted placing the transition in simulated 2025–26.
January 2026 staffing ratios and Delhi's phased
foundational admission-age rules also inform the pending operational brief.

## Purpose and boundary

Produce a coherent, fictional school history under the agreed current-rulebook
simulation, for later onboarding rehearsal and independent checking of records. First review and
confirm one complete brief, including expected record and source-document
volumes. Then generate the entire agreed package locally, with reproducible
scripts, stable identities, source documents, a manifest and validation evidence.

No database reset, wipe, import, migration, production mutation, backend
remodelling or onboarding software is part of this task. Preparing source
fixtures does not implement onboarding item 3. The older cleanup decision in
[#8](https://github.com/harshsahrawat-commits/rahat-app/issues/8) is separate.
No database was queried or changed while starting this brief.

Current implementation context, inspected at `b944d6c`: academic sessions and
terms have date fields in
[the structure migration](../supabase/migrations/20260922180000_school_structure.sql#L102);
[the setup action](../app/actions/setup-sessions.ts#L52) checks dates and
overlaps. The [admin overview](../app/[school]/admin/copy.ts#L88) still identifies
Staff and Who teaches what as future work. These foundations do not mean that
the complete history described here can already be loaded into Rahat.
Subject offerings already distinguish whole-Section and individual-choice modes
in [the migration](../supabase/migrations/20260922180000_school_structure.sql#L252)
and [setup action](../app/actions/setup-subjects.ts#L58); the
[Subjects screen's source](../app/[school]/admin/subjects/copy.ts#L2) explicitly
limits their current use to School set-up. The combinations below are offline
school configuration proposals, not a claim of implemented individual enrolment.

## How decisions are recorded

- **Agreed:** explicitly accepted by the founder, including the inherited baseline.
- **Proposed:** a recommendation for the final brief; not an approved value yet.
- **Unresolved:** a choice or source interpretation still needs resolution.

A conditional answer keeps its condition visible. Research findings are not
school preferences. A verified mandatory requirement is followed for its actual
scope and dates; it is not offered as a vote. School discretion is labelled as
such. The complete brief still needs the founder's confirmation before generation.

**Founder scope correction, 28 September 2026:** keep this a school and data
brief. Establish the basic flow of authority, required records and intended
outputs without asking the founder to prescribe every checking step, hand-off,
reminder or coordination procedure. Those procedures are work for Rahat's planned
managed agents within the school's authority and applicable requirements.
The proposed four-stage report approval workflow is withdrawn; it is not a
remaining decision or a generation prerequisite. This does not implement an
agent feature or remove the need to know who owns records and may release them.

The founder delegated report-format selection/design to the agent, using credible
public CBSE/NCERT or school examples where useful. Choose routine presentation
and generation details, document them in the coherent brief, and bring back only
material school choices or genuine conflicts. Do not ask the founder to design
templates or approve a succession of internal procedural steps.

**Separate product session requested, 28 September 2026:** the founder wants to
work through Rahat's configurability, adaptability and adoptability in a dedicated
session. The [session note](rahat-configurability-session.md) preserves that
request. NextGen supplies school-specific values, including its chosen leadership
structure and decision not to use co-Class teachers. Other schools must be able
to use different arrangements within applicable requirements. Keep that future
product-design session separate from this brief and offline generation.

## Agreed baseline

| Item | Agreed value |
| --- | --- |
| School | Fictional NextGen; private CBSE school in Delhi; English-medium, co-educational day school with transport |
| Meaning of English medium | Founder clarification: the usual textbooks and teaching for non-language subjects such as Mathematics, Science and Computing are in English; teachers switch to Hindi when it helps explain a concept. Hindi is also a separate language subject under the agreed offering. The agreed Hindi/Sanskrit choice in IX–X remains. |
| Everyday communication | English, Hindi or a mixture may be used between pupils, between pupils and teachers, and among staff; accepted on 28 September 2026. This records ordinary bilingual practice, not approval of a separate Hindi-medium stream. |
| PTM calendar | Four regular PTMs in July, October, December and March, plus need-based meetings; accepted on 28 September 2026. This is NextGen's school choice. Each school must be able to choose its own PTM frequency and dates during onboarding; Rahat's PTM configuration remains planned. |
| Formal school reports | Two scheduled formal reports: after the mid-year and annual assessment, accepted on 28 September 2026. Ongoing personalised feedback is additional; required extra stage-specific reports and Board results remain separate. Exact dates and review/release procedure remain unresolved. |
| Classes | Balvatika-I, Balvatika-II, Balvatika-III, then Classes I–XII |
| Sections | A–E in every Class, in every session |
| Sessions | 2021–22, 2022–23, 2023–24, 2024–25 and 2025–26 only; no 2026–27 session. These are simulated year labels under the selected current rulebook, not historically reconstructed regulatory years. |
| Opening strength | 35 pupils per Section; 175 per Class; 75 Sections and 2,625 opening pupil places per session |
| Five-year totals | 375 Section-session combinations and 13,125 opening places, not 13,125 unrelated children |
| Identity and history | Stable pupil/family/staff identities; coherent admissions, moves, promotions, permitted repeat years, withdrawals, returns and graduations |
| Leadership and basic authority | The structure in the [staff brief](nextgen-staff-and-authority.md): one Principal, Junior/Senior Vice Principals, five stage-coordinator responsibilities, department heads, School Administrator and identified specialist/support functions; accepted on 28 September 2026. Exact qualified headcounts and assignments remain to be derived. |
| Class teachers | One Class teacher per Section: 75 responsibilities at opening. No co-Class-teacher role or assignments in NextGen; explicitly rejected on 28 September 2026. This is not a restriction on Rahat's capability for other schools. |
| Classes I–XII hours | Normal day 7:30 am–1:45 pm; dated exceptions must be explicit |
| Houses | Udaigiri/green, Nilgiri/blue, Himgiri/yellow, Vikrant/red |
| Council eligibility | Junior IV–V; senior XI–XII; posts, selection and tenure unresolved |
| Board examinations | X/XII board records separate from school examinations |
| Subject choices | Individual IX–X language choices; explicit Science, Commerce and Humanities combinations in XI–XII |
| VI–VIII languages | English, Hindi and Sanskrit for every pupil; accepted by the founder on 28 September 2026 |
| Balvatika–VIII learning areas | The complete learning-area table below, including Computing from III and Art/Music provision, accepted by the founder on 28 September 2026. Dated curriculum/assessment details remain to be resolved. |
| IX–X languages | English for every pupil, plus each pupil choosing Hindi or Sanskrit as the other main language and continuing that choice into X. For the cohort covered by the new three-language rule, the other Indian language is R3. The arrangement and its transition in simulated 2025–26 are accepted on 28 September 2026. French and German are not offered. |
| IX–X course variants | English Language and Literature (184), Hindi Course B (085) and Sanskrit (122), as applicable to the pupil's agreed language choice; accepted by the founder on 28 September 2026 |
| IX–X additional subject | Optional Information Technology (402), starting in IX and continuing into X, with practical batches of at most 18; accepted by the founder on 28 September 2026 |
| XI–XII main combinations | English Core plus the four subjects in each of the six combinations below: PCM with Computer Science, PCB, PCMB, Commerce with Mathematics, Commerce without Mathematics and Humanities; accepted by the founder on 28 September 2026 |
| XI–XII additional subject | Offer Physical Education (048) and Computer Science (083) as options for one optional sixth subject, excluding any subject already in the pupil's main five; accepted by the founder on 28 September 2026 |
| Primary written papers | Follow applicable official maxima and assessment methods for each session. After reviewing the Delhi rule, the founder confirmed on 28 September 2026 that the earlier first-50-mark-paper-at-Class-V-final limit was illustrative and is superseded. Do not invent formal papers for stages requiring another approach. |
| Assessment authority | Founder decision: use the latest applicable CBSE/government specifications as of 28 September 2026, prioritising 2024–2026 official guidance, within the agreed current-rulebook simulation. Preserve Class, subject and cohort applicability. Earlier personal-experience examples are not constraints. Ask only about permitted school discretion. |
| Paper marks and result weight | Keep raw marks, raw maximum and result contribution distinct. The founder's example illustrated that distinction, not an instruction to create 100-mark final papers. Use the applicable researched scheme to determine formal maxima, components and weights. |
| Complete history domains | Pupils, families, staff, attendance, assessments/results, houses, activities, fees and transport |
| Deferred | Payroll, inventory and library transactions |
| Source formats | PDF, Word, spreadsheets, scans/photos, typed replies and transcripts; English, Hindi and mixed-language examples. Exact volumes remain unresolved; audio only if selected. |
| Generation | Offline, reproducible, documented versioned format, fixed seed, stable IDs, file/count/checksum manifest and validation report; expected outcomes separate from importer sources; invalid fixtures outside valid records |

## Calendar and school day: first decision group

Answers below were given by the founder on 28 September 2026. They approve
neither the entire brief nor generation yet.

| Choice | Status | Value and reason |
| --- | --- | --- |
| Normal working week | **Agreed** | Balvatika Monday–Friday. Classes I–XII Monday–Saturday except the second and fourth Saturdays. Sundays are closed; first, third and fifth Saturdays are normal working days for I–XII, subject to dated holidays/closures. |
| Balvatika hours | **Proposed; conditional acceptance recorded** | 8:30 am–12:30 pm. Founder: "If this is what the CBSE research showed, then yes". R1 supports a four-hour programme; R2 does not prescribe these clock times and refers hours to the appropriate government. Check the current applicable guidance before treating the condition as fully resolved. |
| Basis for term decisions | **Agreed instruction** | Founder: "Whatever the CBSE research showed". Follow verified applicable requirements rather than ask the founder to choose their interpretation. |
| School term dates | **Proposed** | Term I 1 April–30 September; Term II 1 October–31 March. Check against the selected current scheme and Class coverage, then map consistently across the simulated sessions. |
| Session dates | **Proposed; current-rule verification pending** | 1 April–31 March in each named simulated year. Verify the current ordinary-session requirement; opening/reopening dates and board events remain distinct. Historical reconstruction is not required under the selected simulation mode. |
| Detailed day | **Unresolved** | Assembly, learning/lesson blocks, breaks, dispersal, Saturday activity pattern and shortened/online-day schedules. The established I–XII hours stay fixed. |
| Holidays and working-day totals | **Unresolved** | Dated calendar for each session and Class scope, vacations, festivals, closures/reopening, attendance eligibility and applicable instructional-day/hour requirements. |

### Earlier research register for this group

Checked 28 September 2026 before the founder selected current-rulebook simulation.
Retained as background; the sources are not automatically active package rules.
Revalidate each relevant requirement against the selected current snapshot and
2024–2026 official material. Real historical closure dates are not selected merely
because the simulation uses an older year label.

| Ref | Official source and locator | Finding and remaining limit |
| --- | --- | --- |
| R1 | [NCERT/CIET, NISHTHA FLN course material](https://ciet.ncert.gov.in/storage/app/public/files/17/Nishtha/NISHTHA_FLN_ENGLISH.pdf), printed pp.180–181 / PDF pp.191–192, module on Vidya Pravesh and Balvatika | Recommends five days and four hours per day for the programme discussed. Advisory support for the duration; not an 8:30 clock-time mandate or proof of applicability to all three NextGen pre-primary Classes in all five years. Edition/effective date still to establish. |
| R2 | [CBSE Aff-12/2023 foundational-stage guidelines](https://saras.cbse.gov.in/saras/Circulars/Circular12_2023.pdf), PDF p.5, clause (g) | Refers Balvatika terms/hours to the appropriate government and specifies at least five half-days for foundational-stage Classes. Delhi/private-school applicability and any later changes still need review. |
| R3 | [CBSE Acad-14/2017](https://cbseacademic.nic.in/web_material/Circulars/2017/14_Circular_2017.pdf), 21 March 2017, section 4.1 / PDF p.2 | VI–VIII scheme has two halves, each with 80 examination marks and 20 periodic-assessment marks. Annual syllabus includes specified portions of Term I. Check later directions for each NextGen year before finalising assessment; this is a potential conflict with treating the proposed PT 2/PT 4 as 100-mark written papers or a uniform full-year syllabus. |
| R4 | [CBSE Aff-07/2023](https://saras.cbse.gov.in/SARAS/Circulars/Circular07_2023.pdf), 17 March 2023, paragraph 3 / PDF p.1 | Ordinary academic session 1 April–31 March. This circular alone does not establish pre-2023 applicability. |
| R5 | [Delhi Directorate of Education, Private School Branch circular](https://www.edudel.nic.in/upload/upload_2017_18/1665_70_dt_21042021.pdf), 21 April 2021, PDF pp.1–2 | Summer vacation advanced to 20 April–9 June 2021 for the stated Delhi school categories. Regular online/semi-online classes suspended for private unaided recognised schools, with specified remote vacation/remedial activities allowed. A calendar must distinguish those activities from ordinary teaching days. Full closure/reopening chronology still needs review. |
| R6 | [CBSE Acad-51/2021](https://cbseacademic.nic.in/web_material/Circulars/2021/51_Circular_2021.pdf), 5 July 2021, sections 2–5 / PDF pp.2–3 | Special X/XII two-term board scheme for 2021–22. Its exam windows and later final directions must be checked separately; ordinary internal school terms must not overwrite them. |

## Balvatika–VIII learning areas

**Status: curriculum table agreed, 28 September 2026.** This records the
subject/learning-area coverage below IX. It is not a list of written papers;
assessment methods and dated details remain separate decisions constrained by
the relevant rules. Approval of this table does not approve the language-delivery
proposal below.

| Classes | Agreed learning areas |
| --- | --- |
| Balvatika-I–III | Hindi/English language development, early numeracy, exploration of the surroundings, art/music/movement, physical development, personal/social habits and play |
| I–II | English, Hindi and Mathematics; environmental awareness through integrated activities; Art, Music and Physical Education |
| III–V | English, Hindi, Mathematics, Environmental Studies / The World Around Us as appropriate to the dated curriculum; Computing, Art, Music and Physical Education |
| VI–VIII | The agreed English/Hindi/Sanskrit offering; Mathematics, Science, Social Science, Computing, Art, Music, Physical Education and dated Work/Skill Education provision |

The agreed school-specific choices include a separate Computing subject from III
through VIII and visible Art and Music learning areas throughout Balvatika–VIII.
They supplement rather than replace applicable required learning areas. These
do not add library transactions or inventory to the package.

### Earlier curriculum-transition research

The following material was checked on 28 September 2026 during the earlier
historical review. Under the subsequently selected simulation mode, apply the
current verified curriculum and its relevant cohort distinctions; do not recreate
these old rollout dates as actual historical events by default.

| Source | What it establishes for this brief |
| --- | --- |
| [CBSE Acad-29/2024](https://cbseacademic.nic.in/web_material/Circulars/2024/29_Circular_2024.pdf), 22 March 2024, paragraphs 4–5; also [Ministry of Education clarification](https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=2032103&lang=2&reg=48) | New curriculum/textbooks for III and VI in 2024–25; the stated other Classes retain the preceding curriculum/textbooks. Preserve the Class/session transition and bridging evidence. |
| [CBSE Acad-12/2025](https://cbseacademic.nic.in/web_material/Circulars/2025/12_Circular_2025.pdf), 26 March 2025, PDF pp.1–2 and annexure p.4 | New IV, V, VII and VIII textbooks for 2025–26, with phased availability and bridge programmes. Its table includes TWAU, Arts, PE/well-being and vocational education where applicable; exact school transition dates and display labels still need to be recorded. |
| [CBSE Skill-81/2025](https://cbseacademic.nic.in/web_material/Circulars/2025/81_Circular_2025.pdf), 28 October 2025, PDF pp.1 and 3 | The main circular requires VI–VIII Skill Education/Kaushal Bodh in 2025–26. Its annexure heading and rollout point instead say 2026–27. Both pages were visually verified. Keep the annexure's detailed timing/assessment applicability unresolved; do not silently impose it on 2025–26 or infer that the main instruction can be ignored. |

The Skill-81/2025 inconsistency needs authoritative clarification or an independently
verified applicable basis for the affected details before this part of the brief
is final. Do not ask the founder to select a regulatory interpretation by preference.
A fictional school policy must not masquerade as that clarification. Earlier
Work Education and the later Skill Education provision need separate dated rules.

### Language of instruction: clarification for founder review

The agreed identity remains **English-medium**. It has not been silently changed.
It must be described alongside the dated language-delivery policy, rather than
assumed to mean exclusive English instruction for every child and Class.

**Founder clarification, 28 September 2026:** the normal books for Mathematics,
Science, Computing and other non-language subjects are in English, while Hindi
is a language subject. Preserve that textbook distinction and the already agreed
Class-wise language choices. The founder then clarified the day-to-day practice:
teachers normally explain concepts in English and switch to Hindi where helpful;
pupil-to-pupil, pupil-to-teacher and staff communication may mix both languages.
**This ordinary bilingual practice is agreed.** Reflect it in the fictional
school policy and English/Hindi/mixed-language source fixtures without portraying
English-only conversation as a school rule.

The broader proposed Hindi-led early-years/alternative-medium implementation
below is **not yet agreed**. Textbook language, the language used to teach a child,
and the language studied as a subject are separate facts. Ordinary bilingual
explanations are not, by themselves, evidence that every provision of the circular
below is fulfilled. Retain that specific historical requirement review; do not
relabel the founder's classroom description as approval of a Hindi-medium stream.

[CBSE Acad-30/2025](https://cbseacademic.nic.in/web_material/Circulars/2025/30_Circular_2025.pdf),
22 May 2025, PDF pp.1–2 and 4, applies to 2025–26: familiar first-language literacy
and instruction precede instruction through another language; a native-Indian
medium option is required from III upward when the primary medium is not native
to India. Its timeline allows implementation from July with transition provision.
Pages 1–2 were visually checked. Earlier years need their own historical basis.

**Proposed NextGen implementation:** a policy effective 1 July 2025, retaining
the school's English-medium identity. Use Hindi as the initial teaching language
for Hindi-familiar Balvatika–II children, introduce English progressively, and
record individual language needs. From III, use English where the pupil is ready
and chooses it, with a Hindi-medium option. Distinguish subject language from
instruction language and record uptake, staffing and materials. These operational
choices await the founder; the circular's meaning is not a school preference.
The policy must include the required preparation/reporting evidence without
claiming any real government submission. Do not backdate this circular to 2021.
Do not infer a child's familiar language solely from the school's Delhi location,
or replace every English textbook with a Hindi one. Any selected alternative
medium must have the necessary teaching/material support, and remain distinct
from occasional translation in an otherwise English lesson.

## IX–X course details

**Language arrangement accepted, 28 September 2026:** after reviewing the current
three-language requirement, the founder accepted preserving the earlier
individual main-language choice. For the affected incoming cohort:

| Pupil's main-language choice | Main languages | School-assessed third language (R3) |
| --- | --- | --- |
| Hindi | English and Hindi | Sanskrit |
| Sanskrit | English and Sanskrit | Hindi |

Apply the prescribed exemptions where applicable. The main-language choice
continues with the pupil into X; it is not silently changed at promotion. Exact
current course labels/levels and the detailed within-session effective date still
require specification. The transition session, 2025–26, is agreed. The table below preserves the previously accepted course variants
for their applicable cohorts, not as universal labels for new IX.

### Agreed placement of the language transition

The founder accepted this mapping on 28 September 2026 after the worked explanation.
The real [July 2026 circular](https://cbseacademic.nic.in/web_material/Circulars/2026/49_Circular_2026.pdf)
distinguishes incoming IX and continuing X in 2026–27. The agreed simulation places that
language-policy transition in NextGen's final fictional session, 2025–26:

| Simulated session | Class IX | Class X |
| --- | --- | --- |
| 2021–22 through 2024–25 | English plus the chosen Hindi/Sanskrit main language | Continue those two languages from IX |
| 2025–26 | English, Hindi and Sanskrit; the individual choice determines which Indian language is main and which is R3 | Continue the two languages studied in IX in 2024–25 |

For example, a fictional pupil choosing Hindi in IX in 2024–25 keeps English and
Hindi in X in 2025–26. A different pupil entering IX in 2025–26 chooses Hindi as
the main Indian language and also studies Sanskrit as R3. The latter pupil's
subsequent X year is outside the agreed package, so this does not add a sixth
session or generate that future year's records.

This is an agreed fictional policy change, not a claim that CBSE introduced its
2026 rule in the real 2025–26 session. Keep real source dates and fictional
effective dates separate. This agreement covers the placement of this language
transition; other requirements retain their own explicit simulation mappings.

### Earlier accepted course variants and optional IT

**Status: both course recommendations agreed, 28 September 2026.** The main-language
offering remains English for everyone plus Hindi or Sanskrit, continuing into X;
the accepted R3 amendment above applies to the affected cohort.
The founder has now also accepted the exact course variants and optional IT.

| Choice | Status | Agreed value |
| --- | --- | --- |
| Language course variants | Agreed | English Language and Literature (184), with either Hindi Course B (085) or Sanskrit (122). Preserve the same course into X rather than treating similarly named alternatives as interchangeable. |
| Optional sixth subject | Agreed | Offer Information Technology (402) in IX–X to pupils who choose it, starting in IX and continuing into X. Practical batches have at most 18 pupils. Uptake and the fictional school's required course-permission evidence remain to be specified before generation. |

The other main subjects are Mathematics, Science (086) and Social Science (087).
Retain the applicable compulsory internal areas: Art Education, Health and Physical
Education and Work Experience, with the prescribed integration of Work Experience.
Information Technology (402) in IX–X is different from Computer Science (083) in
XI–XII; the earlier sixth-subject decision covered XI–XII only. This offering does
not add Computer Applications (165) or Artificial Intelligence (417) alongside IT.

### Secondary-course evidence and historical limits

Checked 28 September 2026. The official annual secondary catalogues list language
alternatives and the other course families; selecting NextGen's offered variants
is a school choice. Detailed subject assessment schemes, annual amendments,
permissions and the 2021–22 special assessment directions still require separate
review before generation.

| Session | Official secondary curriculum |
| --- | --- |
| 2021–22 | [Sections 3.1–3.2](https://cbseacademic.nic.in/web_material/CurriculumMain22/Sec/Curriculum_Sec_2021-22.pdf), language table PDF p.22, computing-course restriction PDF p.21, IT entry PDF p.24 |
| 2022–23 | [Sections 3.1–3.2](https://cbseacademic.nic.in/web_material/CurriculumMain23/Sec/Curriculum_Sec_2022-23.pdf), language variants/computing restriction PDF p.21, language table PDF p.22 |
| 2023–24 | [Sections 3.1–3.2](https://cbseacademic.nic.in/web_material/CurriculumMain24/Sec/Curriculum_Sec_2023-24.pdf), language-choice explanation PDF p.17 |
| 2024–25 | [Sections 3.1–3.2](https://cbseacademic.nic.in/web_material/CurriculumMain25/Sec/Curriculum_Sec_2024-25.pdf), language-choice explanation PDF p.17 |
| 2025–26 | [Sections 3.1–3.2](https://cbseacademic.nic.in/web_material/CurriculumMain26/Sec/Curriculum_Sec_2025-26.pdf), scheme PDF pp.15–17, course tables PDF pp.18–19 |

**Mathematics is a requirement distinction, not another school preference to
vote on.** [CBSE Acad-03/2019](https://www.cbse.gov.in/cbsenew/Examination_Circular/2019/03_Circular_2019.pdf),
10 January 2019, PDF p.1, gives pupils the choice of Basic or Standard at Class X
board registration. It specifies common syllabus, classroom teaching and internal
assessment and no two-level examination in IX. Keep the board-paper choice apart
from the ordinary school Mathematics teaching group. Basic uptake and dated
registration/changes still need data-generation quantities.

XI Mathematics entry must use the appropriate year's subsequent permissions,
not a blanket ban copied from the original circular or a curriculum paragraph.
The [official examination-circular index](https://www.cbse.gov.in/cbsenew/examination_Circular.html)
lists permission circulars dated 8 August 2022, 25 May 2023, 2 May 2024 and a
2025 entry published in the index on 29 May. The
[2025 PDF](https://www.cbse.gov.in/cbsenew/documents/Circular27052025_041.pdf)
was located, but its scanned body and conditions have not yet been read; its
filename is not treated as verified publication-date evidence. These permissions
and the 2021 entry context remain **research pending**, not an inferred formula.
Record course identity with its Class/stage and version: secondary Basic (241)
must never be confused with senior-secondary Applied Mathematics (241).

## XI–XII combinations and additional subject

**Status: all six main combinations and the optional sixth-subject offering agreed,
28 September 2026.** English Core (301) is included in every combination. The
following four subjects complete each five-subject package. These are NextGen's
chosen offerings, not board-prescribed streams. The founder explicitly accepted
the six combinations after selecting the sixth-subject options.

| School combination | Four subjects in addition to English Core |
| --- | --- |
| Science — PCM with Computer Science | Physics (042), Chemistry (043), Mathematics (041), Computer Science (083) |
| Science — PCB | Physics (042), Chemistry (043), Biology (044), Physical Education (048) |
| Science — PCMB | Physics (042), Chemistry (043), Mathematics (041), Biology (044) |
| Commerce with Mathematics | Accountancy (055), Business Studies (054), Economics (030), Mathematics (041) |
| Commerce without Mathematics | Accountancy (055), Business Studies (054), Economics (030), Physical Education (048) |
| Humanities | History (027), Political Science (028), Economics (030), Psychology (037) |

**Additional subject — agreed, 28 September 2026:** the founder selected Physical
Education and Computer Science as the offered options. A pupil may choose one
optional sixth subject from Physical Education (048) or Computer Science (083),
only if it is not already among their five main subjects. Record an ordered
main-five list and the additional subject separately. This is a limited NextGen
offering, not a statement that CBSE permits
only these sixth subjects. Uptake, workload and timetable feasibility still need
to be settled before the whole brief is confirmed.

All regular pupils also retain the applicable internally assessed areas: Health
and Physical Education, Work Experience (subsumed as prescribed), and General
Studies. The academic elective Physical Education (048) is a separate subject;
selecting it does not remove the compulsory internal areas.

These combination-slot and normal XI-to-XII continuity requirements were checked
on 28 September 2026 in section 3/3.1 of each official senior-secondary curriculum:

| Session | Source and locator |
| --- | --- |
| 2021–22 | [Official curriculum](https://cbseacademic.nic.in/web_material/CurriculumMain22/SrSec/Curriculum_SrSec_2021-22.pdf), printed pp.14–15 / PDF pp.18–19; retrieved via the official term-wise syllabus index |
| 2022–23 | [Official curriculum](https://cbseacademic.nic.in/web_material/CurriculumMain23/SrSec/Curriculum_SrSec_2022-23.pdf), PDF pp.18–19 |
| 2023–24 | [Official curriculum](https://cbseacademic.nic.in/web_material/CurriculumMain24/SrSec/Curriculum_SrSec_2023-24.pdf), PDF pp.14–15 |
| 2024–25 | [Official curriculum](https://cbseacademic.nic.in/web_material/CurriculumMain25/SrSec/Curriculum_SrSec_2024-25.pdf), PDF pp.14–15 |
| 2025–26 | [Official curriculum](https://cbseacademic.nic.in/web_material/CurriculumMain26/SrSec/Curriculum_SrSec_2025-26.pdf), PDF pp.8–9 |

The reviewed schemes provide at least five subjects, an optional sixth, and an
English/Hindi Core/Elective first slot with permitted electives in the other slots.
Subjects normally continue from XI into XII. The proposed menu avoids the listed
forbidden combinations, including Mathematics with Applied Mathematics and
multiple computer/IT courses. The 2021–22 document additionally lists Biology
with Biotechnology as forbidden; the proposal does not include Biotechnology.
Historical subject-change exceptions, entry eligibility, subject-specific
assessment requirements and later circulars remain separate checks. This source
review does not finalise the 2021–22 examination weights or any pass formula.

## Teaching arrangements

**Status: all three arrangements agreed, 28 September 2026.** These school
arrangements use the accepted
distinction between a Section and a teaching group; they do not reopen that
product-model decision or require backend implementation in this task.

| Choice | Agreed arrangement and effect |
| --- | --- |
| XI–XII administrative Sections | A/B principally Science, C/D Commerce, E Humanities in both Classes, each opening with 35 pupils. This gives 70 Science, 70 Commerce and 35 Humanities opening places per Class/session. Different agreed combinations can share a Section; a Section does not determine the pupil's subject record. |
| Ordinary teaching groups | Through VIII, normally teach subjects within the Section. In IX–X, keep common subjects within the Section and form Hindi/Sanskrit groups across Sections as needed. In XI–XII, keep English within the Section and form groups for other subjects from the pupils taking them, across Sections where useful. Main-five and sixth-subject pupils may share the same course group. Cap ordinary theory groups at 35 as a NextGen scheduling choice, splitting groups when needed. |
| Practical batches | Split each science, Computer Science and Psychology teaching group into practical batches of at most 18 pupils; a full 35-pupil group becomes batches of 17 and 18. Record practical memberships separately from theory groups. Physical Education activities use their own space/activity arrangements rather than being treated as laboratory sessions. |

Group sizes above are agreed school limits, not claims about universal CBSE
limits. Exact combination counts, sixth-subject uptake, dated moves, room/staff
allocation and a clash-free timetable must be settled and validated before the
whole brief is confirmed. Continuing pupils retain their course choices across
XI–XII subject to reviewed exceptional-change procedures; balancing opening
rosters must not silently switch subjects to make counts fit.

## Assessment basis: follow the applicable CBSE specifications

**Agreed direction, 28 September 2026:** follow the applicable researched CBSE
assessment specifications. The founder explicitly explained that the earlier
100-mark-paper example came from personal school experience, and was not a
requirement for NextGen. Do not ask the founder to choose an interpretation of a
board rule; complete that research and ask only about permitted school choices.

The raw-paper-versus-result-weight distinction remains valid: the example's 100
was a paper maximum, not a combined result total. An exam score may contribute a
separate weight to the annual subject result. The earlier suggestion to reinterpret
100 as a combined subject total did not match the founder's meaning and is withdrawn.

For illustration only, 80/100 on a paper contributing 40 marks to a result gives
`80 / 100 * 40 = 32` weighted marks. The original score remains 80/100. The
40-mark contribution here is an arithmetic example, not an agreed NextGen weight.

The inherited VI-onward 50/100/50/100 pattern and its suggested syllabus coverage
are **superseded as the basis for the brief**. Retain them only as discussion
history. Use prescribed formal maxima, components, eligible test counts and
calculation rules for the relevant Class/subject/session. School-selected raw
test maxima or weights may be proposed only where the applicable scheme permits
that discretion. Under the agreed simulation mode, map the selected current
scheme into the fictional sessions explicitly; do not claim historical applicability.

The founder also confirmed that the earlier primary-paper limit (first 50-mark
paper at the Class V final) was illustrative after reviewing the Delhi order's
50-mark papers in III–V from 2023–24. That limit is **superseded**. Follow the
applicable official maxima for each session; preserve the distinct assessment
approach required for the youngest pupils.

The Delhi findings in the [assessment notes](nextgen-assessment-research.md#delhi-requirements-for-nextgens-context)
now establish why a generic CBSE VI–VIII summary cannot be copied directly into
NextGen's scheme. Delhi's 2022 order expressly includes recognised
unaided schools from 2023–24, and the 2023 Private School Branch direction confirms
that scope. Current authority and subsequent amendments must be verified before
using these older documents in the selected current-rulebook simulation.

The [assessment research notes](nextgen-assessment-research.md) distinguish the
checked primary-stage guidance, VI–VIII scheme, IX–X internal components,
XI–XII subject splits and the exceptional 2021–22 board weights. They are source
findings, not approval of a completed NextGen scheme or resolution of #157's
pass-rule research.

Current application boundary, inspected at `b944d6c`: the
[assessment form](../app/[school]/classes/[id]/marks/NewAssessmentForm.tsx#L74)
asks for maximum marks, and the
[action](../app/actions/assessments.ts#L10) takes `maxMarks` and writes it to
`max_marks`. A result-weight input is absent from this form/action. The offline
specification must carry raw and weighted values independently; this task does
not add that feature to the app.

## Parent meetings and reporting

**Status: NextGen's PTM cadence, per-school PTM configurability and two scheduled
formal report releases are agreed; report-format design is delegated to the
agent. The previously proposed four-stage workflow is withdrawn.** These arrangements do not
change the mandatory assessment calculation.

A progress report is a written record of a pupil's learning and development.
A parent-teacher meeting (PTM) is the discussion with the family; the report
may be discussed there, but the document and meeting are different records.
The founder's current-guidance direction requires checking the reporting scheme
before finalising detailed formats and dates. On 28 September 2026 the founder
accepted two scheduled formal reports, after the mid-year and annual assessment,
and noted that Rahat should also provide parents with personalised feedback about
their child. Ongoing feedback is distinct from these formal reports and is not
limited to two communications. Its exact offline record/source coverage remains
to be specified; this records product intent without implementing an app feature.
Only basic responsibility and release authority belong in this brief; detailed
coordination is left to future managed-agent execution.

The current [Parenting Calendar 2026–27](https://www.cbse.gov.in/cbsenew/documents/CBSE_Parenting_Calendar-2026-2027_29042026.pdf),
printed pp.11–12, supports a structured PTM calendar and additional need-based
meetings. **The founder accepted four regular NextGen PTMs in July, October,
December and March, plus meetings when needed.** Exact dates/time slots still
need to be set. This does not claim that the Board fixes those four months.

**Product requirement clarified by the founder:** during onboarding, every
school chooses how many PTMs to hold and when. The school admin can subsequently
manage its PTM calendar for each academic session, within applicable directions.
Schools are not restricted to NextGen's count or months. Planned, rescheduled,
cancelled and held meetings retain their dated history; additional need-based
meetings remain distinct from the regular calendar. Report-release dates are a
separate choice and need not be identical to PTM dates.

This is planned calendar configuration, not functionality delivered by this task.
The current [settings registry](../lib/settings/registry.ts#L30) and
[database setting validator](../supabase/migrations/20260922180000_school_structure.sql#L292)
only recognise the existing Class/Section terminology and pass-percentage keys;
there is no PTM setting in that implemented list. The accepted configuration
model's calendar capability owns the future work; no new storage design or
backend change is introduced here.

**Source basis for the delegated format:** the official
[NCERT/PARAKH HPC resources](https://parakh.ncert.gov.in/hpc) provide separate
Foundational, Preparatory, Middle and Secondary cards. Their stage-specific
structure is a better starting point than imposing one marksheet on every Class.
Use the checked current assessment requirements alongside the chosen format;
the existence of a public template alone does not establish its mandatory use.

| Choice | NextGen procedure and status | Evidence boundary |
| --- | --- | --- |
| Formal school reports | **Agreed:** one after the mid-year assessment and one after the annual assessment, with ongoing personalised feedback separately. Board-issued results remain separate with their release dates. Dated exceptions must be explicit. | Two scheduled formal releases is NextGen's accepted choice, not a universal CBSE requirement. Required additional stage-specific reporting must be retained. |
| Basic authority — draft for the coherent brief | Subject teachers own their subject records; the Class teacher owns the consolidated pupil report; the Principal holds school-level release authority. | This is a working school responsibility outline, not a mandatory sequence of human reviews or implemented app permissions. Resolve names and assignments with the staff roster. No compulsory Examination Coordinator checkpoint is selected. |
| Report format — delegated | The agent selects/designs stage-appropriate NextGen reports from the official resources below, retaining required assessment components and fictional school/pupil details. | Layout, typography and routine field organisation do not need separate founder decisions. |

As already required by the accepted model, an issued report keeps its original
version. An authorised correction is recorded and a replacement is explicitly
issued; it does not invisibly replace the earlier report. Release dates and
responsible staff will be assigned with the school calendar and roster.

### Report-format basis selected by the agent

| Coverage | Public reference | NextGen output design |
| --- | --- | --- |
| Balvatika–II | [PARAKH Foundational HPC](https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf/Holistic-Progress-Card-%28Foundational-Stage%29.pdf), August 2025 edition, PDF p.4; profile and activity/feedback sections from p.7 | Developmental competencies, observations, attendance and teacher/family feedback. Do not invent written examination marks. |
| III–V | [PARAKH Preparatory HPC](https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf/Holistic-Progress-Card-%28Preparatory-Stage%29.pdf), current official resource retrieved 28 September 2026 | Competency progress and feedback, with a clearly identified assessment summary using NextGen's verified applicable scheme. |
| VI–VIII | [PARAKH Middle HPC](https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf/Holistic-Progress-Card-%28Middle-Stage%29.pdf), current official resource retrieved 28 September 2026 | Subject progress, projects/skills, relevant participation, attendance and feedback, alongside required numeric components. |
| IX–XII | [PARAKH Secondary HPC](https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf/Holistic-Progress-Card-%28Secondary-Stage%29.pdf), current official resource retrieved 28 September 2026 | Stage-appropriate progress reporting with separate IX–X and XI–XII assessment summaries. Keep theory/internal/practical/project results and applicable R3 distinct; Board results are separately identified. |

Record the selected reference edition and any NextGen adaptations. Reports will
identify the pupil, Class/Section, session, reporting period, issue date, version
and responsible school staff. Original and corrected issues retain their links.
All pupil/staff details are fictional; reference material supplies the structure.
Detailed layouts will be prepared by the agent without another template-choice
question. Full record generation still follows whole-brief confirmation.

Future managed agents may coordinate missing information, checks and document
production using the agreed responsibilities and exact calculation tools. The
[AI execution rules](ai-execution-rules.md) already assign coordinated report-card
preparation to that planned path. The current
[remark screen](../components/app/DraftParentRemarkSection.tsx#L5) instead provides
an editable draft from a bounded call; this task does not turn it into the planned
report-production capability.

## Remaining choices and research

The [staff and basic-authority brief](nextgen-staff-and-authority.md) contains
the public-source review and accepted leadership structure. The founder rejected
co-Class teachers for NextGen; retain one Class teacher per Section. These choices
are settled. Qualified staffing totals and final assignments will be derived by the agent.
This does not reopen the withdrawn procedural questionnaire.

This register preserves the full scope while discussion proceeds in small groups.
No entry below is silently assigned a default.

The founder accepted both language recommendations on 28 September 2026:
English, Hindi and Sanskrit for every pupil in VI–VIII; English plus each pupil
choosing Hindi or Sanskrit in IX–X, with that choice continuing into X. These
are **agreed school choices**, not claimed CBSE mandates. The exact IX–X course
variants and optional IT have subsequently been agreed above. Revalidate them
against the selected current curriculum and its cohort transitions, preserving
accepted choices unless a verified current requirement needs a specific change.
The Balvatika–VIII learning-area table is accepted; detailed assessment and
language-delivery requirements remain under review.

| Area | Status | What must be settled before confirmation |
| --- | --- | --- |
| Curriculum | Partly agreed | Learning areas and subject offerings above are agreed, as are English textbooks/ordinary teaching with Hindi support and mixed communication. Complete current-course/cohort mapping, language-instruction requirements, option uptake and any current Skill Education details; do not restart historical reconstruction. |
| Teaching arrangements | Partly agreed | Section allocation, subject grouping and practical batch limits above are agreed. Lesson allocation, teachers, rooms and dated replacements remain unresolved. |
| Assessment | Direction agreed; specification in research | Follow applicable dated CBSE/government requirements for kind, formal maxima, components, eligible tests and weights. Complete the Class/subject/session matrix; ask about school-selected dates, permitted internal choices and reporting only after identifying the allowed discretion. |
| Earlier VI-onward PT example | Superseded; no decision needed | The 50/100/50/100 sequence and its syllabus proposal are personal-experience examples, not NextGen constraints. Do not seek fresh approval for them or substitute them for the required scheme. |
| Promotion and board outcomes | Current-rule specification unresolved | Applicable rules by Class/course/cohort, support/reassessment, authorised repetition, provisional continuation, board eligibility and separate board attempts/results, mapped to the simulation; retain unresolved interpretation in #157. |
| Publication and corrections | Two formal releases agreed; format delegated; basic authority draft | Mid-year and annual formal reports are agreed, alongside ongoing personalised feedback. Select issue dates and responsible staff in the calendar/roster; preserve correction versions and cutoff. A detailed report-production workflow is not a remaining founder question. |
| Staff | Leadership agreed; no co-Class teachers | See the staff brief for Principal/wing leadership, stage and department responsibilities, one Class teacher per Section and support services. The agent derives qualified headcounts and workload/temporary cover from the timetable and requirements; transport staff follow the service specification. |
| Houses and activities | Unresolved | Membership dates, allocation, council posts/selection/tenure, replacement appointments, clubs/teams, event calendars, cancellations, ties and points |
| Fees | Unresolved | Fictional schedules, fee heads, currency, due dates, concessions, admission/withdrawal treatment, partial/late/overpayments, allocations, adjustments and closure-related rules; check applicable Delhi requirements |
| Transport | Unresolved | Participation, routes/stops, services by timing/direction, vehicles/capacity, staff, schedules, fees and dated changes, including Balvatika service |
| Historical realism | Agreed: current-rulebook simulation | Keep 2021–22 through 2025–26 and 2,625 opening places per session, using the current rulebook snapshot as of 28 September 2026. Label all history as simulated; keep identities/chronology coherent. No historical pandemic reconstruction or older rule adoption by year label. |
| Demonstration and cutoff | Unresolved | Explicit demonstration session/as-of date and separate latest recorded-event cutoff for late results/corrections, without adding a sixth session |
| Population flow | Unresolved | Starting age/admission history, family mix, join/leave/return/repeat/move volumes and year-to-year flow balancing; derive unique pupil count instead of inventing independent yearly populations |
| Source collection | Unresolved | Exact document counts by family/format/language; policy versions, reports/register exports, interviews/replies, difficult-source fixtures and whether audio is included |
| Packaging | Unresolved | Final record-family inventory, exact expected counts or deterministic count formulas, version/seed, artifact location and regeneration environment |

## What a complete package must mean

The final agreement must enumerate every record family, its scope and expected
volume. Only the opening-place and Section counts are fixed so far. Other counts
will follow the agreed calendars, subjects, schemes and population histories.

| Package part | Coverage required |
| --- | --- |
| Canonical school history | Every eligible person/date/assessment/transaction within each agreed record family and cutoff across all five sessions. Explicit legitimate missing/pending states are records, not accidentally omitted rows. |
| Source documents | The agreed complete set of dated fictional policies/circulars and agreed register/report exports, consistent with canonical records; exact volume to be agreed. |
| Representative source fixtures | An explicitly counted collection exercising PDF, Word, spreadsheet, scan/photo, reply, transcript and language variations. These may represent selected people/events; they are not the complete school history. |
| Deliberately difficult/invalid fixtures | Repeated files/content, old/new policies, contradictory accounts, unreadable/unsupported inputs and invalid records, as catalogued in the onboarding plan. Invalid records stay outside canonical valid data. |
| Independent expected outcomes | Separate from the material supplied to a future importer: correct identities, interpretations, arithmetic, expected rejections and review cases. |
| Reproducibility and evidence | Approved brief, documented versioned format, fixed seed, stable IDs, generator, manifest with counts/checksums, validator/report and regeneration/inspection instructions. |

Carry every case in the [onboarding edge-case catalogue](school-onboarding-plan.md#edge-case-catalogue-to-include-in-the-data-design)
into the final coverage matrix with an expected outcome and an agreed count.
Validate references, chronology, ages, opening rosters, dated memberships,
attendance eligibility, assessment calculations, fee arithmetic, transport and
document consistency. Report omissions explicitly; a sample is never called the
finished package.

Inspect repository size before packaging. The repository should retain the
generator, specification, manifest and validation evidence. Decide and document
the reproducible artifact location before generating a large binary collection;
do not silently commit that collection.

## Confirmation and progress

- Item 1: accepted; not reopened.
- Item 2: in progress. Current-rulebook simulation, school structure, subject offerings, the language transition in simulated 2025–26, Section/group/batch arrangements, weekly pattern, ordinary bilingual practice, PTM cadence and two scheduled formal reports are agreed. Current-rule verification, remaining operational choices and the package contract are not yet complete.
- Whole-brief confirmation: **not yet given**.
- Item 4 generation: **not started**.
- Database operations and item 3 implementation: outside this task.

**Next focused step:** complete a concrete calendar and school-day proposal,
preserving the agreed working week and I–XII hours. That supplies the teaching-day
and lesson coverage needed to derive the staff roster and attendance records.
Leadership is agreed; NextGen will not use co-Class teachers. The separate Rahat
configurability/adaptability/adoptability session remains deferred. Report-format
design is delegated and the detailed report
workflow is not a prerequisite. The agent must finish
source interpretation, Class/subject components, scales/rounding and promotion
rules before whole-brief confirmation. Only genuine school choices go back to
the founder; no fresh questionnaire should repeat matters already agreed.

Unbuilt application capabilities and unresolved pass-rule research remain in
[#157](https://github.com/harshsahrawat-commits/rahat-app/issues/157). Do not mark
them implemented because this offline brief or its data has been prepared.

## Later review superseding this archived candidate

The founder's Word/PDF feedback on 29 September 2026 is recorded in
[nextgen-review-feedback.md](nextgen-review-feedback.md). It supersedes the
pupil-churn design, reserved-entry allocation and alternative-medium acceptance
in this archive. Active revision 2 uses normal progression and 3,325 distinct
pupils. Do not restore superseded values from this history.

## Finalisation on 29 September 2026

The founder accepted the revised brief and explanations and explicitly asked to
finalise the NextGen brief and close the session. Final version 1 is approved;
item 2 is complete. This supersedes pending/proposed statuses in this archive.
The full offline package is to be generated in a separate session, with no
renewed school interview or whole-brief approval gate.
