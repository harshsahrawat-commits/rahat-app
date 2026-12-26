---
purpose: What CBSE requires of every school and what each school may choose, the basis for school settings in Rahat
read_when: Adding a school setting, or a record whose rules come from CBSE
kind: living
verified: 2026-12-26 at 9f28bdc
---
# What a CBSE school can configure in Rahat

**Status: product foundation accepted by the founder, 28 September 2026.** This is the
blueprint for item 1 of the [onboarding checklist](school-onboarding-plan.md),
tracked in [#166](https://github.com/harshsahrawat-commits/rahat-app/issues/166).
It does not implement settings, enforce board rules, or certify a school.
The [school architecture](school-architecture.md) still defines the underlying
people, Classes, Sections and teaching groups. Runtime gaps remain in
[#157](https://github.com/harshsahrawat-commits/rahat-app/issues/157).

## 1. The agreement in plain words

**NextGen demo scope, 29 September review:** the founder narrowed this offline
fixture to normal pupil progression, English-medium teaching and no reserved-
admission scenario set. These omissions do not change this accepted product
foundation, repeal reference requirements or remove Rahat's future ability to
represent transfers, language options or entitlements. See the
[school brief](nextgen-school-brief.md).

**Configurability decided, 29 September 2026:** the founder's session on Rahat's
configurability, adaptability and adoptability is recorded in
[what Rahat is](rahat-product-architecture.md) (#171). It keeps accepted item 1.
NextGen's accepted leadership structure is a school value; other schools may
configure different arrangements within applicable requirements. Every school
has one Class teacher per Section by default; a school that really runs two
equal Class teachers asks the Rahat team, which builds it as a module switched
on for that school (Harsh, 5 December 2026, audit F-127).

**Rahat adapts to each school within the requirements applicable to that school,
Class, subject and academic session.**

A school may name its houses, arrange teaching groups and choose its internal
working procedures. It cannot change a mandatory board requirement merely by
typing a different value. Equally, a requirement for a particular Class, subject
or year must not become a restriction on every school record forever.

The founder's decisions for this design are:

- Focus on CBSE schools in India, including private, public and government
  schools. Other boards are outside this item. Record management and governing
  organisation separately from the school's name: the word "Public" is not
  enough to determine which requirements apply.
- Support numeric marks, grades without marks and descriptive assessments where
  applicable. A descriptive observation does not imply a hidden numeric score.
- Prevent activation of a configuration that clearly contradicts a verified,
  applicable mandatory requirement. Retain the draft and explain the conflict.
  Decided by Harsh on 5 Dec 2026 (audit F-158): never block a configuration
  because of a board's rule. A school's board is there so that Rahat keeps the
  school aware of that board's rules, regulations and legalities: when a
  configuration seems to contradict a verified, applicable requirement, Rahat
  keeps it and tells the school where it may be deviating. Built for
  attendance rules, the one place Rahat refused a line because of a board's
  rule: any line saves, and one below the board's is said beside it
  ([attendance rules](attendance-rules.md), "The rule").
- Review uncertain applicability, conflicting sources and documented exceptions.
  An admin's preference is not an exemption issued by the relevant authority.
- Preserve historical records, including evidence of a discrepancy. Blocking a
  proposed rule must not erase a child's real attendance or original result.

This item defines the model and tests its explanations. It does not settle
NextGen's remaining choices, generate its data, build onboarding, add an agent,
or build a general compliance service. Payroll, inventory and library
transactions remain outside the agreed onboarding scope (the Library itself is
being built since 22 December 2026, [library](library.md)). The founder's scope
draft of 9 October 2026 is a reference for discussion, not a decision: a
feature from it starts only after Harsh says so (Harsh, 5 December 2026, audit
F-240).

## 2. What exists today

Static review at `e8a220d` (1 October 2026); not a runtime audit.

| Area | Code evidence | Actual boundary |
| --- | --- | --- |
| School structure | [structure migration](../supabase/migrations/20260922180000_school_structure.sql#L102), [setup actions](../app/actions/setup-sessions.ts), [admin overview](../app/[school]/admin/copy.ts#L80) | Sessions, terms, Classes and Sections exist. Their structural checks do not establish CBSE compliance. |
| Subjects | [subject definitions](../supabase/migrations/20260922180000_school_structure.sql#L229), [subject actions](../app/actions/setup-subjects.ts#L56) | School-named subjects and Class/session offerings exist, including whole-Section and by-choice offerings. No board subject-code mapping or dated board scheme is attached. |
| Settings and board | [registry](../lib/settings/registry.ts#L30), [save action](../app/actions/setup-settings.ts#L300), [screen copy](../app/[school]/admin/settings/copy.ts#L49) | Three settings: words for Class and Section, and an unused school-wide pass percentage. The board is stored as text and does not control behaviour. |
| Assessment records | [records migration](../supabase/migrations/20261001120000_records_on_sections.sql) | Since step 5a a test belongs to a teaching group, can name a term of its session and a part of assessment from a list the school can extend, and takes a numeric maximum (`grading` is only `marks`). There is no implemented scheme for weights, grade-only or descriptive results, and no screen for tests until step 5b. |
| Staff and teaching arrangements | [staff migration](../supabase/migrations/20260929120000_staff_kinds_and_designations.sql), [teaching migration](../supabase/migrations/20260930120000_teaching_groups_and_responsibilities.sql), [admin copy](../app/[school]/admin/copy.ts#L87), [architecture part 7](school-architecture.md#7-four-facts-about-a-teacher) | Since steps 4a and 4b: the school's own kinds of account, designations, dated responsibilities (Class teacher among them), teaching groups and teaching assignments, kept by the admin in School set-up. Since step 5a the staff home page lists teaching assignments and Class-teacher responsibilities, and since the access rule (#64) they decide what a teacher reaches (the hidden primary/secondary split was retired on 4 October 2026); children are placed in Sections and hold subject memberships in teaching groups. |
| Other operations | [onboarding item 6](school-onboarding-plan.md#6-extend-configurable-school-operations-one-feature-at-a-time), [feature inventory #157](https://github.com/harshsahrawat-commits/rahat-app/issues/157) | The admin makes houses, clubs and teams in School set-up (`20261223080000`) and gives the children their houses there, and each has its own page, where the teacher in charge names the captains and chooses a club's or a team's children; the child's page and the family app show the ones a child is in; the admin gives the houses points there (`20261224020000`), and only the admin and the principal see every house's; fees are built ([fees](fees.md)); transport is being built ([transport](transport.md)); councils, assessment schemes and operational calendars remain planned. |

The existing single pass percentage is not a CBSE rule engine. Its replacement
must distinguish a school assessment threshold, component requirements,
promotion criteria and a board-issued result. Existing hard-coded result lines
remain implementation work in architecture step 6; this document does not fix them.

## 3. Requirements, choices and records

| Layer | What belongs here | Example |
| --- | --- | --- |
| Applicable requirement | Issuing authority, evidence, scope, effective period, permitted discretion and exceptions | A board assessment component required for a particular course and session |
| Rahat capability | A supported school concept and validated operations | Represent components and their contribution to a subject result |
| School configuration | Reviewed choices within applicable requirements | Names and dates of internal tests; their permitted contribution to a component |
| School record | What actually happened to a named person or group | A pupil's dated test attempt, result or house membership |

Requirements can come from CBSE, a relevant government authority or an applicable
school system such as KVS. A school's own circular is evidence of its practice;
it is not proof that CBSE permits that practice. Do not apply KVS instructions to
an independent school merely because both use CBSE.

### The minimum record for a requirement

Keep a stable identity and separate versions. Each version records the issuer,
title, source URL, clause/page, publication date when stated, retrieval date,
effective session/date range, applicable school category/location/Class/subject,
mandatory or advisory status, permitted choices, exception route, and any
explicit supersession. Record the human reviewer and unresolved interpretation.
An unstated publication or commencement date stays unknown; the retrieval date
does not stand in for it.

These are conceptual information requirements, not a new SQL schema. Reviewed
requirements will live with the feature that implements them. Selecting the
text "CBSE" alone must not activate unreviewed rules or silently alter a school.
Before activation, the school context and relevant versions must be identified.

### Which rule wins

Apply all compatible requirements whose scope and effective period match.
A school choice cannot weaken a mandatory requirement. Decided by Harsh on
5 Dec 2026 (audit F-158): Rahat does not stop a school choice that falls short
of a mandatory requirement; it tells the school. Built for attendance rules
(section 1).
Use a replacement only
when its authority and supersession are established; do not assume the latest
download, the narrowest scope or the strictest number automatically wins.

If sources conflict or applicability is unresolved, keep the affected proposal
in review and retain the prior active configuration. Unrelated valid choices
can proceed. Retention does not establish that an old configuration remains valid
under a newly effective requirement; flag its affected future use for review.
Recommendations do not become mandatory restrictions. A documented
exception records its authority, evidence, beneficiary, dates and precise scope;
an exception request is not an approval.

The founder/Rahat team owns supported capability design and review of the
encoded requirement. The school's admin owns its configuration and supplies
school-specific evidence. Only the relevant external authority can grant an
exception that requires its approval. This adds no permissions to the app.

## 4. Source-backed foundations and research limits

Sources below were checked on **28 September 2026**. They are a bounded design
sample, not a complete or certified register of all CBSE obligations. Check
amendments before implementing or activating each rule. Dates in titles identify
the stated edition/session; they do not prove that every clause began that day.

| Reference and authority | Verified foundation | Consequence for Rahat |
| --- | --- | --- |
| **S1: CBSE, Affiliation Bye-Laws 2018**, [official clause summary](https://www.cbse.gov.in/cbsenew/aff-bye-laws.html), clauses 2.4.6, 9.2.21, 14.2 and 14.19; summary publication date unstated | Prescribed studies, examination conditions and required records constrain school choices. Houses are one permitted co-curricular arrangement. | Use the applicable requirements, including the record duties in F5 below. Check amendments and school-system instructions; the summary is not a consolidated amendment history. |
| **S2: CBSE, Secondary Curriculum 2026–27**, [official PDF](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart1/Curriculum_SecP1_2026-27.pdf), printed pp.16–17 and 21–22 (PDF pp.19–20, 24–25) | The document distinguishes school annual and board examinations, internal components, subject-specific maxima, and transitional Class/year provisions. It also describes board grades derived from the wider candidate population. | Store Class/cohort/session and subject scope; never impose one marks split on every subject or compute a board grade from one school's class ranking. |
| **S3: CBSE, Senior Secondary Curriculum 2026–27**, [official PDF](https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Curriculum_SecP2_2026-27.pdf), sections 1.3 and 3.1, PDF pp.2, 8–11; edition 2026–27, separate publication date unstated | Required subject slots, permitted combinations and subject-specific assessment components are distinct. | Keep course codes separate from school labels. F2–F3 below identify concrete requirements checked on the rendered pages. |
| **S4: CBSE attendance procedure**, [official page](https://www.cbse.gov.in/cbsenew/exam_short_atn.html), Rules 13–14 and the procedure for shortage cases; page publication date unstated | Board-examination eligibility and requests to condone attendance shortages are distinct from taking attendance. | Retain actual attendance, the applicable calculation and the authority's decision separately. A school cannot create an approved exemption by changing a threshold. Recheck the relevant examination year's circulars before encoding dates or limits. |
| **S5: CBSE Acad-51/2021**, dated 5 July 2021, [official PDF](https://cbseacademic.nic.in/web_material/Circulars/2021/51_Circular_2021.pdf), section 2, PDF p.2 | Classes X and XII had a special assessment scheme for 2021–22 with two terms. | Keep historical scheme versions when reconstructing real history. NextGen subsequently selected an explicitly labelled current-rulebook simulation; its dated cohort mapping is in the consolidated brief. |
| **S6: NCERT/PARAKH, Holistic Progress Cards**, [official resource](https://parakh.ncert.gov.in/hpc), introductory and stage sections; publication date unstated | The resource supports competency-based, stage-specific descriptions of progress. | Model observations, criteria and rubrics alongside marks. This resource alone does not establish a mandatory format for every CBSE school or year. |
| **S7: CBSE Aff-07/2023**, dated 17 March 2023, [official circular](https://saras.cbse.gov.in/SARAS/Circulars/Circular07_2023.pdf), p.1, paragraph 3 | Directs affiliated schools to follow an academic session from 1 April to 31 March and refrain from beginning it earlier. | F1 uses this as the ordinary calendar baseline. Do not infer the applicability to a pre-2023 historical session from this circular alone. |
| **S8: CBSE/COORD/Shortage-Attend./2025**, dated 4 August 2025, [official circular and attached procedure](https://www.cbse.gov.in/cbsenew/documents/Strict_Compliance_attendance_Eligibility_05082025.pdf), pp.1–2 and annexed SOP/proforma pp.3–5 | Reiterates 75% attendance for Class X/XII board eligibility in 2025–26, with documented shortage cases; requires accurate records and preservation of parent communication. | F4 keeps the threshold, evidence and authority's decision separate. Other sessions require their applicable directions to be checked. |
| **S9: Ministry of Education, Lok Sabha answer 2247**, dated 9 December 2024, [official answer](https://sansad.in/getFile/loksabhaquestions/annex/183/AU2247_p2p4zk.pdf?source=pqals), p.1, final paragraph | Recognises some winter-bound school exceptions to April–March while their board examinations remain alongside other schools. | F1 needs an exception review route. This answer does not identify every eligible school or authorise a particular alternative calendar. |
| **S10: CBSE language clarification**, dated 9 April 2026, [official notification](https://cbseacademic.nic.in/web_material/Notifications/2026/40_Notification_2026.pdf), p.1, points 1 and 2(vi) | Class X 2026–27 continues the preceding Class IX assessment scheme. English Communicative is discontinued from Class IX 2026–27, while the stated Class X cohort can continue it. | F2–F3 must resolve cohort transitions, not assign one scheme to all secondary pupils just because the calendar year matches. This does not resolve the separate S2 pass-threshold ambiguity. |

### The five CBSE foundations

These are the concrete baseline for product review. The **requirement** column
summarises the cited authority; **Rahat behaviour** below is our proposed product
response, not wording issued by CBSE. None of these checks is implemented today.
They apply to private/public and government schools when the stated scope matches;
management type alone does not remove an applicable academic requirement.

| Foundation | Requirement and exact reviewed scope |
| --- | --- |
| **F1. Academic session** | **1 April–31 March** is the ordinary baseline for CBSE-affiliated schools, without a Class restriction in S7. Evidence: 17 March 2023 onward; check historical applicability and subsequent directions before activating a version. S9 establishes that winter-bound exceptions exist, so this is not an unconditional all-school date check. |
| **F2. Curriculum and subject choices** | S1 clause 2.4.6 requires prescribed studies. Concrete **XI–XII, 2026–27** constraints in S3: a required Hindi/English Core or Elective slot; the same language cannot be both Core and Elective; Mathematics **041** and Applied Mathematics **241** cannot be taken together. The scheme also identifies required internally assessed areas for regular candidates. For **IX/X, 2026–27**, apply the cohort distinction in S10. These examples do not constitute the complete annual subject catalogue. |
| **F3. Assessment components** | For **XI–XII, 2026–27**, S3's subject table specifies Physics **042** as **70 theory + 30 practical**, and Mathematics **041** as **80 theory + 20 internal assessment**. These are subject-scheme maxima, not compulsory maxima for every classroom quiz. School annual assessment and board examinations remain distinct. For Class X 2026–27, use the transition in S10 before selecting detailed scheme rules. |
| **F4. Board-examination eligibility** | **75% attendance** is the threshold reiterated by S8 for **Class X and XII, session/examinations 2025–26**, subject to the Board's documented shortage process. This is not a pass mark or a universal lower-Class promotion rule. The attached procedure requires evidence and a Board decision; the threshold alone does not establish complete eligibility. |
| **F5. Required records** | S1 clause **14.19**, affiliated-school scope: admission/withdrawal registers, attendance, examination/internal-assessment evidence, staff service records, specified financial records and annual OASIS/U-DISE returns. Annual examination papers/answer sheets of all Classes and related internal-assessment records are retained through **September of the following academic year**. Other record families have no universal retention period established by this clause. The 2018 source is checked here, not assumed unchanged for every historical year. |

### School choices and Rahat's response

**Prevent** means refuse activation of the conflicting proposal, preserve its
draft and explain the cited requirement. Decided by Harsh on 5 Dec 2026 (audit
F-158): Rahat never refuses a proposal because of a board's rule; wherever this
document says **Prevent**, Rahat is to keep the proposal, flag it clearly, tell
the school which cited requirement it may be deviating from, and let the school
decide. Built for attendance rules (section 1). **Review** means retain the evidence and
identify the missing interpretation or authority; it does not mean delete records
or reject a pupil. **Warn** concerns a real-world record that needs attention.
Passing one check is never a claim of complete CBSE compliance.

| Foundation | What the school may configure | Proposed Rahat behaviour |
| --- | --- | --- |
| **F1** | Session display name; teaching-day calendar, holidays, reopening and daily timings within applicable directions | Propose the ordinary session dates. **Prevent** an incompatible session proposal when the ordinary rule is verified to apply. **Review** a claimed winter-bound or other authorised exception with school-specific evidence; do not approve it from location alone. Preserve separate board-exam dates and old session records. |
| **F2** | Its offered permitted subjects, display labels and stream/combination names; pupil choices within the reviewed scheme and school permissions | **Prevent** a confirmed forbidden combination or missing required slot when finalising choices. A missing or ambiguous mapping from a school label to a board course needs **review**, not fuzzy name matching. A discontinued course may still be valid for a continuing cohort; do not remove that pupil's subject automatically. |
| **F3** | Permitted internal test names, dates and raw maxima; school report presentation and allowed calculation choices | **Prevent** replacing a prescribed formal component split with a conflicting split, or dropping a required component. A 50-mark practice paper alone is not a conflict. **Review** unresolved thresholds, rounding or scheme applicability before deriving affected conclusions; show raw evidence without guessing a pass result. |
| **F4** | Actual attendance/leave evidence and the school's process for preparing shortage cases; permitted internal attendance monitoring | **Prevent** a proposed lower board-eligibility threshold used to bypass the reviewed rule. For an actual shortage, **warn** and open a review of the evidence/condonation route. Keep requested and approved exceptions distinct. Incomplete attendance data produces "cannot determine", not an invented percentage. Preserve submitted evidence; later correction requests need review, not silent edits to the submitted record. |
| **F5** | Register presentation, local references, storage organisation and responsible staff within existing access rules | Missing records create a visible gap; unsupported record families remain explicitly outside current software coverage. **Prevent** a policy that discards covered assessment evidence before its verified retention boundary. Preserve evidence and review longer duties or uncertain retention; expiry of this one period does not trigger deletion. Do not claim a return was filed merely because its data or a draft exists. |

F4 must record the applicable attendance denominator, cutoff and counting method
before performing an eligibility calculation. This document establishes the
threshold and review boundary, not a shortcut formula that treats every calendar
day as a school day or every leave status as present. S8 also forbids changing
attendance records after submission of shortage cases: retain that submitted
version and route any discovered mistake through the appropriate review process.

What Rahat has built for F4 ([attendance rules](attendance-rules.md), the
owner's answers of 22 November 2026): a rule for each Class and school year,
the board's or the school's own, with its cutoff day; the denominator is the
days the register was taken for the child, every day away counted as away and
medical days kept apart as evidence; a line under the Board's 75% for Classes
10 and 12 saves and is said beside the rule (audit F-158), and the text "CBSE"
only proposes the Board's rule, which the admin saves; before 10 days are marked Rahat gives the count and no verdict.
The shortage review, condonation and a submitted record are not built: the
Board decides.

F5 establishes information Rahat must account for, not permission to build payroll,
accounting or government-portal submission in this session. A register can show
an externally maintained record and its evidence while the capability is absent.
That must remain distinguishable from a record actually managed by Rahat.
Preserving examination evidence does not require inventing a written examination
for a Class whose applicable scheme uses descriptive assessment; retain the
evidence required by that scheme.

**An unresolved interpretation is part of the model, not a guessed formula.**
S2 printed p.21 uses both separate-component and combined-total language for the
33% threshold. The original page was visually checked. Its exact pass calculation
remains unresolved pending authoritative clarification, recorded in #157. This
does not make every statement on that page uncertain, nor does it justify applying
33% to every Class or school test. The worked examples below do not depend on a
chosen interpretation of that passage.

For any additional staff qualification, fee, admission, timetable, transport,
capacity or promotion requirement, identify the relevant source and applicability
before enforcement. These areas are catalogued below; no unsourced national
threshold is invented. Full annual subject catalogues, every historical amendment
and automated regulatory monitoring are not delivered by this design item.

## 5. The configuration catalogue

**Built** means the limited behaviour in section 2. **Planned** means supported by
this design but still needing implementation. The admin manages configuration;
record-entry and viewing rights remain governed by the architecture and #64.

| Capability and status | School choices and scope | Requirements, validation and records |
| --- | --- | --- |
| School identity and terminology — built in part | School-wide name, Class/Section words; planned management, jurisdiction, governing organisation and dated affiliation details; planned branding (logo, letterhead, the name parents see) and report/certificate layouts | Preserve school identity through renames. Verify applicable affiliation/course permissions separately; a name or board string proves none of them. Layouts and branding are configuration; issued outputs are write-once records ([product architecture, section 9](rahat-product-architecture.md#9-templates-documents-and-branding-three-homes)). |
| Sessions, terms, Classes, Sections — built | School Class list/order; sessions and terms with dates; Sections per Class/session; labels and optional capacity | Existing structural checks remain. F1 adds the planned April–March baseline with documented exception review. Capacity is advisory in current code, not a universal CBSE maximum. Preserve pupils' placements and records. |
| Subjects and offerings — built in part | School subject names; offerings per Class/session; whole-Section or individual choice; planned board-course mapping and reviewed combination constraints | Use stable subject IDs and separate dated board codes/levels. A rename must not change the represented course. Validate required areas and permitted combinations against the relevant version. Each child's subjects remain explicit. |
| Teaching arrangements — built in part (groups, their Sections, teachers and dates; children's subject memberships since step 5a) | Groups drawn from one or more Sections within a session, subject, teachers, practical batches and dates | Administrative Section and teaching group remain different. Membership must fit the group's subject and session. A teaching group may join Sections of the same Class only, such as Sanskrit for 9-A and 9-C, never Sections of different Classes such as 9-A and 10-A (Harsh, 1 October and 5 December 2026, audit F-121); School set-up and the database refuse a group whose Sections come from different Classes (#188, `20261001130000`). |
| Staff responsibilities and account kinds — built (the school's own kinds, designations and dated responsibilities; since #64 access follows a kind's permissions and reach, a person's abilities and their responsibilities for attendance, tests, marks and health) | School designation/duty lists; duties scoped to school, Class, Section, subject, group or a named operational unit; dated assignments; the school's own account kinds, each a bundle from Rahat's permission catalogue, seeded from defaults ([staff kinds](staff-kinds.md)) | A duty explicitly names its scope. A Class teacher requires a Section, and a Section has one at a time, which the database holds since the access rule's tidy-up (Rahat has no co-class teacher, #198). A school that runs two equal Class teachers gets them as a module built for it (Harsh, 5 December 2026, audit F-127). Titles do not grant account permissions; a kind holds only catalogue entries and never set-up or staff management; staffing requirements remain separately sourced. |
| Assessments and results — numeric tests built; schemes planned | Scheme versions per session, explicit Classes and subjects; terms/rounds, names, components, maxima, contribution rules, syllabus coverage, scales and report layout | Keep board-required components and school discretion distinct. Each assessment uses one applicable scheme version and a teaching group. Section/group exceptions must be explicit and permitted, not silently override the Class scheme. See section 6. |
| Calendar, timings and attendance policy — the session calendar built (30 October 2026: its week, holidays, working days, exam weeks, PTMs and events, per Class or whole school; `20261030140000`, School set-up's Calendar); timings and attendance policy planned; sessions/terms and legacy attendance built | Session calendar; explicit Class/Section/shift coverage; working days, holidays, periods, timings, school-chosen PTM frequency/dates and dated exceptions; later group lessons | Keep academic-session boundaries separate from teaching days. Schools choose their PTM calendar during onboarding and the admin manages it per session; NextGen's count/months are sample values. How parents are spread over a PTM day, such as roll numbers 1 to 15 in the first hour and 16 to 30 in the second, is a per-school setting decided at onboarding (decided by Harsh on 5 Dec 2026, audit F-286; built 22 Dec 2026: the admin sets the first slot, roll numbers a slot and its minutes on Settings, the setting `ptm_times`, migration `20261224175000`; each family sees its child's time on its calendars and the Class teacher the list on Your Class, `lib/calendar/ptm-times.ts`). Preserve meeting changes/history and keep report releases separate. Lesson assignments reference teachers/rooms/groups to check clashes. Actual attendance is separate from eligibility rules, denominators and condonation decisions. |
| Houses, clubs and teams — made in School set-up since `20261223080000`, where the children get their houses, each with its own page, captains and, for a club or a team, children, and shown on the child's page and in the family app, and the houses' points given there since `20261224020000`; activities and councils — planned | School-owned names/colours, eligibility, posts, selection procedures, tenure, activity/points schemes; scope by eligible Classes and dates | House IDs persist across names. Membership and appointments are dated records; events/results reference them. The number of houses is not fixed. Clubs and other activities can continue when houses are unused, subject to applicable requirements. |
| Fees — built ([fees](fees.md)): the plan and what each child owes, payments and receipts, and paying the school by UPI or bank transfer (decided by Harsh on 5 Dec 2026, audit F-174; 21 Dec 2026, must-have) | Dated school/session schedules; fee heads, frequencies, due dates, applicability to Classes or explicit categories; concessions | Check relevant fee authority before activation. Charges, payments, allocations and adjustments are records. No assumed fee amount, waiver or payment-provider integration. Use explicit currency and exact arithmetic. Decided by Harsh on 5 Dec 2026 (audit F-020): parents pay the school directly, by UPI QR or net banking to the school's own account, with the ways chosen per school and no payment company; the school's Accounts confirms the payment and the receipt follows. |
| Transport — part 1 built (the database: buses with driver and marshal, routes, stops and each child's dated place, [transport](transport.md)) and the pages for the buses with their driver and marshal, and for the routes with their stops and times; the rest of its pages follow (Harsh, 22 Dec 2026) | School route/stop lists, vehicles, staffing, capacity, service schedules and dated arrangements for different Classes/shifts | Pupil assignment has dates and direction/service. Validate clashes and capacity against the configured service and applicable requirements. No assumed Balvatika timing; no live tracking or routing optimisation is promised. |

### Shared rules across the catalogue

- Every entity belongs to a school; references must remain within that school
  and, where relevant, the same session. IDs do not derive from names or colours.
- Lists hold reusable identities. Schemes hold structured rules. Assignments
  connect people/groups over dates. Do not put everything into arbitrary JSON
  settings or create a programmable workflow language.
- Scope is explicit. An empty selection does not mean "all Classes". A school
  default may be copied into a scoped proposal, but overlapping schemes for the
  same purpose/date cannot silently compete. Show the effective result before
  activation and resolve overlaps by splitting or explicitly replacing scope.
- Use date intervals consistently with the architecture: a move on 1 November
  ends the prior membership on 31 October. Reject impossible dates, duplicate
  memberships and relationships outside their parent session/period.
- Distinguish **unused** (a deliberate choice), **unresolved** (information or
  review missing) and **unsupported** (Rahat lacks the capability). Unused
  optional transport needs no routes. Unresolved transport is not proof that the
  school has none. A mandatory requirement cannot be bypassed as "unused".
- Retire referenced entities instead of deleting their history. Turning off a
  capability ends future use; it does not delete earlier records.

## 6. Assessments without a single universal marks formula

A scheme describes what is assessed, when, how evidence is recorded and how a
result is derived. A pupil's attempt and result are separate records. A scheme
can combine different kinds of evidence without forcing them into one number.

| Kind | What is configured | What is recorded |
| --- | --- | --- |
| Numeric | Raw maximum, component, contribution to an aggregate, selected calculation/rounding rule, applicable thresholds | Score or explicit outcome state, attempt, date, assessor and source |
| Grade-only | Scale identity/version, ordered labels and meanings; numeric bands only when genuinely used | The selected grade, with no invented raw marks |
| Descriptive | Domain/competency, observable criterion, rubric labels where used, observation period | Observation text, optional rubric judgement, evidence and author/date |

Keep raw maxima separate from result weights. In an **illustrative school-only**
scheme, 30/50 contributing 20 result points yields 12/20, not 30/20. For numeric
aggregates, define which components count, their target total, any selection
rule such as best-of, and rounding at named stages. Reject double-counting,
out-of-range marks, conflicting grade bands and incomplete calculation rules.
This arithmetic example is not a CBSE prescription or a NextGen decision.

Missing, absent, exempt, not enrolled and a recorded zero remain distinct. A
calculation cannot silently treat a missing entry as zero or remove a required
component. An authorised exemption must carry its basis. Rubric judgements are
not averaged unless an explicitly permitted numeric scoring method exists.

Report these separately: assessment performance, school promotion decision,
board-examination eligibility, and externally issued board result. Store a board
result as issued, with exam/attempt/source; do not impersonate the Board's grading
process. In particular, population-relative board grades are not fixed percentage
bands or rankings within one Section (S2).

Whether a school uses a pass mark at all, and how it groups children's results,
is the school's own choice, asked at onboarding and set per school: schools
categorise performance in different ways (Harsh, 5 December 2026, audit F-122).
Rahat fixes no pass line of its own: the admin sets the school's pass mark in
School set-up, and none is drawn until it is set (a leftover 40% default in
`lib/analysis.ts` is used by no screen and is to be removed). The stored school-wide pass percentage can only
serve a permitted school assessment use; it cannot override a mandatory rule.
Do not draw a pass/fail conclusion when the required scheme is unresolved.

## 7. Changing a choice without changing the past

A proposal records what changes, its source/reason, affected scope, start date,
review findings and the person activating it. Ordinary controls and future intake
must use the same validated domain operations. Design lifecycle: draft → review
when needed → active → superseded/retired. A failed activation preserves the
draft and leaves the previous active version in place.

Renaming "Green" to "Aravalli" retains the house ID. A pupil moving to another
house ends one membership and starts another. A new assessment scheme starts a
new version; old results retain the scheme used. Display-only wording may be
corrected, with an audit event. Issued reports retain their original labels and
calculation context; corrections create an explicit superseding report, not an
invisible rewrite. The append-only event ledger and write-once documents remain.

Changes with past effective dates need impact review. Record the date the rule
took effect separately from when Rahat learned or recorded it. Identify affected
draft calculations and published records; do not automatically recalculate or
republish them. Dated rule changes are different from correcting an erroneous
score, which also needs a traceable correction and deliberate reissue if shared.

No retrospective deletion is justified by an invalid setting. Intake may retain
the supplied evidence and stage inconsistent records for reconciliation. It must
not mark them validated or activate their rules. This defines the boundary for
later import work without implementing that work here.

## 8. Worked configurations

Published examples show only the facts cited. Additional values are explicitly
fictional model tests, not representations of a real school's full policy.

| Example | Evidence or chosen test values | How the same model fits |
| --- | --- | --- |
| NextGen, fictional private CBSE school | Agreed Balvatika-I–XII, Sections A–E, five finished sessions 2021–22 to 2025–26 (Harsh, 5 December 2026, audit F-241, in place of the sixth session, 2026–27, added on 15 October 2026 for version 2), four named houses; [agreed brief](school-onboarding-plan.md#nextgen-requirements-agreed-in-this-session) | Class/Section lists and dated memberships persist. NextGen subsequently selected current-rulebook simulation; the school brief, approved on 29 September 2026, fixes its values for version 1; version 2 adds 2026–27, approved by the founder on 15 October 2026. This is not a claim of historically applicable rules. |
| Fabtech Public School, Sangola | Its [school-published house page](https://cbse.fabtecheducation.com/house) names Green, Red, Blue and Yellow and identifies Fabtech Education Society and CBSE affiliation 1131105. Page publication date unstated; checked 28 September 2026. | Four different house identities and names using the same capability. Record the stated managing society; do not infer government management from "Public". This page does not verify its assessment scheme. |
| PM SHRI KV No.3 Bhopal, Shift I | Its [student council page](https://no3bhopal.kvs.ac.in/en/student-council/) identifies the government/KVS context and lists Shivaji, Tagore, Ashok and Raman with council appointments. Publication date unstated; checked 28 September 2026. | Same house and appointment model, separate school-system authority and explicit shift context. Its posts and dates are not universal CBSE requirements. |
| PM SHRI KV No.3 Bhubaneswar | Its [NIPUN page](https://no3bhubaneswar.kvs.ac.in/en/nipun-lakshay-2/) reports holistic progress cards for Balvatika and Classes I–V in 2025–26 and refers to KVS assessment rubrics. Publication date unstated; checked 28 September 2026. | Grade/descriptive evidence can coexist with numeric assessments in other Classes. The school page demonstrates a practice; the actual rubric and governing instruction must be obtained before configuring it. |
| Fictional small CBSE-school configuration | One unnamed Section per Class, no houses, clubs used for activities, no transport; lower-Class descriptive rubric "Beginning / Developing / Secure" | Tests optional capabilities without dummy houses/routes. A learning-area observation needs a criterion and date, not a maximum mark. No claim that the illustrative rubric is an official CBSE scale or approved for every Class. |

Three **fictional school-only assessment** configurations make that variation
concrete. They test representation, not regulatory approval:

- `numeric-v1`: session 2025–26, Class IV Mathematics, both Sections A and B.
  Two rounds, each out of 25, contribute 40 and 60 result points. Scores of
  20 and 15 produce 32 + 36 = 68/100. Keep full calculation precision and round
  only the final displayed result to two decimal places. No pass threshold is
  asserted. Missing evidence leaves the aggregate incomplete.
- `descriptive-v1`: session 2025–26, Class II language development, its sole
  unnamed Section. July, November and February observation windows use the
  criterion "retells a short story in sequence", the Beginning/Developing/Secure
  rubric and dated teacher evidence. There is no numeric aggregate or pass mark.
- `grade-v1`: session 2025–26, Class V Art, Section A. The term review uses an
  ordered A/B/C scale meaning independent demonstration / demonstration with
  prompts / further support needed. Record the grade without percentage bands.

Each has a distinct scheme identity, explicit scope and version. None replaces
a required board scheme; activation requires the applicable requirements review.
Decided by Harsh on 5 Dec 2026 (audit F-158): Rahat is to check each against the
applicable requirements and tell the school what it finds, never blocking it.
Not built yet.

### Scenario review and expected outcomes

| Scenario | Required outcome of the model |
| --- | --- |
| Rename a house without moving its pupils | Same ID and memberships; issued reports preserve original wording. |
| Replace the Class teacher on 1 November | Prior assignment ends 31 October; new dated assignment begins; account permissions do not follow a renamed duty automatically. |
| Change next session's assessment contribution | New scheme version and explicit scope; previous results keep their original calculation context. |
| Two schemes cover the same Class, subject, purpose and dates | Keep the overlapping proposal in review; no implicit "most specific wins" or last-save precedence. |
| A proposal omits a component verified as mandatory for its course/session | Prevent activation, identify the requirement and affected scope, retain the proposal. Decided by Harsh on 5 Dec 2026 (audit F-158): keep the proposal and tell the school, never block it. Not built yet. |
| Apply the ambiguous S2 pass wording as a formula | Keep that interpretation unresolved; do not infer either component-wise or combined pass/fail. |
| A school requests an attendance exemption | Retain attendance and request; record approval separately only when issued by the competent authority. |
| Import a historical result inconsistent with today's rule | Preserve source and date; check the historical version, stage unresolved conflicts, never rewrite the evidence. |
| Configure no transport or no houses | Mark deliberately unused if permitted; other school work continues and earlier records remain. |
| A school asks for automatic bus route optimisation | Mark unsupported and seek a founder capability decision; retain the request without pretending a route name enables optimisation. |

### Foundation acceptance cases

These are documentation review cases for F1–F5, not automated application tests.

| Case | Expected result |
| --- | --- |
| **F1:** Ordinary calendar confirmed; propose 1 April 2025–31 March 2026 | Accept the session dates for this check. A separate holiday or reopening date does not change the session interval. |
| **F1:** Same context, propose a March start without exception evidence; alternatively claim a winter-bound exception | Prevent the ordinary-rule conflict. The exception claim goes to review; S9 alone does not approve the school's proposed dates. |
| **F2:** XI–XII 2026–27 proposal includes both Mathematics 041 and Applied Mathematics 241 | Prevent finalising that combination under the reviewed scheme. The school may retain both in its catalogue as alternatives. |
| **F2:** New Class IX 2026–27 proposal selects English Communicative; continuing Class X pupil already studied it in IX | Prevent the new IX selection under S10; permit the documented X continuation for this check. Never infer course identity from the display name alone. |
| **F3:** Propose 50 theory + 50 practical as the formal Physics 042 scheme for XI–XII 2026–27 | Prevent the conflict with S3's component maxima. A separate 50-mark practice test remains distinguishable from that formal scheme. |
| **F4:** Verified 2025–26 board-eligibility context; propose a 60% threshold | Prevent the conflicting rule. An actual 74% attendance record is preserved and flagged for the shortage process, not deleted or silently exempted. |
| **F4:** A pupil reaches 75%, but other eligibility evidence is missing | This attendance threshold passes; complete board eligibility remains undetermined. |
| **F5:** Annual assessment evidence for 2025–26; propose disposal in July 2026 | Prevent the policy: the reviewed retention boundary runs through September 2026. Do not schedule automatic deletion afterwards. |
| **F5:** Staff service records are held externally and no OASIS submission receipt is supplied | Show the external-record reference and missing submission evidence explicitly; do not report either as managed or filed by Rahat. |

## 9. Delivery boundary and founder review

This design does not claim that every rule is already known or executable.
Runtime gaps remain in #157; responsibility-based permissions remain in #64.
Acceptance of this blueprint is recorded in #166. The unresolved S2
interpretation remains implementation research under #157.
No new access roles, production operations or background compliance checks are
introduced by this document.

The implementation stages already in the onboarding checklist will separately
deliver missing rule-version storage, requirement review, grade/descriptive
records, configuration activation, and supported operational records. A source
review for a later feature is not permission to implement that feature now.

| Item 1 requirement | Review evidence in this document |
| --- | --- |
| Catalogue capabilities and school dimensions | Sections 2 and 5 |
| Separate values from capabilities | Sections 3, 5 and 8 |
| Define scope, effective dates and history | Sections 3, 5 and 7 |
| Define shared invariants and stable identities | Sections 5–7 |
| Test contrasting and unused configurations | Section 8 |
| Identify unsupported capabilities | Sections 2, 5, 8 and 9 |

All six have a written design and worked review cases. **The founder accepted
the configuration model and worked examples as Rahat's product foundation on
28 September 2026. Item 1 is complete.** This accepts the product model, not final
SQL tables, migrations or implemented CBSE enforcement.

NextGen's [school brief](nextgen-school-brief.md) was approved on 29 September
2026. Its complete fake-data package is generated offline, following the
[generation contract](nextgen-generation-contract.md), in its own session after
the done-gate of the [pre-load sequence](school-onboarding-plan.md#the-sequence-before-loading-agreed-29-september-2026),
as the founder ordered on 29 September 2026. Backend remodelling and database
loading are separate tasks; importing each record family waits for a supported,
verified destination.
