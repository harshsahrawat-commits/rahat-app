# 0007 — School selection via web-address route segment

> **About this copy.** Copied word for word from the old repository on 23
> September 2026 ([the index](README.md) says where from and why). Every claim
> was checked against this repository's code and local database that day. Where
> one no longer holds, a **Today** note follows it; everything without a note
> was found true. The code wins over this note.

- Status: accepted
- Date: 2026-06-27
- Builds on: [0004](0004-four-layer-tenancy-model.md) (tenancy — being extended from teacher-as-tenant to school-as-tenant), [0006](0006-knowledge-base-architecture.md) (the school-as-tenant system of record this selection sits on top of)

> **Today (23 September 2026):** note 0004 is not in this repository.

## Context

In a school-as-tenant world a user can belong to more than one school — most belong to exactly one, but founders and support staff need to move across many. The active school has to be selected *somewhere*. A records system is the wrong place for hidden state: a "current school" stashed in a cookie or session row is invisible, easy to get stale, and is exactly how someone enters a mark or a date of birth against the wrong school without noticing. The choice of where "which school" lives shapes every URL, bookmark, and shared link, so it is costly to reverse once people are deep-linking into records.

## Decision

The active school is a **segment of the web address** — `/[school]/...`. A user who belongs to a single school is sent straight into it after auth, so the common case feels like there was never a choice to make. The school-scoped permission wall (RLS from ADR 0004's school-as-tenant extension) makes a wrong school in the path **return nothing** rather than the wrong tenant's data — the URL can't be forged into a leak. Subdomains (`school.userahat.com`) are a **deferred branding upgrade**, not part of this decision.

> **Today (23 September 2026):**
> - The address holds the school for every **staff** page (`app/[school]/…`).
>   Parents' pages (`/parent`) and `/api` carry no school; a parent's children
>   come from their own confirmed links.
> - After sign-in, `/app` sends a person to their school (`lib/redirects.ts`,
>   `destinationFor`): staff to `/<school>`, the admin to `/<school>/admin`,
>   parents to `/parent`.
> - A school a person does not belong to shows "Page not found"
>   (`app/[school]/layout.tsx`), because the database lets a person read only
>   their own schools. True.
> - But only the layout and the admin's School set-up read the school from the
>   address. Every other staff page and action uses the person's **first** school
>   (`lib/supabase/access.ts`, `currentSchool` and `actorForAction`). For someone
>   in one school that is the same school; for someone in two, pages under the
>   second school's address would show the first school's records. Step 5 of
>   `docs/school-architecture.md` fixes this (#34).
> - Subdomains are still not built.

## Consequences

- **Easier:** the active tenant is explicit, bookmarkable, and shareable; "wrong school" is a visible, self-correcting state rather than hidden mistakes in a records system; multi-school users (founder, support) switch by changing one path segment; the permission wall makes a wrong segment safe by construction.
- **Harder:** every product route carries a `[school]` segment and must resolve and validate it; deep links are tied to a school slug, so slug changes need handling.

> **Today (23 September 2026):** there is no way to switch schools: `/app`
> always opens a person's first school and offers no choice (#34). Nothing
> handles a changed web address either: the School set-up screen cannot change
> it, but a principal or the admin could through a direct request, and old
> bookmarks would then show "Page not found" (#131).
- **Reopen this ADR if:** schools demand their own branded subdomain as a first-class feature (promote the deferred subdomain branch), or per-school custom domains become a sales requirement.
