<!-- Preserves the founder's explicit request for a separate product-design session without expanding the current NextGen brief and offline-data task. -->
# Separate session: Rahat's configurability, adaptability and adoptability

**Requested by the founder on 28 September 2026. Held on 29 September 2026.** The
founder wanted a dedicated session to work through how Rahat should support
differing school arrangements and be practical for schools to adopt. Its outcome
is [What Rahat is, and where each kind of school difference lives](rahat-product-architecture.md),
which records these decisions of 29 September:

1. Rahat is one product for many schools; only data differs per school. Nothing
   about one school lives in code, and onboarding produces configuration, records
   and written procedures, never code.
2. The onboarding agent proposes; the Rahat team checks what was read and the
   school's admin activates, through the same checked operations as the screens.
3. A workflow is a skill the person approves before it runs; no workflow engine.
4. The session drew on the #157 audit, the `taskorbit_rahat` space and the shared
   development memory container.

The rest of this note is kept as the record of what the session was asked to
examine. Recording the request did not schedule a meeting or authorise
implementation during the NextGen task, and the session authorised none either.

Tracked in [issue #171](https://github.com/harshsahrawat-commits/rahat-app/issues/171).

## Context and decisions to preserve

- The [CBSE configuration foundation](school-configuration-model.md) and its
  worked examples are accepted; onboarding item 1 is complete.
- [NextGen](nextgen-school-brief.md) is one concrete school configuration. Its
  choices are not Rahat-wide requirements or limits.
- The founder accepted NextGen's [leadership structure](nextgen-staff-and-authority.md):
  one Principal, Junior/Senior Vice Principals, five stage-coordinator
  responsibilities, department heads and the identified administration/support
  functions. NextGen has one Class teacher per Section and no co-Class teachers.
- Another school may use fewer or more leadership levels, different titles,
  different stage/wing coverage or a co-Class-teacher arrangement. Preserve that
  configurability in Rahat's design within applicable requirements.
- Distinguish people, posts, duties, teaching assignments, school authority and
  application access. A title alone does not grant permission.
- Keep basic school authority separate from the detailed procedures planned
  managed agents will coordinate. Do not make a prescribed human approval chain
  the default solution to every school task.

## What the separate session should examine

| Theme | Concrete question to work through in that session |
| --- | --- |
| Configurability | Which school concepts and settings can a school change, at what scope, by whom, during onboarding and later? Include organisation, responsibilities, calendars, subjects, assessments, reports and the agreed operational domains. |
| Adaptability | How can the same product represent different school structures and changes over time while preserving identity, dated assignments, history and applicable rules? Use contrasting schools rather than treating NextGen as the universal model. |
| Adoptability | How can a real school get started from its existing records and practices, understand the configuration, and use Rahat without unnecessary setup burden or having to redesign its organisation? Explore onboarding effort, useful defaults and practical staff/parent use. |

These are discussion topics, not a new approved architecture. The session should
produce concrete choices, examples and implementation priorities grounded in
current code. It should not build a generic workflow engine or reopen settled
school terminology and model decisions without evidence.

## Starting evidence and implementation boundary

Read [AGENTS.md](../AGENTS.md), [school architecture](school-architecture.md),
[the accepted configuration model](school-configuration-model.md),
[the onboarding plan](school-onboarding-plan.md) and
[AI execution rules](ai-execution-rules.md), then inspect the current code.

At the time of this note, the [settings registry](../lib/settings/registry.ts#L30)
contains the Class/Section terminology and pass-percentage keys. The
[admin screen source](../app/[school]/admin/copy.ts#L88) still labels Staff and Who
teaches what as future work. School configuration and dated responsibilities are
therefore a mixture of built foundations and planned capabilities, not a claim
of comprehensive configurability already delivered. Refresh this evidence when
the separate session begins.

The current task remains: agree the complete NextGen brief, then generate the
entire agreed offline fake-data package. Database loading and backend changes
remain separate. Do not make this future product session a prerequisite for
offline generation, and do not start it implicitly while resolving NextGen's
remaining school choices.
