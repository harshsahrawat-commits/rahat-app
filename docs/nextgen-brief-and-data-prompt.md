<!-- Copyable next-session prompt: finish NextGen's choices before generating a complete offline school history, without drifting into backend or database operations. -->
# Next session: agree NextGen's brief, then generate its fake-data package

Copy the prompt below into a new session in this repository. This task was
selected by the founder on 28 September 2026 after accepting onboarding item 1.

```text
We are working on Rahat. Keep this session focused on one outcome: a final,
agreed NextGen school brief and then its complete, reproducible offline fake-data
package. Alert me if we drift into other work and bring us back.

Read AGENTS.md, docs/school-onboarding-plan.md,
docs/school-configuration-model.md and docs/school-architecture.md first.
docs/diagrams/cbse-foundations.html is the visual reference. Inspect relevant
current migrations, server actions and screens before making implementation
claims. Use current repository and issue evidence over older recollections.

The founder has accepted the configuration model and worked examples as Rahat's
product foundation; onboarding item 1 is complete. Do not restart that debate.
The purple diagram entities are logical proposals, not final SQL tables.

First finish onboarding item 2: NextGen's particular school choices. Start from
the agreed requirements in the checklist, and ask only about unresolved choices.
Explain each choice in plain language, offer a reasonable recommendation and
record agreed, proposed and unresolved values separately. Bring me small groups
of related decisions rather than one enormous questionnaire.

Preserve the agreed baseline:
- Fictional private CBSE school in Delhi; English-medium, co-educational day
  school with transport.
- Balvatika-I, II and III, then Classes I–XII; Sections A–E in every Class.
- Five sessions only: 2021–22 through 2025–26. Do not add 2026–27.
- Every session opens with 35 pupils per Section: 75 Sections and 2,625 pupil
  places that year. The 13,125 opening places across five years are not 13,125
  unrelated children. Identities must persist through a coherent history.
- Classes I–XII run 7:30 am–1:45 pm. Balvatika hours remain to be agreed.
- Houses: Udaigiri/green, Nilgiri/blue, Himgiri/yellow and Vikrant/red.
- Junior council eligibility IV–V; senior XI–XII. Posts and tenure remain open.
- Board examinations in X/XII are separate from school examinations.
- Individual IX–X language choices and explicit XI–XII subject combinations.
- Every written paper before the Class V final is below 50 marks; that final
  is the first 50-mark paper. Do not invent papers where the applicable scheme
  requires a different assessment approach; surface any conflict for resolution.
- Include pupils, families, staff, attendance, assessments/results, houses,
  activities, fees and transport. Payroll, inventory and library transactions
  remain deferred.

Resolve the remaining calendar/term dates, working days and Saturdays, timings,
subjects and combinations, teaching groups, assessment components/maxima/weights,
rounding and grade scales, promotion, publication/corrections, staff duties and
workload, councils/activities, fees/concessions/payments and transport rules.
The 50/100/50/100 PT example is still a proposal: clarify written-paper maxima
versus combined totals and applicability before treating it as a scheme.

Agree historical realism, pandemic-era operations, a demonstration as-of date,
and the cutoff for late results/corrections. Verify applicable historical CBSE
requirements from official sources; current rules do not automatically govern
2021–26. Do not ask me to decide what a board rule means by preference. Preserve
uncertain interpretations, including the pass-rule research tracked in #157.
If an official requirement conflicts with a proposed school choice, explain it
and resolve the applicable requirement/exception before declaring the brief final.

Define what the complete package contains before generation: exhaustive record
families and their expected volumes, plus the agreed volume of onboarding source
documents and deliberately difficult fixtures. Clearly distinguish a complete
canonical school history from representative source-format/edge-case fixtures.

Present one coherent brief for my confirmation. Once I confirm it, proceed to
onboarding item 4 and generate the entire agreed package, not just a small sample.
Do not ask for separate permission for routine local generation steps.

Generation requirements:
- Use a documented, versioned file format, stable IDs, a fixed generation seed,
  reproducible scripts and a manifest of files, counts and checksums.
- Generate linked five-year histories: admissions, promotions, repeat years,
  graduations, withdrawals/returns, Section moves, sibling/family links, staff
  changes, subject memberships, attendance, assessments and included operations.
- Preserve the agreed opening strengths while making arrivals and departures
  consistent over time. Do not duplicate identities to make counts work.
- Include dated policies, circulars and other agreed fictional documents that
  agree with the records. Supply the agreed PDF, Word, spreadsheet, scanned/photo,
  reply and transcript fixtures, with English, Hindi and mixed-language cases.
  Audio is included only if selected in the brief. Identify all material as fake.
- Keep expected outcomes separate from sources a future importer will receive.
  Keep intentionally invalid test fixtures outside valid school records.
- Validate references, chronology, ages, opening rosters, memberships on each
  relevant date, attendance eligibility, marks/components, fee arithmetic and
  transport assignments. Validate generated document consistency as well.
- Deliver the approved brief, generator, complete package, validation report,
  manifest and concise instructions to regenerate and inspect it. Label any
  missing coverage explicitly; do not call a partial package complete.

Stay offline with respect to school data: no database wipe, import, migration or
production mutation in this task. Generation can finish before the new backend
exists. Do not build onboarding/interview software or remodel the backend here.
Preparing source fixtures does not mark onboarding item 3 implemented.

The earlier decision to replace old test data is recorded in #8, but this session
does not authorise executing the wipe. The preceding foundation session performed
no wipe. Check live status safely if it matters; do not assume the databases are
empty. Production operations retain every exact-commit approval requirement in
AGENTS.md and cannot inherit approval from another agent's session.

Use GitHub Flow for code/docs. Keep generated-data packaging and repository size
sensible: inspect current conventions, retain generator/manifest/validation
evidence, and decide a reproducible artifact location without silently committing
a huge collection of generated binaries. Record progress and gaps in existing
issues where appropriate. Do not begin another feature when this outcome is done.
```
