<!-- Reproduced by scripts/nextgen/validate_brief.py; planning checks, not package validation. -->
# NextGen brief: planning validation

Reviewed version: `nextgen-brief-v1-reviewed-2026-09-29-r2`. Generation is reserved for the next dedicated session.
Input SHA-256: `64d7eb5fe963423c2c1cf09d6cad28a66549ba011b499238704d4abc32f8d0f0`.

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
- Mid-year entries, transfers, withdrawals and returns: zero; no forced repeat enrolments.
- Entries at each later opening: 175 new Balvatika-I pupils.
- Planned distinct pupils: 3,325 = 2,625 + four intakes of 175.
- All continuing pupils advance one Class; XII completion ends their school course without a withdrawal scenario. No sixth session is created.
- Reserved-admission allocations and the Hindi-medium option are excluded from this demo; English remains the teaching medium.
- Qualifying teaching posts: 160 against floor 113; 286 total staffed posts, including contracted support.
- Wellness/career counsellors: 6/2, against floors 6/2.
- Transport: 840 older pupils fit 864 seats; 105 Balvatika pupils fit 144 seats on separate trips.
- Formal report releases: 75 Sections × 35 active pupils × 2 × 5 = 26,250 initial reports, plus correction versions.
- Representative source files: 240; separate negative/ambiguity files: 60.
- Pupil-day ceiling before X/XII study leave: 2,977,800; final attendance counts must be independently derived from dated enrolment and calendars.

New-intake places at each later opening by Class:

| Class | Places |
| --- | ---: |
| Balvatika-I | 175 |
| Balvatika-II | 0 |
| Balvatika-III | 0 |
| I | 0 |
| II | 0 |
| III | 0 |
| IV | 0 |
| V | 0 |
| VI | 0 |
| VII | 0 |
| VIII | 0 |
| IX | 0 |
| X | 0 |
| XI | 0 |
| XII | 0 |

## Checks still belonging to generation

Staff subject qualifications and actual timetable collisions; dated specialist caseloads;
pupil ages, subject continuity and every reference; real attendance denominators;
component marks, promotion evidence and report versions; fees and trip capacity;
source-document contents; independent coverage counts; deterministic regeneration.
These are delivery gates after approval, not claims of checks already passed.

**Result: planning arithmetic passed. School-data package not generated or validated.**
