---
purpose: What Rahat is (one product for many schools) and which layer holds each kind of school difference
read_when: Adding anything that varies by school, or designing an agent, skill or workflow
kind: living
verified: 2026-12-26 at 35c60623
---
# What Rahat is, and where each kind of school difference lives

**Decided by the founder on 29 September 2026** in the dedicated session requested on
28 September (issue [#171](https://github.com/harshsahrawat-commits/rahat-app/issues/171)). This document
answers two questions: what kind of product Rahat is, and how it is layered so that it
adapts to every school without any school adapting to it. It builds on the
[configuration model](school-configuration-model.md) accepted on 28 September and the
[AI execution rules](ai-execution-rules.md); it does not replace either, and it changes no
code, schema or data. Where it says what exists today, it cites the file and line at the
time of writing; check the code before relying on it later.

## 1. The question and the answer

Rahat serves many schools. Each school keeps its own records and runs in its own way, and
the founder's aim is that Rahat fits itself to the school rather than the other way round.
The admin overview already promises this on screen
([copy](../app/[school]/admin/copy.ts#L103)). The founder also has in mind onboarding weeks
in which the Rahat team learns everything about a school, from its records to the reasons
behind its routines, and sets Rahat up for it. That raised the question: is Rahat a
software product, or a customisation service delivered school by school?

**Rahat is one product for many schools, with a hands-on onboarding service.** In business
terms, a multi-tenant B2B SaaS product. The onboarding is a service the Rahat team delivers,
and what it produces is the school's **loadout**: its configuration, its records, its
written procedures and memory, and the modules switched on for it. Never a copy of Rahat of
its own.

**How Rahat charges schools** (decided by Harsh on 5 Dec 2026, audit F-248): per
student per year. A school of 2,000 children at, say, ₹500 a child pays 2,000 times
₹500 a year. The per-student model is settled; the amount is not, and is chosen
after the demo and the launch, once Rahat's infrastructure and AI costs are known
and the NextGen simulation shows how a real school runs. Not built yet: Rahat
records no price and sends no bill.

**One Rahat, many loadouts** (the founder, 28 November 2026). The founder's picture is a
game's loadouts: every loadout starts from the same base gun, and optics, a barrel or a
trigger are added on top. More presets built on the same base give the next player more to
choose from. In Rahat, the base is the one codebase and the one database every school runs
on. A school's loadout is what sits on top of that base:

1. **Configurable settings**, the kind the admin already keeps in School set-up: its words,
   its pass mark, its departments and who is in each, its calendar, and the rest of section 2.
2. **Modules**: a table, a screen, a flow or a whole feature that one school needed and
   Rahat did not have. A module is built into the one codebase like every other feature,
   reviewed and tested the same way. It is switched off for every school by default and
   switched on only for the schools that use it. Once built, it joins Rahat's library of
   modules, so the next school that needs it gets it by switching it on, with nothing new
   to build.

Each school builds the library up. The founder expects that after twenty or thirty schools
nearly every need a new school brings will already be a setting or a module in the library,
so onboarding gets shorter with every school.

The test that separates a product from an agency is *what varies from one school to the
next*. In an agency, code varies per client. In Rahat, only data varies: a school's settings, and which
modules of the one codebase are switched on for it. The founder's
reasoning: schools in India share foundations set by their board, whether CBSE, ICSE or a
state board, and the differences between schools do not need a separate codebase each.

**The boundary rule.** There is one codebase and one database, and no school has code,
schema or a workflow engine of its own: no fork, no branch, no copy, no code path that names
a school. Onboarding produces configuration, records and written procedures, and switches
modules on. When a school needs something Rahat cannot do, that need becomes an explicit
"not done yet" item and a founder decision: build it as a module for this school (in the
one codebase, switched on for this school), build it for every school, or leave it
unsupported (section 11). A module written for one school is still written for any school:
it reads its own settings, never the school's name.

Why this matters in plain words: one deploy reaches every school; a fix is a fix for all of
them, modules included; and onboarding gets cheaper as the intake tooling and the library of
modules grow, instead of costing more with each school. The onboarding weeks are the founder's aspiration for how long it takes
to learn a school well; since 20 November 2026 the capability 6 plan sets two weeks, one
of questions and answers and one that opens with the plan the school's heads agree
([the capability 6 plan](adapting-plan.md), section 1), and the onboarding plan asks that the
effort be measured ([plan](school-onboarding-plan.md#11-run-the-full-nextgen-onboarding-rehearsal-and-verify-delivery)).

## 2. What varies per school, and what never does

| Varies per school | Where it is defined | Today |
| --- | --- | --- |
| Its name, board and UDISE code | [architecture §10](school-architecture.md#10-what-the-admin-controls) | Built; the board is typed text ([details](../app/[school]/admin/settings/details.ts#L8)) that suggests Attendance rules and decides who receives CBSE's circulars, which school has Board registration on Students, and where Rahat asks the families of Classes 9 to 12 from 1 September each year to check their child's details ([architecture §10](school-architecture.md#10-what-the-admin-controls)). Decided by Harsh on 5 Dec 2026 (audit F-158): the board never makes Rahat enforce a rule; it only lets Rahat keep the school aware of that board's rules, regulations and legalities, saying where the school follows them and where it may be deviating. Built for attendance rules: any line saves, and one below the board's is said beside it ([attendance rules](attendance-rules.md)). Not built yet: that awareness beyond CBSE's circulars, attendance rules and the details CBSE registers |
| Its words for Class and Section, and a pass mark | [settings registry](../lib/settings/registry.ts#L30) | Built; School set-up, Admissions, the calendar and Classes say the school's words, and a Section's "How it is doing" pages and a Class's comparison of its Sections in Classes draw its pass mark, none while it is unset ([section analytics](../lib/marks/section-analytics.ts#L1), [class analytics](../lib/marks/class-analytics.ts#L1)). The year is the school's own: each session runs between the dates the admin gives it |
| Its sessions and terms, Classes and Sections, subjects and which Class takes which | [structure migration](../supabase/migrations/20260922180000_school_structure.sql#L1) | Built; the admin writes them through [setup actions](../app/actions/setup-sessions.ts); the marks pages, remarks and Classes read them ([marks](../app/[school]/marks/read.ts)) |
| Its kinds of staff account, designations, responsibilities and teaching groups | [staff kinds](staff-kinds.md); [architecture §7](school-architecture.md#7-four-facts-about-a-teacher) | Built in steps 4a and 4b; the admin keeps them on the Staff and Who teaches what screens. Since step 5a the home page reads a teacher's responsibilities and teaching groups, admissions tell a Section's Class teacher, and the access rule reads responsibilities (#236, #240) |
| Assessment schemes, calendars, houses, fees, transport, report layouts | [configuration catalogue](school-configuration-model.md#5-the-configuration-catalogue) | Calendars and report layouts are built: the school calendar, which the admin keeps in School set-up and can have Rahat read from the year planner ([migration](../supabase/migrations/20261030140000_school_calendar.sql)), and the report card's and the school's documents' layouts ([documents](documents.md), section 3). The admin makes houses, clubs and teams in School set-up ([migration](../supabase/migrations/20261223080000_clubs_houses_and_teams.sql)) and gives the children their houses there, and each has its own page, where the teacher in charge names the captains and chooses a club's or a team's children. Fees are built ([fees](fees.md)). Transport is being built ([transport](transport.md)); assessment schemes are planned |
| The modules switched on for it | section 1, "One Rahat, many loadouts" | Partly built: the library of modules and each school's switches, with their history ([migration](../supabase/migrations/20261128200000_school_modules.sql); A16 of [the capability 6 plan](adapting-plan.md), section 8). The library is empty: no module is built yet, and nothing switches one on until the first module comes with its own migration. Only the Rahat team adds or switches a module |
| Procedures, reasons and reference material | section 3, "School knowledge" | Partly built: the school's skills ([the Rahat bar](rahat-bar.md), section 7), notes for the record on a child or an application ([memory](memory.md)) and the school's documents; the reasons and the informal who-does-what are not |
| Each person's memory and approved skills | section 3, "Personal" | Built: the diary ([memory](memory.md)) and personal skills ([the Rahat bar](rahat-bar.md), section 7) |

| Never per school | Why |
| --- | --- |
| The code, the screens and the checked operations | One product; see the boundary rule. A module is code in that one product, the same for every school that switches it on |
| The permission catalogue every kind of account is built from, with Admin the one kind every school has; the responsibility Rahat understands (Class teacher; the co-class teacher was retired, #198) | [Staff kinds](staff-kinds.md#3-the-permission-catalogue); [architecture §10, "the same in every school"](school-architecture.md#10-what-the-admin-controls) |
| The four attendance marks and what happened to a child's place | Same; the owner's decision on #88 |
| A board's mandatory requirement | A school choice cannot weaken it ([configuration model §3](school-configuration-model.md#3-requirements-choices-and-records)). Decided by Harsh on 5 Dec 2026 (audit F-158): the requirement is the board's, the same for every school that follows that board; Rahat keeps the school aware of it and tells the school where a choice may fall short, never enforcing it. Built for attendance rules: any line saves, and one below the board's is said beside it ([attendance rules](attendance-rules.md)) |

The [never hard-coded table](school-architecture.md#11-never-hard-coded) lists the things
that must not become application-wide constants, and where each lives instead.

## 3. The layers

The configuration model accepted on 28 September names four layers: **applicable
requirement**, **Rahat capability**, **school configuration** and **school record**
([§3](school-configuration-model.md#3-requirements-choices-and-records)). This document
keeps those names and adds four more, because the founder's picture of a school includes
how it operates, how each person works, where the AI runs and what people see. Nothing is
renumbered; the additions sit beside the four.

| Layer | What it holds | Where it lives | Who owns it | Varies by | Today |
| --- | --- | --- | --- | --- | --- |
| **Applicable requirement** | Board, government and school-system rules, each with its authority, version and effective period | Recorded with the feature that enforces it; no central register is decided ([model](school-configuration-model.md#the-minimum-record-for-a-requirement)) | The Rahat team reviews; only the authority issues or exempts | Board, jurisdiction, Class, subject, session | Nothing enforced ([model §4](school-configuration-model.md#4-source-backed-foundations-and-research-limits)) |
| **Rahat capability** | The concepts, screens, checked operations and execution rules. The operations are what a person's agent uses as tools | One codebase | The founder | Never per school; a module in it is switched on per school (section 1, "One Rahat, many loadouts") | The set-up area, records and admissions, notices, marks, remarks, the school calendar and each person's own, memory, habits, documents' core (each person's Workspace, the school's templates and issuing: [documents](documents.md); signing is still in the [documents plan](documents-plan.md)), and the Rahat bar, whose tools are these operations; the model calls are in section 13. The paperwork pipeline and its Tasks queue stay parked (#210) |
| **School configuration** | The school's choices within its capabilities: lists, schemes, calendars, responsibilities, report layouts, branding | Rahat's database; planned lifecycle draft → review when needed → active → superseded or retired ([model §7](school-configuration-model.md#7-changing-a-choice-without-changing-the-past)) | The school's admin, always. At onboarding the Rahat team proposes and applies one plan after the school's heads' go-ahead ([the capability 6 plan](adapting-plan.md)); it never owns | School, session, Class, Section, subject, teaching group | The rows in section 2 |
| **School record** | What happened to named people: admissions, places, attendance, marks, documents, events | Rahat's database, with provenance, an append-only ledger and write-once documents ([database decisions, ADR 0006](database-decisions.md)) | The school's staff, within their access | School | Students, guardians, attendance, marks, remarks, notices, documents; the ledger ([events](../lib/events.ts#L36)) is read back in one place, where Rahat's Undo checks that a register mark it made was not changed since ([migration](../supabase/migrations/20261104210000_take_back_a_fresh_mark.sql)) |
| **School knowledge** (added) | How the school operates: procedures written as skills, the reasons and informal who-does-what as school memory, the school's own documents as evidence and reference | Skills versioned in Rahat, school scope, proposed by an agent or a person and approved by the admin ([agents plan](agents-memory-learning-proactive-plan.md), decided 16 October 2026); shared notes on a child as Rahat records with a copy in product Supermemory, school scope ([memory document](memory.md)); the documents store | Who supplies the content is the school's choice; what is recorded stays under the admin | School | Partly built: the school's skills, kept by a member of staff and approved by the admin ([the Rahat bar](rahat-bar.md), section 7); the notes for the record, with their copy in Supermemory ([memory document](memory.md), section 10); the documents store. School memory of the reasons and the informal who-does-what is not built |
| **Personal** (added) | One person's memory, preferences and approved personal skills; the record of how they use Rahat and the arrangement of their own screens ([habits](habits.md), agreed 20 October 2026, built 1 November 2026), which live in Rahat's database only, with no copy in Supermemory (the owner, 20 October 2026) | Rahat's database as the record, one scope per school–person. Only the person's diary (`personal_memory`) has a full copy in product Supermemory ([memory document](memory.md), decided 15 October 2026); the record of how they use Rahat and the arrangement of their screens are never copied there ([habits](habits.md)); the person's agent writes marked entries into the same diary and has no memory of its own; personal skills versioned in Rahat, proposed by the agent and approved by the person ([agents plan](agents-memory-learning-proactive-plan.md), decided 16 October 2026) | The person | Person | Built: the diary ([memory document](memory.md)), the record of how each person uses Rahat and the arrangement of their screens ([habits](habits.md)), and personal skills ([the Rahat bar](rahat-bar.md), section 7) |
| **Execution** (added) | Direct model calls, and Rahat's own agent loop, whose working state is the agent log and the saved tasks; a hosted provider runs a job only when it needs a hosted sandbox Rahat cannot supply (the owner, 16 October 2026, [rules](ai-execution-rules.md#decisions-and-implementation-status)) | Rahat's loop, behind its own socket; the model vendors supply only the model, and nothing durable lives with a vendor ([rules](ai-execution-rules.md#define-capabilities-without-rebuilding-the-runtime)) | Rahat chooses the vendor, model, tools and instructions | Not per school | Both: the direct calls in section 13, and Rahat's own loop (`lib/agent/loop.ts`) behind its socket (`lib/agent/socket.ts`), which runs the Rahat bar with Claude leading and OpenAI's model as the backup ([the Rahat bar](rahat-bar.md)) |
| **Experience** (added) | The web app: what each person sees and does | One codebase; views follow the permissions of each person's kind, their abilities and their responsibilities, as the database answers them ([#64](https://github.com/harshsahrawat-commits/rahat-app/issues/64), [staff kinds](staff-kinds.md#6-enforcement)) | The founder | Not per school; personalised by the layers above (section 8) | The staff, admin and parent screens; web first |

Two rules hold the layers together:

- **One operation, several doors.** The admin's screen, the onboarding importer and a
  person's agent all reach a school through the same checked, school-scoped operation. None
  of them gets raw database authority ([plan item 9](school-onboarding-plan.md#9-review-reconcile-and-apply-the-onboarding-proposal)).
  Today there are two doors, and they share the operation: the screens, and a person's
  agent, the Rahat bar, which carries out an approved card by calling the same server
  action the screen calls, under the person's own sign-in
  ([carry-out](../lib/agent/changes/carry-out.ts#L1)). The Rahat team's importer (`school:import`, `scripts/school-import/`) is built; the onboarding access that lets an agent propose configuration is not.
- **Memory never replaces a record.** Current marks, assignments and authority come from
  the school record and configuration; a remembered statement does not decide them
  ([rules](ai-execution-rules.md#memory-and-improvement)).

## 4. Where "how the school operates" goes

The founder's own analogy: the codebase is the source of truth for what exists, and the
`taskorbit_rahat` memory space holds the reasons and decisions behind it. For a school the
same split is the school record (what exists, exactly) and school knowledge (the why). But
"how the school operates" is not one thing. Each kind of answer a school gives during
onboarding has its own home, and the onboarding plan already requires them to be told
apart ([plan item 3](school-onboarding-plan.md#3-design-the-onboarding-brief-and-interview-method)).

| What the school tells us | Where it goes | Example |
| --- | --- | --- |
| Official policy from a board or authority | Applicable requirement, then the school's configuration within it | 75% attendance for board eligibility in the stated year |
| A structural choice Rahat has a capability for | School configuration | Four houses and their colours; the PTM calendar; who is Class teacher of 8-B from 1 November |
| A practice or routine | School knowledge: a school skill, with the reasons in school memory | "Report cards go to the stage coordinator before the Principal"; "who to call when the bus is late" |
| Something that happened | School record | "The bus was late on 3 September"; a child's marks in the second test |
| One person's preference | Personal | "I like remarks in three sentences" |
| A proposed change | A proposal in the configuration lifecycle, reviewed before it is active | "From next session, two terms instead of three" |
| Something we could not resolve | An open item; nothing activated ([model](school-configuration-model.md#which-rule-wins)) | Two circulars disagree; a source is unreadable |
| Something the school does not use | A deliberate "unused" choice, not a gap ([model §5](school-configuration-model.md#shared-rules-across-the-catalogue)) | No transport; no houses |
| Something Rahat cannot do | The unsupported route (section 11) | Automatic bus-route optimisation |

An unfamiliar name or value is never "unsupported": a house called Vikrant, a designation
called Coordinator or a test called PT-3 are configuration
([plan item 1](school-onboarding-plan.md#1-define-rahats-reusable-configuration-model)).

## 5. Who may touch each layer

| Who | Today | Planned |
| --- | --- | --- |
| The Rahat team | Creates a school and its first admin by hand; only the Rahat team can remove a school's last admin, and only on the database under the production rules in `CLAUDE.md` ([architecture](school-architecture.md#protecting-the-admin-account)) | The `school:create` command is built (`package.json`); a school-scoped onboarding access for proposing configuration, kept distinct from the admin account and from employee and parent access ([plan item 3](school-onboarding-plan.md#3-design-the-onboarding-brief-and-interview-method)) |
| The school's admin | Sets up sessions, terms, Classes, Sections, subjects and settings; adds, changes and removes staff and can sign them out of every device; hands another admin account on to the next person, as the principal does ([architecture](school-architecture.md#protecting-the-admin-account)); keeps the school's kinds of account (Rahat proposes a new kind's permissions, the admin approves), designations and responsibilities, including Class teachers; makes teaching groups and says who teaches what; makes and removes admins; keeps the school calendar and the documents' layouts and letterhead; approves or declines a skill proposed for the school, and alone changes or stops the school's skills ([the Rahat bar](rahat-bar.md), section 7). Decided by Harsh on 5 Dec 2026 (audit F-039): the admin is an account of its own with its own sign-in, not a person; when the person using it leaves, the account stays and is handed to the next person the school names, and nothing stops that person leaving. The hand-over is built and not shown to schools until the leave balance counts from it ([leaving](leaving.md), "When the admin account is handed on") | After go-live, approves Rahat's small set-up changes in one tap; during onboarding the school's heads give one go-ahead on the whole plan, with no approvals piece by piece ([the capability 6 plan](adapting-plan.md)); manages every configuration row in the catalogue |
| Staff | Enter and see records within their kind's permissions and reach, their abilities and their responsibilities (#64; [staff kinds](staff-kinds.md#6-enforcement)); since the access rule's tidy-up, admitting and placing children follow the same rule (`pupils.admit`, `pupils.place`), and the hidden primary/secondary split was retired on 4 October 2026 ([architecture §14](school-architecture.md#14-the-internal-division)); each approves their own personal skills | None now: asking a colleague through Rahat is built ([requests](communication.md)) |
| Parents | Read what the school has shared about their child (details, attendance, results, remarks and documents), the notices sent to them and the school's and their family's calendars; keep their own diary; confirm pending details; ask Rahat about their own children ([the Rahat bar](rahat-bar.md)) | Correct their child's details ([#112](https://github.com/harshsahrawat-commits/rahat-app/issues/112)) |
| A person's agent | The Rahat bar: reads what the person can read and proposes every change to a record on a card the person taps; what changes no record (a one-off reminder, a document in the person's own Workspace, a layout's draft) it does at once, with Undo for 30 minutes. All of it through the checked operations, as that person, with that person's current access ([the Rahat bar](rahat-bar.md)). Never raw database authority | Voice ([the Rahat bar](rahat-bar.md), section 10); carrying a request to a colleague is built ([requests](communication.md)) |

None of this adds a permission to the app. Access decisions stay with #64 and the
architecture document.

## 6. The four flows

**Onboarding.** The school supplies its documents and explains itself in ordinary English
(Rahat is English only, the founder's decision of 12 October 2026). The founder (or someone
he later hires for the Rahat team) asks in person, and Rahat asks by email, in its own name,
with every question approved by the Rahat team first (Harsh, 5 December 2026, audit F-146);
the people asked are chosen by the Rahat team and the school's decision makers together, the
team naming roles it must hear from and the school naming the rest (Harsh, 5 December 2026,
audit F-247); there is still no live voice or chat interviewer (the founder,
20 November 2026, in place of "People ask the questions" of 29 September;
[the capability 6 plan](adapting-plan.md), section 3). Direct model calls read
documents and organise bounded answers into proposals with their source
([plan item 8](school-onboarding-plan.md#8-add-natural-language-and-interview-intake)). A
Rahat team member checks what was read; the school's heads see one final plan at the start
of the second week, which the founder or someone on the Rahat team checks first, for every
school (Harsh, 5 December 2026, audit F-147), and Rahat is customised only after
their go-ahead (20 November 2026, in place of the admin activating each proposal);
records are committed through the same operations the screens use. A managed agent runs
the onboarding case only if the case shows the need for multi-step follow-up, waiting and
resumption ([plan item 10](school-onboarding-plan.md#10-connect-persistent-knowledge-and-selective-ai-assistance)).
This is the founder's decision of 29 September: **the agent proposes; people activate.**
It still holds: since 20 November 2026 the activation during onboarding is one go-ahead on
one plan, and after go-live a small set-up change is the admin's tap.

**Daily use.** A person's agent is one agent definition plus this person's current
authority, this school's configuration, records and skills, and this person's memory
([rules](ai-execution-rules.md#personal-agents-skills-and-specialists)). Its tools are the
capability layer's operations. Two people in the same school share the definition and
nothing else.

**Learning.** A correction becomes memory. When Rahat notices a person repeating the same
steps, it proposes a skill: a written, versioned procedure the agent will follow with
Rahat's operations. It runs only after that person says yes. A skill useful to the whole
school is promoted by the admin, with versions kept and rollback possible
([rules](ai-execution-rules.md#memory-and-improvement)). This is the founder's decision of
29 September: **a workflow is a skill the person approves.** No workflow engine is built.

**Product growth.** An unsupported need goes to the founder. If the answer is yes, the
capability is built once, in the one codebase, through GitHub Flow, as a module switched on for
the school that asked or as a feature for every school; the school then configures it. If the
answer is no, the item stays visibly unsupported.

## 7. How a person's agent adapts to a school

The founder raised the case on 29 September: a parent-teacher meeting at one school means
the teacher walks the parent through a results analysis; at another it means a talk about
overall performance and behaviour in class. If the agent's behaviour for "prepare for a
parent-teacher meeting" is written into code, every school's variation becomes another
branch. A tool server generated per school would not solve this either: generated code is
still code, and both schools need the same operations. What differs is the script. So the
agent adapts through data, in three parts.

| Part | Same for every school? | What it is |
| --- | --- | --- |
| **The tools** | Yes | Rahat's checked operations (read a child's marks, attendance and remarks; draft a summary; record a meeting outcome), exposed to the agent as tools. Whether through the managed provider's tool definitions or an MCP server is a secondary choice; the [AI execution rules](ai-execution-rules.md#define-capabilities-without-rebuilding-the-runtime) allow either. Never a tool server per school |
| **What the agent is told about this school** | No: data | A "this school" description the agent reads before acting: its words, its Classes and Sections, its houses, its assessment scheme, its PTM calendar, which capabilities it uses and which it has marked unused. Tool descriptions are rendered in the school's words, so a school that says Grade gets tools that say Grade |
| **The procedure** | No: a school skill | A written, versioned procedure for this task at this school (section 3, "School knowledge"). The agent loads the skill that applies, then uses the same tools. "How we run a PTM" at the first school says: pull the results analysis, attendance and this term's remarks, prepare a one-page brief, record what was agreed. At the second it says: overall performance plus classroom behaviour, no analysis |

A personal skill (section 6, "Learning") has the same shape at person scope. A skill that
names a capability Rahat lacks becomes an unsupported item (section 11), not a broken
skill. The one case where something school-specific sits outside Rahat is a system the
school already uses, such as an existing fee or attendance system: connecting to it is a
configured connection, which may well be that vendor's own MCP server. It is still not
generated code.

The first agent work, the Rahat bar, settled part of what this section left open
([the Rahat bar](rahat-bar.md), sections 4 and 7): its tools are fine operations, one for
each read or change a screen makes (`lib/agent/tools/`), with no composite tool; a skill
is a set of versioned rows, and a school's skill, kept by a member of staff, is in use only
once the admin approves it; and a run finds a skill by its whole name in the question.
Still open: how a skill is drafted from the onboarding interview; how the agent finds the
skill that applies beyond its name (a small index per school of skill, when it applies and
who may use it); and a test of one tool set with two PTM skills against the contrasting
schools in section 12.

### Where JEV fits

JEV is TypeSafe's "System One" model, checked on 29 September 2026. It does not write text
or run an agent. It takes a text state of up to 32k tokens and typed questions, and returns
a **choice** from a fixed list with per-option probabilities, a **score** on a rubric the
caller defines, or a 0–1 truth estimate for a statement, each with a confidence derived
from how spread the probabilities are. Text only; English strongest; the vendor claims
70–500 ms end to end and prices input at $0.042 per million tokens with free output, and
says to decompose a decision into atomic questions and combine them in code
([introduction](https://docs.typesafe.ai/introduction), [models](https://docs.typesafe.ai/models),
[confidence](https://docs.typesafe.ai/confidence), [boundaries](https://docs.typesafe.ai/introduction/coding-agents),
[launch post](https://typesafe.ai/blog/introducing-system-one-models-and-jev)). The vendor's
speed and accuracy figures are its own; Rahat measures its own.

The founder's rule: **use JEV only where a bounded judgement with a small answer space is
measurably better than the simpler baseline**, whether faster, cheaper or more accurate,
and never everywhere by default. The baseline is ordinary code where a rule is exact, or
the direct model call Rahat already makes. Candidates worth measuring, in this order:

1. Routing a parent's or teacher's free-text request to a fixed destination (attendance
   question, document request, needs a person, unclear), before an agent or a screen acts.
2. Choosing which school skill applies to a request, from that school's small skill index.
3. Sorting a document exception into a known review category for the Tasks queue (when the
   paperwork pipeline returns; it was parked on 2 October 2026, #210).

Not candidates: writing or checking remarks (a remark stays in the teacher's own words, the
owner, 30 October 2026; Harsh, 5 December 2026, audit F-074: no AI writes a remark, and Rahat
may only tidy its grammar and language, keeping her meaning), reading forms (images need the existing extraction first),
anything with an exact rule such as an attendance percentage, and anything already
deterministic. Each trial runs beside the baseline on Rahat's own examples, in English,
with confidence thresholds set from the consequences of a wrong
answer, as [onboarding plan item 10](school-onboarding-plan.md#10-connect-persistent-knowledge-and-selective-ai-assistance)
already requires. Adopt only where the measurement shows a gain.

**One decision taken without a trial first** (the owner, 25 October 2026, in the
[build plan](build-plan.md), decision 6a): how urgent a notice or a waiting item is
(Urgent, Due soon, or For information) is decided with JEV from the start. As built
and kept by Harsh on 5 December 2026 (audit F-136), JEV answers four yes-or-no
questions about the notice's words and plain code turns the answers, the deadline
and the sender's own "Urgent" tick into the level (below); the first design had JEV
pick the level itself from the notice's summary, its sender, its date and deadline
and the tick. An answer JEV leaves unsettled counts as no, so the notice lands
quieter, as far as For information, unless the sender's tick settles it, and a
deadline or a reply asked for always keeps it in "Waiting for you" ([build
plan](build-plan.md), decision 6a); each notice is scored once, when it is sent,
never once per parent. The owner chose it over
plain rules because rules could not weigh what a notice says. JEV's documentation
read that day: version 1.14 from 14 October 2026, 64k tokens a request, "English
is the primary training language and where accuracy is currently best", Hindi
not mentioned; a DigitalOcean article on JEV notes it "can still be
confidently wrong". So group 1's notices measure it, and report how often it
falls back, before they ship. Notices are written in English, Rahat's one
language, so JEV is measured on English notices only (the owner, 29 October
2026).
The adapter is `lib/jev/system-one.ts`. Built on 9 November 2026 in the shape
TypeSafe's skill asks for (judgements from JEV, the decision in code): JEV is
asked four yes-or-no questions (Nouls) about the notice's words, who sent it
and who it goes to, in one request, and a truth table in code turns the
answers, the deadline counted to the next school day, "Ask for a reply" and the
sender's Urgent tick into the level. An answer between 0.3 and 0.7 is
unsettled and counts as no, so the notice falls back towards For information
unless the tick settles it, and the notice records that it fell back; JEV's
confidence is kept for the record and is never the gate. The questions, the
two thresholds and the rule that the sender's own choices decide without a
key or when JEV cannot answer are in `lib/notices/level.ts`; the level is
recorded once, while the sender waits on Send (`lib/notices/settle.ts`,
through `set_notice_level()`). The bank of thirty notices, each labelled with
its reason, and twelve more held out, is `lib/notices/level-bank.ts`, and
`npm run test:jev` reports, for each bank, every question's answers, the
level, the misses and the sender's own choices beside them. Its run of 9
November 2026, answered by `jev-1.14.0` (now pinned in `lib/ai-models.ts`) for
about a quarter of a US cent: 40 of the 42 notices right (29 of 30 and 11 of
the 12 held out), every urgent one among them, against 24 by the sender's own
choices alone; both misses made Urgent a notice about health that could wait.
The second caller, Rahat picking up a promise from a saved note, asks
several Nouls about one note in one request (`jevAsker`), while code reads
the dates: its questions and truth table are `lib/memory/promise-reader.ts`,
its labelled notes `lib/memory/promise-bank.ts` (forty-two, then twice
twenty held out), and `npm run test:jev:promises` measures it two ways (the
note alone, and with the writer's post beside it).

## 8. Personalised without per-school code

"Rahat fits itself to your school" means, concretely:

- the school's own words, so a school that says Grade sees Grade everywhere the words are
  wired ([terms](../lib/terms.ts#L1));
- the school's own lists and names: its Classes, Sections, subjects, and later houses,
  designations and tests;
- its report layouts and branding, as configuration (section 9);
- screens that follow the person's account kind, and later their responsibilities, with a
  home page that says "Class teacher of 8-B" ([architecture step 5](school-architecture.md#what-each-remaining-step-must-also-do));
- a few fixed places on each person's own screens that learn that person's habits
  (Quick links, Recent, remembered choices, the class chooser by the day and the order of
  work due the same day), every change explained in one line and undone in one tap, decided
  by counting rules and no model ([habits](habits.md), agreed 20 October 2026, built
  1 November 2026);
- a personal agent, [the Rahat bar](rahat-bar.md), that works with this person's own access,
  writes to their diary on a card they approve and follows the skills they keep.

- the modules switched on for this school (section 1), each built into the one codebase.

It does not mean per-school copies, code paths that name a school, or workflows of one
school's own. If two schools look different in Rahat, it is because their data differs or
because one has switched on a module the other has not.

## 9. Templates, documents and branding: three homes

Three homes hold a school's layouts and documents; documents inside Rahat (capability 5,
agreed 21 October 2026, its core built 1 to 3 November 2026: [documents](documents.md)) add a
fourth, a person's working files, in the last row.

| Kind | Home | Notes |
| --- | --- | --- |
| Output layouts: report cards, certificates, letterheads, the logo and name shown to parents | School configuration | Built as `document_layouts` (each version a draft, in use or retired, put in use by the admin) and `document_settings` (the letterhead, logos, font and number prefix), set in School set-up › Documents ([documents](documents.md), section 3); the catalogue's "School identity" row carries branding and layouts |
| Issued outputs: a report card that was given out, a transfer certificate | School record | Write-once documents; a correction is a new issued version, never a silent rewrite ([model §7](school-configuration-model.md#7-changing-a-choice-without-changing-the-past)) |
| The school's own input formats: its almanac, admission form, fee circular | Evidence in the documents store | They yield only supported configuration and records; everything else stays available for review and reference ([plan item 7](school-onboarding-plan.md#7-generalise-source-intake-and-document-reading)) |
| A person's working files: drafts, working templates, files shared with them by name | The person's Workspace | Nobody's record until issued: issuing turns one into the second row's record, and a received file filed on a child becomes the third row's evidence. Files belong to the school, not the person. A leaver's working files pass, the day after her last day, to the colleague the admin chose, else the next holder of her Class teacher post, else the admin ([leaving](leaving.md)); the admin can also hand them to current staff ([documents](documents.md), section 2). Decided by Harsh on 5 Dec 2026 (audit F-068): they go to whoever takes on her responsibilities; while those are shared out, each colleague receives the files of the responsibility they take, and once a final replacement joins, the whole set passes to them. Built since (migration `20261213110000`, [leaving-plan](leaving-plan.md), Part 11): Rahat sorts each file under one of her parts, the files pass with each part to whoever takes it, and move again whenever that part moves, so a final replacement receives the files of every part they take |

A shared Templates section the founder envisions (staff upload formats, the agent uses them)
is the first row for the school's official layouts, which the admin activates: uploaded formats
are configuration and the outputs made from them are records. The working templates a person
makes for their own instructions live in the fourth row ([documents plan](documents-plan.md),
decision 7).

## 10. Memory tenancy: what must always hold

Product memory is built ([memory document](memory.md)): each person's diary and the notes
for the record are rows in Rahat's database, copied to product Supermemory after each save
(Rahat's clock sends any copy still owed), one namespace for each school–person diary and
one for each school's shared notes, both named on the server from the row
([copy](../lib/memory/copy.mjs#L96)). These hold, whatever the provider:

- Every memory item carries a school scope or a school–person scope. There is no
  Rahat-wide personal memory.
- Nothing is retrieved across schools. A person who belongs to two schools
  ([#34](https://github.com/harshsahrawat-commits/rahat-app/issues/34)) has two separate
  school–person scopes; school memory does not travel with them.
- Rahat-wide lessons carry no school's private records and never turn one person's
  preference into a shared rule ([rules](ai-execution-rules.md#memory-and-improvement)).
- A remembered statement never replaces a record and never decides access.
- The product's memory is separate from the developer memory the coding agents use
  (`CLAUDE.md`, "Production tools and memory").
- The scopes are derived on the server from the signed-in person, never sent by the browser
  ([plan item 10](school-onboarding-plan.md#10-connect-persistent-knowledge-and-selective-ai-assistance)).

## 11. The unsupported route

1. Record the request as the school stated it, without pretending Rahat does it. A register
   may show a record kept elsewhere, clearly marked as not managed by Rahat
   ([model](school-configuration-model.md#the-five-cbse-foundations)).
2. Check it is not simply an unfamiliar name or value; those are configuration (section 4).
3. Check the library first: what Rahat already has (the code, the code graph, the shared
   development memory and the product map) may already do it, as a setting or a module
   another school switched on (the founder, 28 November 2026). If it does, it is set-up,
   not a gap.
4. Open a GitHub issue for it, linked to the vision inventory
   ([#157](https://github.com/harshsahrawat-commits/rahat-app/issues/157)), written for the
   founder: what it is, who it affects, the proposed capability.
5. The founder decides: build it as a module for this school, switched on for it; build it
   for every school; or leave it unsupported (the founder, 28 November 2026, in place of
   "every school or unsupported"). Whatever is built is built once, in the one codebase.
6. Until then the school works around it, and Rahat's screens say so where it matters.

## 12. Five contrasting schools

Each example uses only facts already in the repository's documents, and shows which layer
absorbs the difference. NextGen is one reference configuration, not the product.

| School | The difference | The layer that absorbs it |
| --- | --- | --- |
| A small CBSE school with one unnamed Section per Class, no houses, no transport, and a lower-Class rubric of Beginning / Developing / Secure ([model §8](school-configuration-model.md#8-worked-configurations)) | Fewer things, and descriptive assessment | Unnamed Sections: configuration, built ([architecture](school-architecture.md#sections)). Houses and transport: configuration marked unused, no dummy rows. The rubric: a planned descriptive-assessment capability, then this school's own scheme. No code |
| A Kendriya Vidyalaya, such as the two KV examples in the model | KVS instructions on top of CBSE; PRT, TGT and PGT posts; its own four houses; Shift I; holistic progress cards for the youngest Classes | KVS is a separate authority in the applicable-requirement layer, never applied to an independent school. Designations and the house list: configuration ([architecture §11](school-architecture.md#11-never-hard-coded)). The shift: a label until shifts are designed, or a separate school if it is run as one. Progress cards: the descriptive capability plus a scheme configured only once the KVS rubric is obtained |
| DAV Public School, Ara, which names a Class teacher and a co-class teacher for every Section ([staff note](nextgen-staff-and-authority.md#what-established-schools-publish)) | Two people responsible for one Section; one person main for one Section and supporting for another | The Class teacher is a built-in responsibility, one per Section at a time; Rahat has no co-class teacher (the owner, 1 and 3 October 2026; #198), so the supporting role has no built-in place. A school that really runs two equal Class teachers asks the Rahat team, which builds it as a module switched on for that school (Harsh, 5 December 2026, audit F-127) ([architecture §7](school-architecture.md#7-four-facts-about-a-teacher)); the dated assignments are configuration; how the two share the work is school knowledge; what each may see is the access rule (#64) |
| A school that takes attendance every period | One mark per period per teaching group instead of one per day | Unsupported today: attendance is one mark per child per day; since step 5a each mark has a `slot` column that is `'day'` for now ([architecture](school-architecture.md#9-records-attendance-tests-and-marks)). A founder decision, then the school's period pattern is configuration and the marks are records. Its own marks such as "late" are planned per-school rows; the four basic marks stay the same everywhere |
| Fabtech Public School, Sangola, run by a society, with Green, Red, Blue and Yellow houses, beside NextGen, private, in Delhi, with Udaigiri, Nilgiri, Himgiri and Vikrant ([model §8](school-configuration-model.md#8-worked-configurations)) | "Public" in the name; different house lists | The managing body is recorded configuration and decides which requirements apply; nothing is inferred from the name. Both house lists use one houses capability |

## 13. What exists today, and what this document does not decide

Multi-tenancy is built: every table is walled off per school by row-level security, the
admin is its own account kind ([migration](../supabase/migrations/20260922120000_admin_account.sql#L1)),
and School set-up exists for sessions, terms, Classes, Sections, subjects, settings, staff
(kinds of account, designations, responsibilities and Class teachers) and who teaches what,
written only by the admin. A school's own rows in the `vocab` table have held its
responsibilities since step 4b; nothing else uses them
([migration](../supabase/migrations/20260627120001_school_tenant_tables.sql#L54)). Feature
flags are one environment variable for every school at once ([flags](../lib/feature-flags.ts#L18)).
Designations are kept in School set-up and decide nothing elsewhere: they are only shown, on
the staff home page, in the list of staff joining and leaving, and to Rahat. Responsibilities
and teaching groups are read outside it since step 5a and the access rule, by the staff home
page ([home](../app/[school]/page.tsx#L121)), by admissions telling a Section's Class teacher
and by the database's reach functions (section 2); no school type or assessment scheme is
stored.

The AI in the product today is a few bounded calls and one agent. Each bounded call's answer
is checked against a schema and is a proposal a person reviews: the permissions
Rahat proposes for a school's new kind of staff account
([action](../app/actions/setup-kinds.ts#L145)); the days Rahat reads from a school's uploaded
year planner on School set-up's Calendar page, which code checks and the admin reviews before
any is saved ([action](../app/actions/setup-calendar.ts#L295)); and, on School set-up's
Documents pages, the school's own report card or another of its documents rebuilt as a draft
layout, and its letterhead read, each checked by the admin before use
([actions](../app/actions/setup-examples.ts#L186); [documents](documents.md)); and the plan
for a teacher's long leave, which the person who arranges substitutions applies or not
([leave](leave.md#the-plan-for-a-long-leave)). After a member of staff saves a note, TypeSafe's JEV is asked once whether it holds a dated promise of the
writer's, while code reads the dates ([memory](memory.md), section 4); and as a notice is
sent, JEV answers four questions about its words, from which code sets how urgent it is
(section 7). The agent is [the Rahat bar](rahat-bar.md), for staff and parents, on Rahat's
own loop and tools (`lib/agent/`): every question goes to Claude Sonnet 5.5, with no backup
from another vendor (Anthropic's models alone, the owner, 10 November 2026). Roster parsing and the parent-remark draft
left with the old class pages in step 5a, and the drafter's code was retired on 30 October
2026, when the owner decided that no AI writes a remark. Reading identity forms (with Google Document AI for
OCR, #185), a blind second reading of doubtful crops, a fidelity check after commit and the
Tasks queue left with the paperwork pipeline, parked on 2 October 2026 (#210); its code is kept
at the git tag `ingestion-pipeline-parked`.

Built since this document was written: the agent for every user, as
[the Rahat bar](rahat-bar.md) (planned 16 October 2026), with its tools; product memory, as
[memory](memory.md) (section 10); an interface that learns each person's habits, as
[habits](habits.md) (planned 20 October 2026); the core of documents worked on inside Rahat
(each person's Workspace, the school's templates and issuing: [documents](documents.md)), and
its signing (planned 21 October 2026, built 11 to 13 November 2026, the same document); Rahat's
clock, a background job that runs every hour for memory's copies, habits' nightly summary,
the Workspace's 30 days and Rahat's own records, and every five minutes for the scheduled
tasks of a person who has let Rahat work while they are away
([operations](operations.md#rahats-clock)); and people reaching each other through Rahat, as
[requests](communication.md) (planned 19 October 2026, built 9 to 11 November 2026); and
speaking into the Rahat bar, shown only where Rahat's speech key is set, so not yet on
production ([voice](voice.md); Harsh, 5 December 2026, audit F-293), with the question about a name
Rahat could not place built and switched off (22 December 2026, the same document). Every "planned" item in this document is design,
not delivery; the inventory of the wider vision is
[#157](https://github.com/harshsahrawat-commits/rahat-app/issues/157).

This document does not decide: who may see what about a student (#64, now
[staff kinds](staff-kinds.md#6-enforcement)); the order of the remaining architecture steps
([architecture §13](school-architecture.md#13-built-now-and-later)); the bar's models
([the Rahat bar](rahat-bar.md), decision 14), a managed provider for a later background job
or the specialist roster ([rules](ai-execution-rules.md#decisions-and-implementation-status));
how memory's copies are named ([memory](memory.md)); or any production operation. The applicable-requirement layer is
not a compliance service and passing a check is never a claim of compliance
([model](school-configuration-model.md#school-choices-and-rahats-response)).

### Later work: one address per school, and one app

Recorded here so later work starts from the founder's picture (28 November 2026). Neither
is built yet, and nothing above depends on them.

- **On the web**, each school gets its own address, a subdomain with its name
  (for example `nextgen.userahat.com`), served by the same deployment from the same
  codebase and database. Today a school's pages sit under its slug at `app.userahat.com/<school>`.
- **On phones**, one Rahat app in each store, never one app per school. The person signs in
  once and Rahat sends them to their own school; only someone who belongs to two schools
  picks one (decided by Harsh on 5 Dec 2026, audit F-101, in place of a common sign-in page
  where everyone chooses their school). Not built yet.

## 14. Decisions recorded (29 September 2026, and decision 6 on 28 November 2026)

1. **Boundary.** Rahat is one product for many schools; only data differs per school (decision 6
   adds the modules a school switches on). In the
   founder's words: all schools in India have foundations which are common with each other,
   since the education board sets those foundations; the differences between schools do not
   require an entire separate codebase for each school.
2. **Onboarding.** The onboarding agent proposes; people activate. The Rahat team checks
   what was read, the school's heads give one go-ahead on one final plan (the founder,
   20 November 2026, in place of the admin activating each proposal), and every write goes
   through the same checked operations as the admin screens.
3. **Workflows.** A workflow is a skill the person approves before it runs; school-wide
   promotion needs the admin; no workflow engine is built.
4. **The agent adapts through data.** One tool surface for every school, a description of
   this school read at run time, and the school's skills for procedures; no tool server
   generated per school. JEV is used only where a bounded judgement measurably beats the
   simpler baseline (section 7).
5. **Sources.** The document draws on the #157 audit, the `taskorbit_rahat` product-vision
   space (read with the founder's permission in this session) and the shared development
   memory container. The vision space lags the newest work; the repository wins where they
   disagree.

6. **One Rahat, many loadouts** (the founder, 28 November 2026, changing decision 1). A
   school's loadout is its settings plus the modules switched on for it. A module is built
   into the one codebase, switched off by default, switched on per school, and joins the
   library for every later school. Code still never varies per school as a copy or a code
   path that names a school (section 1).

School-architecture step 4 (staff, designations, dated responsibilities and teaching groups)
was finished on 30 September 2026, in steps 4a and 4b, and step 5a, the records schema, on
1 October 2026 (PR #195). Step 5b, the rebuilt screens, phase 6 of the
[pre-load sequence](school-onboarding-plan.md#the-sequence-before-loading-agreed-29-september-2026),
has been built page by page since ([architecture §13](school-architecture.md#13-built-now-and-later)),
and what comes next is in the [build plan](build-plan.md).
