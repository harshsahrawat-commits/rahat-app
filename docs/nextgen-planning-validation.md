<!-- Reproduced by scripts/nextgen/validate_brief.py; planning checks, not package validation. -->
# NextGen brief: planning validation

Candidate: `nextgen-brief-v1-candidate-2026-09-29`. Whole-brief approval is pending.
Input SHA-256: `82162d2714129a28faee4d1e7e98be02b712d84397d8cdf059cb14597954a00d`.

Run `python3 scripts/nextgen/validate_brief.py --write` to reproduce this report.
No pupil identities, school records, database connections or package artifacts are created.

## Calendar arithmetic

Government-office holiday dates are borrowed school choices. Vacations and the agreed
weekly pattern are applied as sets, so overlapping closures are counted once.
The final timetable must separately exclude its actual non-instructional minutes.

| Session | Balvatika days | I–XII ordinary calendar days | I–VIII instructional hours after 80-hour reserve |
| --- | ---: | ---: | ---: |
| 2021–22 | 207 | 229 | 1,141.33 |
| 2022–23 | 209 | 233 | 1,162.67 |
| 2023–24 | 208 | 232 | 1,157.33 |
| 2024–25 | 210 | 232 | 1,157.33 |
| 2025–26 | 210 | 231 | 1,152.00 |

This meets the planning floors of 200 days/800 hours for I–V and
220 days/1,000 hours for VI–VIII. It is not evidence that an actual timetable
or generated attendance register has passed validation. X/XII study leave and
Board examinations have separate pupil eligibility calendars.

## Population, staffing and service arithmetic

- Opening places: 2,625 per session; 13,125 across five sessions.
- Initial families: 2,000; their children total 2,625.
- Mid-year entries: 30 per session, including one returning pupil.
- Entries at each later opening: 203, including one returning pupil.
- Planned distinct pupils: 3,578; annual admission/return events remain separate from identity.
- Eight repeat enrolments across the four internal boundaries; final-session decisions create no sixth-session enrolment.
- Qualifying teaching posts: 160 against floor 113; 286 total staffed posts, including contracted support.
- Wellness/career counsellors: 6/2, against floors 6/2.
- Transport: 840 older pupils fit 864 seats; 105 Balvatika pupils fit 144 seats on separate trips.
- Formal report releases: 75 Sections × 35 active pupils × 2 × 5 = 26,250 initial reports, plus correction versions.
- Representative source files: 240; separate negative/ambiguity files: 60.
- Pupil-day ceiling before vacancies and X/XII study leave: 2,977,800; final attendance counts must be independently derived from dated enrolment and calendars.

Later-opening admission/return places by Class:

| Class | Places |
| --- | ---: |
| Balvatika-I | 175 |
| Balvatika-II | 2 |
| Balvatika-III | 2 |
| I | 2 |
| II | 2 |
| III | 2 |
| IV | 2 |
| V | 2 |
| VI | 2 |
| VII | 2 |
| VIII | 2 |
| IX | 1 |
| X | 3 |
| XI | 1 |
| XII | 3 |

## Checks still belonging to generation

Staff subject qualifications and actual timetable collisions; dated specialist caseloads;
pupil ages, subject continuity and every reference; real attendance denominators;
component marks, promotion evidence and report versions; fees and trip capacity;
source-document contents; independent coverage counts; deterministic regeneration.
These are delivery gates after approval, not claims of checks already passed.

**Result: planning arithmetic passed. School-data package not generated or validated.**
