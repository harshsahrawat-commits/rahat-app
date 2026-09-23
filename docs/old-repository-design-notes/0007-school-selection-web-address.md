# 0007 — School selection via web-address route segment

- Status: accepted
- Date: 2026-06-27
- Builds on: [0004](0004-four-layer-tenancy-model.md) (tenancy — being extended from teacher-as-tenant to school-as-tenant), [0006](0006-knowledge-base-architecture.md) (the school-as-tenant system of record this selection sits on top of)

## Context

In a school-as-tenant world a user can belong to more than one school — most belong to exactly one, but founders and support staff need to move across many. The active school has to be selected *somewhere*. A records system is the wrong place for hidden state: a "current school" stashed in a cookie or session row is invisible, easy to get stale, and is exactly how someone enters a mark or a date of birth against the wrong school without noticing. The choice of where "which school" lives shapes every URL, bookmark, and shared link, so it is costly to reverse once people are deep-linking into records.

## Decision

The active school is a **segment of the web address** — `/[school]/...`. A user who belongs to a single school is sent straight into it after auth, so the common case feels like there was never a choice to make. The school-scoped permission wall (RLS from ADR 0004's school-as-tenant extension) makes a wrong school in the path **return nothing** rather than the wrong tenant's data — the URL can't be forged into a leak. Subdomains (`school.userahat.com`) are a **deferred branding upgrade**, not part of this decision.

## Consequences

- **Easier:** the active tenant is explicit, bookmarkable, and shareable; "wrong school" is a visible, self-correcting state rather than hidden mistakes in a records system; multi-school users (founder, support) switch by changing one path segment; the permission wall makes a wrong segment safe by construction.
- **Harder:** every product route carries a `[school]` segment and must resolve and validate it; deep links are tied to a school slug, so slug changes need handling.
- **Reopen this ADR if:** schools demand their own branded subdomain as a first-class feature (promote the deferred subdomain branch), or per-school custom domains become a sales requirement.
