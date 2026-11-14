#!/usr/bin/env python3
"""Check NextGen planning arithmetic without generating school records or using a database."""

import argparse
import datetime as dt
import hashlib
import json
import math
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLAN = ROOT / "docs/nextgen-plan.json"


def calendar_days(plan, year, balvatika=False):
    calendar = plan["calendar"]
    closed = {dt.date.fromisoformat(value) for values in plan["holidays"].values() for value in values}
    diwali = dt.date.fromisoformat(plan["diwali_dates"][str(year)])
    closed.update(diwali + dt.timedelta(days=offset) for offset in range(
        -calendar["diwali_extra_days_before"], calendar["diwali_extra_days_after"] + 1
    ))
    for name, start_year in (("summer", year), ("winter", year + 1), ("year_end", year + 1)):
        start, end = (dt.date.fromisoformat(f"{start_year}-{value}") for value in calendar[name])
        closed.update(start + dt.timedelta(days=offset) for offset in range((end - start).days + 1))
    current = dt.date.fromisoformat(f"{year}-{calendar['session_start']}")
    end = dt.date.fromisoformat(f"{year + 1}-{calendar['session_end']}") + dt.timedelta(days=1)
    result = []
    while current < end:
        weekday = current.weekday()
        eligible = weekday in calendar["balvatika_weekdays" if balvatika else "other_weekdays"]
        if not balvatika and weekday == 5:
            eligible = eligible and (current.day - 1) // 7 + 1 not in calendar["closed_saturday_occurrences"]
        if eligible and current not in closed:
            result.append(current)
        current += dt.timedelta(days=1)
    return result


def report(plan):
    years, classes, sections = plan["session_start_years"], plan["classes"], plan["sections"]
    # Six sessions since version 2: the founder added 2026-27 on 15 October 2026.
    assert years == list(range(2021, 2027)), "Exactly the six agreed sessions are required."
    words = {4: "four", 5: "five", 6: "six"}
    output = plan["output_location"]
    section_count = len(classes) * len(sections)
    class_size = len(sections) * plan["opening_pupils_per_section"]
    pupils = len(classes) * class_size
    assert (section_count, class_size, pupils) == (75, 175, 2625)
    family_mix = plan["population"]["baseline_families_by_children"]
    assert sum(int(children) * count for children, count in family_mix.items()) == pupils
    assert plan["population"]["flow_mode"] == "normal_annual_progression"
    annual_midyear = len(classes) * plan["population"]["midyear_withdrawals_per_class"]
    boundary_withdrawals = (len(classes) - 1) * plan["population"]["boundary_withdrawals_per_nonterminal_class"]
    boundary_entries = class_size + boundary_withdrawals
    midyear_returns = plan["population"]["midyear_returns_per_session"]
    boundary_returns = plan["population"]["boundary_returns_per_session"]
    unique_pupils = pupils + len(years) * (annual_midyear - midyear_returns) + (len(years) - 1) * (boundary_entries - boundary_returns)
    assert (annual_midyear, midyear_returns, boundary_withdrawals, boundary_returns) == (0, 0, 0, 0), "Pupil-churn scenarios were removed by the founder."
    assert plan["population"]["new_balvatika_i_per_later_session"] == class_size
    assert not plan["population"]["repeat_classes"]
    assert plan["population"]["repeats_per_class_per_boundary"] == 0
    assert unique_pupils == 3500
    assert not plan["language_policy"]["alternative_medium_option"]
    assert plan["language_policy"]["non_language_instruction"] == "English"
    assert "reserved_admission_quotas" in plan["demo_exclusions"]
    # Repeats move available places between adjacent Classes, not the school's total strength.
    repeat_counts = {name: int(name in plan["population"]["repeat_classes"]) * plan["population"]["repeats_per_class_per_boundary"] for name in classes}
    withdrawing = plan["population"]["boundary_withdrawals_per_nonterminal_class"]
    entry_by_class = {classes[0]: class_size - repeat_counts[classes[0]]}
    for index, name in enumerate(classes[1:], 1):
        entry_by_class[name] = withdrawing + repeat_counts[classes[index - 1]] - repeat_counts[name]
        assert entry_by_class[name] >= 0
        continuing = class_size - withdrawing - repeat_counts[classes[index - 1]]
        assert continuing + repeat_counts[name] + entry_by_class[name] == class_size
    assert sum(entry_by_class.values()) == boundary_entries
    assert repeat_counts[classes[-1]] == 0, "This flow assumes terminal pupils leave, not repeat XII."
    staff = plan["staff_posts"]
    assert staff["qualifying_teachers"] >= math.ceil(section_count * 1.5)
    assert pupils / staff["qualifying_teachers"] <= 30
    assert staff["wellness_counsellor"] >= math.ceil(pupils / 500)
    assert staff["career_counsellor"] >= math.ceil(4 * class_size / 500)
    assert plan["teaching_capacity"]["class_teacher_responsibilities"] == section_count
    assert plan["teaching_capacity"]["co_class_teacher_responsibilities"] == 0
    transport = plan["transport"]
    assert transport["opening_other_riders"] <= transport["other_routes"] * transport["pupil_seats_per_bus"]
    assert transport["opening_balvatika_riders"] <= transport["balvatika_routes"] * transport["pupil_seats_per_bus"]
    fixture = plan["fixture_count"]
    representative = len(fixture["formats"]) * len(fixture["languages"]) * fixture["files_per_format_language"]
    negative = fixture["negative_case_families"] * fixture["files_per_negative_case_family"]
    reserve = plan["calendar"]["excluded_exam_and_event_hours_budget"]
    # The header every docs/ file carries (lib/docs-front-matter.ts). A run is a
    # fresh check of the arithmetic, so it stamps today's date and the commit it
    # was checked against: on a branch, the base commit on main (CLAUDE.md,
    # "Documenting the work"), which equals HEAD when run on main itself.
    def git(*args):
        return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
    commit = git("rev-parse", "--short", git("merge-base", "HEAD", "origin/main"))
    lines = [
        "---",
        "purpose: The planning arithmetic behind the NextGen brief, reproduced by scripts/nextgen/validate_brief.py",
        "read_when: Changing docs/nextgen-plan.json or the NextGen brief, or before generating the NextGen package",
        "kind: plan",
        "delete_when: The NextGen package is generated, validated and loaded, and anything lasting has moved into the living documents",
        f"verified: {dt.date.today().isoformat()} at {commit}",
        "---", "",
        "# NextGen brief: planning validation", "",
        f"{'Approved' if plan['approved'] else 'Reviewed'} version: `{plan['version']}`. Version 1 (five sessions) was generated on 12-13 October 2026; "
        f"this version's package goes to {output}/, and its own validation report is {output}/validation/report.md.",
        f"Input SHA-256: `{hashlib.sha256(PLAN.read_bytes()).hexdigest()}`.", "",
        "Run `python3 scripts/nextgen/validate_brief.py --write` to reproduce this report.",
        "No pupil identities, school records, database connections or package artifacts are created.", "",
        "## Calendar arithmetic", "",
        "Government-office holiday dates are borrowed school choices. Vacations and the agreed",
        "weekly pattern are applied as sets, so overlapping closures are counted once.",
        "The final timetable must separately exclude its actual non-instructional minutes.", "",
        f"| Session | Balvatika days | I–XII ordinary calendar days | I–VIII instructional hours after {reserve}-hour reserve |",
        "| --- | ---: | ---: | ---: |",
    ]
    total_b = total_other = 0
    for year in years:
        b, other = calendar_days(plan, year, True), calendar_days(plan, year)
        hours = len(other) * plan["calendar"]["instruction_minutes_normal_day"] / 60 - reserve
        assert len(other) >= 220 and hours >= 1000
        total_b += len(b)
        total_other += len(other)
        lines.append(f"| {year}–{str(year + 1)[2:]} | {len(b)} | {len(other)} | {hours:,.2f} |")
    full_capacity_days = 3 * class_size * total_b + 12 * class_size * total_other
    lines.extend([
        "", "This meets the planning floors of 200 days/800 hours for I–V and",
        "220 days/1,000 hours for VI–VIII. It is not evidence that an actual timetable",
        "or generated attendance register has passed validation. X/XII study leave and",
        "Board examinations have separate pupil eligibility calendars.", "",
        "## Population, staffing and service arithmetic", "",
        f"- Opening places: {pupils:,} per session; {pupils * len(years):,} across {words[len(years)]} sessions.",
        f"- Initial families: {sum(family_mix.values()):,}; their children total {pupils:,}.",
        f"- Mid-year entries, transfers, withdrawals and returns: zero; no forced repeat enrolments.",
        f"- Entries at each later opening: {boundary_entries} new Balvatika-I pupils.",
        f"- Planned distinct pupils: {unique_pupils:,} = 2,625 + {words[len(years) - 1]} intakes of 175.",
        f"- All continuing pupils advance one Class; XII completion ends their school course without a withdrawal scenario. Records stop on {plan['record_dates']['related_record_cutoff']}, the end of the final session.",
        "- Reserved-admission allocations and the Hindi-medium option are excluded from this demo; English remains the teaching medium.",
        f"- Qualifying teaching posts: {staff['qualifying_teachers']} against floor {math.ceil(section_count * 1.5)}; {sum(staff.values())} total staffed posts, including contracted support.",
        f"- Wellness/career counsellors: {staff['wellness_counsellor']}/{staff['career_counsellor']}, against floors 6/2.",
        f"- Transport: 840 older pupils fit 864 seats; 105 Balvatika pupils fit 144 seats on separate trips.",
        f"- Formal report releases: {section_count} Sections × 35 active pupils × 2 × {len(years)} = {section_count * 35 * 2 * len(years):,} initial reports, plus correction versions.",
        f"- Representative source files: {representative}; separate negative/ambiguity files: {negative}.",
        f"- Pupil-day ceiling before X/XII study leave: {full_capacity_days:,}; final attendance counts must be independently derived from dated enrolment and calendars.",
        "", "New-intake places at each later opening by Class:", "",
        "| Class | Places |", "| --- | ---: |",
    ])
    lines.extend(f"| {name} | {count} |" for name, count in entry_by_class.items())
    lines.extend([
        "", "## Checks that belong to the package's own validation", "",
        "Staff subject qualifications and actual timetable collisions; dated specialist caseloads;",
        "pupil ages, subject continuity and every reference; real attendance denominators;",
        "component marks, promotion evidence and report versions; fees and trip capacity;",
        "source-document contents; independent coverage counts; deterministic regeneration.",
        "This planning report does not check them: scripts/nextgen/validate_package.py and",
        f"reproduce.py do, and their results are in {output}/validation/.", "",
        "**Result: planning arithmetic passed.** The school-data package is generated and validated separately.", "",
    ])
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Update the planning report in docs/.")
    args = parser.parse_args()
    result = report(json.loads(PLAN.read_text()))
    if args.write:
        (ROOT / "docs/nextgen-planning-validation.md").write_text(result)
        print("Planning checks passed; docs/nextgen-planning-validation.md updated. This check creates no school records.")
    else:
        print(result)
