# 0006 — Knowledge base architecture (structure-first system of record + derived knowledge graph)

- Status: accepted — **target architecture, decided 27/06/2026; structure-first record + provenance + append-only events + documents evidence implemented in M2 (29/06/2026); derived graph/vector lens still deferred**
- Date: 2026-06-27
- Builds on: [0003](0003-mumbai-region-and-dpdp-residency.md) (Mumbai region + DPDP residency), [0004](0004-four-layer-tenancy-model.md) → [0010](0010-school-as-tenant.md) (tenancy — extended from teacher-as-tenant to the shipped school-as-tenant model, M1)

> **For future Claude Code sessions — read this first to avoid confusion.**
> This ADR is the canonical answer to "what knowledge-base architecture is Rahat being built on, and why."
> - The **current shipped product** is the **school-as-tenant** model (M1 re-pour applied to prod 2026-06-28; see [ADR 0010](0010-school-as-tenant.md) and `supabase/migrations/*`). **Implementation status (M2, 2026-06-29):** the structure-first core of this ADR is now built and on prod — the durable golden record + provenance columns, the append-only `events` log, and the `documents`/`document_links` evidence layer (PRs #131–#136). The **derived graph/vector/GraphRAG lens remains deferred** — do not assume that layer exists yet.
> - This ADR is the **target** the build is moving toward (the AI-native operating system for Indian schools).
> - Detailed working docs (local, gitignored under `docs-scratch/`, to be promoted to committed ADRs as they land): `docs-scratch/kb-ingestion-architecture-FINAL.md` (the data-model + ingestion spec) and `docs-scratch/rahat-execution-plan.md` (the milestone build plan, M0–M6).
> - The exploratory research drafts at the repo root (`AI-native-ontology.md`, `institutional-memory.md`, `Ideal Data Architecture.md`, `migration-as-a-moat.md`, etc.) were **inputs** to this decision, not the decision. Where they disagree with this ADR (e.g. full event-sourcing + CQRS everywhere, Kafka-as-source-of-truth, a native graph DB as the primary store, bitemporality on everything), **this ADR wins**. They were deliberately scaled down to the pragmatic hybrid below.

## The name

There is no single off-the-shelf name — what we chose is a deliberate blend. The most accurate one-line description:

> **A provenance-first system of record, with a knowledge graph layered on top** (product framing: Rahat's "institutional-memory architecture").

It combines four established patterns:
- **System of record** — one authoritative master copy of the truth (the relational core).
- **Append-only event log** (a light cousin of *event sourcing*) — the un-erasable logbook of every change.
- **Golden record** (from *master data management*) — one permanent, deduplicated profile per student / employee.
- **Knowledge graph + GraphRAG** — the connected record and the grounded "ask Rahat" retrieval layer, built later as a *derived* lens.

Closest real-world analogues, both studied in the research: **Palantir's "Ontology"** (a digital twin of an organisation) and the **electronic health record / FHIR** (a patient's lifelong, exact, auditable file). Mental model: *to a school, Rahat is what a hospital's medical-records system is to a patient — an exact, permanent, provenance-tracked record — with a smart search layer on top.*

## Context

A school's records are official and legally consequential (a date of birth on a CBSE form; a mark on a report card; identity IDs that get frozen at the board). Rahat aims to be a 20-year institutional memory and the system schools run on. That forces a few non-negotiables on the knowledge base: facts must be **exact** (not approximately retrieved), **auditable** (who entered/verified what, when), **never silently overwritten**, **exportable** to government portals in precise shapes, and **trustworthy enough** that a principal will make decisions on them. The choice of knowledge-base shape is expensive to reverse once real children's records live in it, so it is recorded here.

## Decision

Build the knowledge base as a **structure-first system of record**: a relational Postgres core (Supabase) holds the authoritative, exact entities; every fact carries **provenance** (source document, who entered/verified it, confidence); an **append-only event log** preserves all history; **documents** are immutable evidence linked to the fields they justify. A **knowledge-graph + vector/GraphRAG layer is built later as a derived, rebuildable lens** over the unstructured slice (notes, messages, document text) — never the primary store. (We adopt the *idea* of event sourcing as an audit log, but **not** full event-sourcing/CQRS everywhere, and **not** Kafka or a native graph DB as the source of truth.)

## Alternatives considered

| Option | What it is | Strong at | Weak at | Verdict |
|---|---|---|---|---|
| Classic database (today's ERPs) | Store only current values; overwrite on change | Simple, cheap, fast | No history, no provenance, no connected record | Rejected as the *memory* model; kept relational as the *storage* |
| Graph-database-first | The connected web (nodes/edges) is the main store | Relationships, traversal | Exact records, transactions, backups, exports | Rejected as primary; adopted as a *derived* layer |
| Vector-first / pure RAG (the shape of the founder's other, tutoring project) | Chunk everything into text + embeddings, retrieve by similarity | "Ask anything" Q&A | Exact facts, official records, exports — approximate by nature | Rejected as the KB; relocated to the later "ask Rahat" layer |
| RDF / semantic-web triplestore | Everything as formal logic triples (OWL) | Formal precision, standards | Hard to scale, clumsy for time-stamped relations, overkill | Rejected |
| Full event-stream stack (Kafka + data lake + CQRS everywhere) | A firehose of events is the source of truth; rebuild all state from it | Maximum auditability at huge scale | A second full-time engineering job; heavy operational machinery | Idea adopted in light form (events table in Postgres), full stack rejected |
| **Chosen: the hybrid** | Exact relational record + append-only log + provenance, with graph/vector *derived* on top | Exactness **and** history **and** AI — in the right order | Slightly more upfront design than the lazy option | **Accepted** |

## Why this one

Ranked by what matters for a school-records system (vision → UX → trust → memory → AI-native → reliability):

1. **Exactness + trust.** Records must be exactly right, not approximately retrieved — this rules out vector-first and graph-first as the *main* store. We're building hospital records, not a library search.
2. **Never lose history.** The append-only log keeps the prior value of every correction forever — the core institutional-memory promise a classic database can't keep.
3. **Visible trust.** Provenance on every fact powers the winning demo: tap any value → see the scanned document and who approved it. Only structure-first + provenance can do this.
4. **Government exports.** UDISE/CBSE need exact, structured data in precise shapes — clean from relational, painful from a graph or a pile of text.
5. **AI-native, safely.** The derived graph/vector layer still ships ("ask Rahat") — but grounded in the exact, provenance-tracked record, so it cites real sources instead of hallucinating.
6. **Reliability for a 20-year record.** Postgres is the most battle-tested choice for backups, transactions, and point-in-time recovery; graph DBs and event-stream stacks are less operationally mature.
7. **Fits the data's actual shape.** Most school data (students, marks, attendance, IDs) is naturally exact and tabular; only a slice is free-form. Structure-first matches reality; the derived layer handles the unstructured residue.

Building the graph/search as a *derived, rebuildable* layer is the correct engineering, not a shortcut: those layers are views of the master record, so we get them when useful without betting official records on less-mature technology.

One-sentence why: **a school's record must be exact, permanent, provable, and exportable first — and intelligent second — so we built an exact, provenance-tracked record as the foundation and made the AI a trustworthy layer on top, rather than the other way around.**

## Consequences

- **Easier:** point-in-time history and audit; "tap any value, see its source"; clean government exports; grounded (non-hallucinating) AI later; reliable backups/recovery; incremental delivery (graph/vector added without re-architecture).
- **Harder:** more upfront schema and provenance discipline than a naive CRUD app; the school-as-tenant re-pour (extends ADR 0004) is a real, high-stakes migration; the derived graph/vector layer must be kept rebuildable, never treated as source of truth.
- **Reopen this ADR if:** multi-school/district graph analytics or cross-school record portability becomes a core, near-term demand (would pull the derived graph forward); or single-Postgres write/query volume from many schools strains the core (move *projections* off Postgres first, not the system-of-record design); or a regulator mandates cryptographic tamper-proof audit (add hash-chaining over the existing append-only log).
