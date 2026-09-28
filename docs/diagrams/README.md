<!-- Explains the review atlas and its evidence boundary so a visual proposal is never mistaken for a deployed schema. -->
# CBSE foundations architecture atlas

Open [cbse-foundations.html](cbse-foundations.html) in a browser. It is a single
self-contained file: no installation, internet connection or database access is
needed. External source links open only when selected.

The atlas visualises onboarding **item 1**, based on the
[configuration blueprint](../school-configuration-model.md) and
[school architecture](../school-architecture.md). The founder accepted the model
and worked examples on 28 September 2026, recorded in
[issue #166](https://github.com/harshsahrawat-commits/rahat-app/issues/166).

## Views

1. **System flow:** authority, evidence, review, proposed validation/activation,
   existing operation boundaries and outputs.
2. **Rules and choices:** proposed requirement identities, versions, scopes,
   proposals, findings, exceptions and applied-rule evidence.
3. **School database:** existing school structure, plus the planned transition
   from legacy classes to dated Section placements and teaching groups.
4. **Assessment database:** schemes/components, grade/descriptive evidence,
   attendance eligibility and externally issued board results.
5. **Evidence and history:** stored sources, provenance, append-only events,
   submitted evidence versions, report versions and retention obligations.
6. **Five foundations:** requirement, reviewed applicability, school discretion,
   proposed response and source links for F1–F5.
7. **Review cases:** nine fixed acceptance examples, with architecture links.
8. **Sources and reading key:** regulatory references, notation and unresolved
   design boundaries.

Select a diagram node to inspect its attributes, relationships and evidence.
Use the foundation selector to highlight relevant entities. Zoom and scroll for
detail; Fit width does not shrink an entire tall diagram into one screen.
Open full SVG opens a vector copy of the current diagram in a new tab, including
the current highlighting; the browser can save that view.
The entity/relationship index below each diagram provides an alternative to
reading the canvas. Tabs and node inspection also work from the keyboard.

## What the diagram establishes

- **Green:** an existing repository table or capability. Selected columns are
  shown, not an exhaustive schema listing.
- **Amber:** an existing foundation whose target behaviour/relationships change.
  Current and proposed attributes are labelled separately.
- **Purple:** a proposed concept. Fields, cardinalities and table boundaries are
  illustrative design; final migrations and interfaces need separate verification.
- **Blue:** an external authority or human actor. An actor in a diagram is not
  a newly implemented login role.
- Solid edges identify existing foreign keys or current flow, according to the
  view. Dashed edges are proposed links/flows. Dotted edges are references, not
  database foreign keys. Edge labels and the inspector give the specific meaning.

The repository baseline is `308b4d4`. Current `enrollments`, `assessments` and
`attendance` still use the legacy class model. The Section/group/scheme links
shown for those records are proposed. The document provenance and event entity
references are polymorphic references, not foreign keys to every target type.

Every new school-owned relationship must preserve the tenant and relevant session
boundary. Those shared references are not repeated on every edge. Neither the
atlas nor its scripted examples implement CBSE enforcement, grant access, submit
records externally or claim comprehensive compliance. The unresolved secondary
pass-threshold interpretation remains explicit.

The written blueprint remains the authority if visual simplification loses a
qualification. Changes to the blueprint should update this atlas in the same PR.
Product acceptance does not approve the illustrative purple entities as final SQL
tables or claim that the planned controls have been implemented.
