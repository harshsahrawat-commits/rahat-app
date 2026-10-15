---
purpose: The planning arithmetic behind the NextGen brief, reproduced by scripts/nextgen/validate_brief.py
read_when: Changing docs/nextgen-plan.json or the NextGen brief, or before generating the NextGen package
kind: plan
delete_when: The NextGen package is generated, validated and loaded, and anything lasting has moved into the living documents
verified: 2026-10-15 at 985bba4
---

# NextGen brief: planning validation

Approved version: `nextgen-brief-v2-2026-10-15`. Version 1 (five sessions) was generated on 12-13 October 2026; this version's package goes to artifacts/nextgen/v2/, and its own validation report is artifacts/nextgen/v2/validation/report.md.
Input SHA-256: `1f0da7cab76a2faa2ff28c3aeebec0d8fcfce1266979c2f7ad08ee6e27c6108a`.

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
| 2026–27 | 208 | 230 | 1,146.67 |

This meets the planning floors of 200 days/800 hours for I–V and
220 days/1,000 hours for VI–VIII. It is not evidence that an actual timetable
or generated attendance register has passed validation. X/XII study leave and
Board examinations have separate pupil eligibility calendars.

## Population, staffing and service arithmetic

- Opening places: 2,625 per session; 15,750 across six sessions.
- Initial families: 2,000; their children total 2,625.
- Mid-year entries, transfers, withdrawals and returns: zero; no forced repeat enrolments.
- Entries at each later opening: 175 new Balvatika-I pupils.
- Planned distinct pupils: 3,500 = 2,625 + five intakes of 175.
- All continuing pupils advance one Class; XII completion ends their school course without a withdrawal scenario. Records stop on 2027-03-31, the end of the final session.
- Reserved-admission allocations and the Hindi-medium option are excluded from this demo; English remains the teaching medium.
- Qualifying teaching posts: 160 against floor 113; 286 total staffed posts, including contracted support.
- Wellness/career counsellors: 6/2, against floors 6/2.
- Transport: 840 older pupils fit 864 seats; 105 Balvatika pupils fit 144 seats on separate trips.
- Formal report releases: 75 Sections × 35 active pupils × 2 × 6 = 31,500 initial reports, plus correction versions.
- Representative source files: 240; separate negative/ambiguity files: 60.
- Pupil-day ceiling before X/XII study leave: 3,570,000; final attendance counts must be independently derived from dated enrolment and calendars.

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

## Checks that belong to the package's own validation

Staff subject qualifications and actual timetable collisions; dated specialist caseloads;
pupil ages, subject continuity and every reference; real attendance denominators;
component marks, promotion evidence and report versions; fees and trip capacity;
source-document contents; independent coverage counts; deterministic regeneration.
This planning report does not check them: scripts/nextgen/validate_package.py and
reproduce.py do, and their results are in artifacts/nextgen/v2/validation/.

**Result: planning arithmetic passed.** The school-data package is generated and validated separately.
