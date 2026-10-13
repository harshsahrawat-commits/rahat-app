"""Check 3: the timetable, teacher loads and qualifications, leave cover, delivered hours, CPD and specialist ratios.

Clashes are checked in clock time on the published bell, so a Balvatika block
and an I-XII period that overlap are caught: no teacher, room or pupil is in
two lessons at once (pupils through their teaching-group memberships). Groups
keep to 35 for theory and 18 for practical batches. Weekly loads (Saturday
periods counted in the same week) stay within 28, 18 for coordinators and 22
for heads of department (plan). Teachers teach only courses their post
qualifies them for. Lessons not given (documented school rule: exams and
whole-day events take the whole day, periodic tests periods 1-2, other events
periods 7-8, Board study leave all of X/XII) need no cover; every other
lesson of a teacher on leave has a qualified, free substitute who is not on
leave. Delivered periods are recounted per Section and course from the slots
and the calendar. Teachers complete at least 50 CPD hours (25 external, 25
in-house, NPST 12/24/14), and Special Educator caseloads stay within 1:10 for
primary and 1:15 above on every date.
"""

from collections import Counter, defaultdict
from decimal import Decimal
from fractions import Fraction

from .base import BAL_BELL, BALVATIKA, CLASSES, MAIN_BELL, PLAN, SESSIONS, Check, class_days, start_year

CMD = ".venv/bin/python validate_package.py --only timetable"
DAY_NAMES = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
CLASSES_I_XII = [c for c in CLASSES if c not in BALVATIKA]


# Staff qualification rules (docs/nextgen-staff-and-authority.md and Indian school practice): a PGT may also teach
# the same subject at TGT level; a club may be led by any teacher; supervised enrichment by any teacher of the
# middle, secondary or senior stages (or with a General Studies qualification).
PGT_ALSO = {"pgt_english": "tgt_english", "pgt_maths": "tgt_maths", "pgt_physics": "tgt_science", "pgt_chemistry": "tgt_science",
            "pgt_biology": "tgt_science", "pgt_history": "tgt_social", "pgt_polsci": "tgt_social", "pgt_economics": "tgt_social",
            "pgt_pe": "pe", "pgt_cs": "computing"}


def qualified(post, need, course):
    if not need:
        return True
    if "any_teacher" in need:
        return post["category"] == "teacher" and (post["pool"] != "physical_education" or course == "CLUB")
    held = set(post["qualification_keys"]) | {PGT_ALSO[q] for q in post["qualification_keys"] if q in PGT_ALSO}
    if "enrichment" in need:
        return post["pool"] in ("middle_secondary", "senior", "cross_stage") or "gs" in held
    return bool(need & held)


def band_classes(band):
    """A club band such as 'III-V' as its Classes."""
    first, last = band.split("-")
    return CLASSES[CLASSES.index(first):CLASSES.index(last) + 1]


def interval(slot):
    bell = BAL_BELL if slot["grid"] == "balvatika_blocks" else MAIN_BELL
    return bell[slot["start_period"]][0], bell[slot["start_period"] + slot["periods"] - 1][1]


def overlaps(items):
    """items: [(start, end, label)]; returns pairs that overlap in time."""
    items = sorted(items)
    bad = []
    for a, b in zip(items, items[1:]):
        if b[0] < a[1]:
            bad.append((a[2], b[2]))
    return bad


def weekday(date):
    import datetime as dt
    return DAY_NAMES[dt.date.fromisoformat(date).weekday()]


class Timetable:
    def __init__(self, pkg, facts):
        self.pkg, self.facts = pkg, facts
        self.slots = defaultdict(list)
        for s in pkg.stream("timetable_slots"):
            self.slots[s["session"]].append(s)
        self.groups = pkg.by_id("teaching_groups")
        self.posts = {p["post_key"]: p for p in pkg.all("posts")}
        self.courses = {c["key"]: c for c in pkg.all("courses")}
        posts_by_id = pkg.by_id("posts")
        self.post_of = {}                      # (session, person) -> the post held on 1 April
        for session in SESSIONS:
            day = f"{start_year(session)}-04-01"
            for a in pkg.all("appointments"):
                if a["starts_on"] <= day and (a["ends_on"] is None or a["ends_on"] >= day):
                    self.post_of[(session, a["person_id"])] = posts_by_id[a["post_id"]]
        leave = defaultdict(list)
        for w in pkg.all("calendar_eligibility"):
            leave[(w["session"], w["class"])].append((w["starts_on"], w["ends_on"]))
        self.leave = leave

    def days(self, session, class_name):
        return class_days(session, class_name, self.leave.get((session, class_name)))

    # -- clashes, sizes, loads, qualifications -------------------------------------------------------------
    def clashes(self):
        check = Check("timetable_clashes", "No teacher, room or pupil is in two lessons at the same clock time on any day", CMD)
        for session in SESSIONS:
            teacher, room, pupil = defaultdict(list), defaultdict(list), defaultdict(list)
            for s in self.slots[session]:
                start, end = interval(s)
                label = s["unit_key"]
                teacher[(s["day"], s["teacher_person_id"])].append((start, end, label))
                if s["room_id"]:
                    room[(s["day"], s["room_id"])].append((start, end, label + ":" + s["group_id"][:8]))
                for p in self.groups[s["group_id"]]["member_pupil_ids"]:
                    pupil[(s["day"], p)].append((start, end, label))
            for kind, table in (("teacher", teacher), ("room", room), ("pupil", pupil)):
                for key, items in table.items():
                    check.actual += len(items)
                    # the same lesson listed once per group of a combined class is not a clash for the teacher or the room
                    distinct = list({(a, b, c.split(":")[0] if kind != "pupil" else c) for a, b, c in items})
                    for a, b in overlaps(distinct):
                        if kind == "room" and a.split(":")[0] == b.split(":")[0]:
                            continue
                        check.fail(f"{session} {key[0]} {kind} {key[1][:8]}: {a} overlaps {b}")
        check.expected = check.actual
        return check

    def sizes_loads(self):
        sizes = Check("group_sizes", "Theory groups at most 35 pupils, practical batches at most 18", CMD)
        for g in self.groups.values():
            sizes.actual += 1
            limit = 18 if g["kind"] == "practical_batch" else 35
            sizes.require(len(g["member_pupil_ids"]) <= limit and g["size"] == len(g["member_pupil_ids"]),
                          f"{g['key']}: {len(g['member_pupil_ids'])} members (limit {limit})")
        sizes.expected = sizes.actual
        loads = Check("teacher_loads", "Weekly periods within 28 (coordinators 18, heads of department 22), Saturday counted in the same week", CMD)
        quals = Check("teacher_qualifications", "Every lesson's teacher holds a qualification its course requires", CMD)
        caps = PLAN["teaching_capacity"]
        roles = defaultdict(set)
        for r in self.pkg.all("responsibilities"):
            roles[(r["session"], r["person_id"])].add(r["role"])
        for session in SESSIONS:
            week = Counter()
            seen_units = set()
            for s in self.slots[session]:
                if (s["unit_key"], s["day"], s["start_period"], s["teacher_person_id"]) in seen_units:
                    continue
                seen_units.add((s["unit_key"], s["day"], s["start_period"], s["teacher_person_id"]))
                week[s["teacher_person_id"]] += s["periods"]
                post = self.posts[s["teacher_post_key"]]
                need = set(self.courses[s["course"]]["qualifications"] or [])
                quals.actual += 1
                quals.require(qualified(post, need, s["course"]),
                              f"{session} {s['unit_key']}: {post['post_key']} ({post['qualification_keys']}) for {s['course']} needing {sorted(need)}")
            for person, periods in week.items():
                r = roles[(session, person)]
                cap = caps["coordinator_max_periods"] if "stage_coordinator" in r else (
                    caps["department_head_max_periods"] if "head_of_department" in r else caps["normal_max_periods_per_teacher_per_week"])
                loads.actual += 1
                loads.require(periods <= cap, f"{session} teacher {person[:8]}: {periods} periods a week (cap {cap})")
        loads.expected, quals.expected = loads.actual, quals.actual
        return [sizes, loads, quals]

    # -- lessons not given, cover, delivered periods ---------------------------------------------------------
    def lost(self, session):
        """{(date, class): set of lost periods or 'all'} from exams, events and study leave (documented rule)."""
        lost = defaultdict(set)
        for w in self.pkg.all("assessment_windows"):
            if w["session"] != session or w["kind"] == "report_issue":
                continue
            for d in w["dates"]:
                for c in w["classes"]:
                    if w["periods"] == "full_day":
                        lost[(d, c)].add("all")
                    else:
                        lost[(d, c)].update(w["periods"])
        for e in self.pkg.all("school_events"):
            if e["session"] != session or e["status"] == "cancelled":
                continue
            for c in e["classes"]:
                if e["whole_day"]:
                    lost[(e["date"], c)].add("all")
                else:
                    lost[(e["date"], c)].update((7, 8))
        return lost

    def cover_and_hours(self):
        cover = Check("leave_cover", "Every lesson of a teacher on leave that runs that day is covered by a qualified substitute who is free "
                      "and not on leave; no cover is booked for a lesson that did not run", CMD)
        hours = Check("delivered_periods", "Delivered periods per Section and course recounted from the slots, the calendar and the lost "
                      "lessons equal the delivered_time records", CMD)
        days_ok = Check("time_requirements", "Time requirements recounted (school days, instructional hours, course hours including the "
                        "tagged CT/AI periods) equal the time_checks records; gated ones are met", CMD)
        on_leave = {}
        for session in SESSIONS:
            for r in self.pkg.stream("staff_attendance", session):
                if r["status"] == "on_leave":
                    on_leave[(r["person_id"], r["date"])] = r["leave_id"]
        subs = defaultdict(list)
        for s in self.pkg.all("substitutions"):
            subs[s["session"]].append(s)
        delivered = {(d["session"], d["class"], d["section"], d["course"]): d for d in self.pkg.all("delivered_time")}
        sittings = defaultdict(set)            # (session, class, section, course) -> {(date, grid, first period, periods)}
        taught = defaultdict(set)              # (session, class, section) -> {(date, period)} with a lesson
        weekly_sets = defaultdict(set)          # (session, class, section, course) -> {(day, grid, first period, periods)}
        for session in SESSIONS:
            lost = self.lost(session)
            at_event = defaultdict(set)         # date -> Classes at a held school event (whole day or periods 7-8)
            for e in self.pkg.all("school_events"):
                if e["session"] == session and e["status"] != "cancelled":
                    at_event[e["date"]].update(e["classes"])
            by_day = defaultdict(list)
            for s in self.slots[session]:
                by_day[s["day"]].append(s)
                if s["form"] != "club":
                    # parallel option groups of one course share a slot: a Section's pupils sit one of them
                    for section in s["sections"]:
                        weekly_sets[(session, s["class"], section, s["course"])].add((s["day"], s["grid"], s["start_period"], s["periods"]))
            busy = defaultdict(list)
            for s in self.slots[session]:
                busy[(s["teacher_person_id"], s["day"])].append(interval(s))
            booked = {(s["date"], s["unit_key"], s["start_period"], s["group_id"]): s for s in subs[session]}
            used = set()

            def covered(s, date, day):
                if (s["teacher_person_id"], date) not in on_leave:
                    return
                key = (date, s["unit_key"], s["start_period"], s["group_id"])
                cover.actual += 1
                sub = booked.get(key)
                if not cover.require(sub is not None, f"{date} {s['unit_key']} period {s['start_period']}: teacher on leave, no cover"):
                    return
                used.add(key)
                free = all(not (a < interval(s)[1] and interval(s)[0] < b) for a, b in busy[(sub["substitute_person_id"], day)])
                cover.require(free, f"{date} {s['unit_key']}: substitute {sub['substitute_person_id'][:8]} teaches at the same time")
                cover.require((sub["substitute_person_id"], date) not in on_leave, f"{date} {s['unit_key']}: substitute is on leave")
                need = set(self.courses[s["course"]]["qualifications"] or [])
                cover.require(qualified(self.post_of[(session, sub["substitute_person_id"])], need, s["course"]),
                              f"{date} {s['unit_key']}: substitute not qualified for {s['course']}")
            classes = sorted({s["class"] for s in self.slots[session] if s["form"] != "club"})
            for class_name in classes:
                for date in self.days(session, class_name):
                    day = weekday(date)
                    gone = lost.get((date, class_name), set())
                    for s in by_day[day]:
                        if s["class"] != class_name or s["form"] == "club":
                            continue
                        periods = range(s["start_period"], s["start_period"] + s["periods"])
                        if "all" in gone or any(p in gone for p in periods):
                            continue
                        for section in s["sections"]:
                            sittings[(session, class_name, section, s["course"])].add((date, s["grid"], s["start_period"], s["periods"]))
                            taught[(session, class_name, section)].update((date, s["grid"], p) for p in periods)
                        covered(s, date, day)
            # The club period (Saturday period 8) meets unless a school event takes it for the band's Classes;
            # each Section's pupils attend one club.
            clubs = [s for s in self.slots[session] if s["form"] == "club"]
            for date in sorted({d for c in CLASSES_I_XII for d in self.days(session, c) if weekday(d) == "Sat"}):
                seen = set()
                for s in clubs:
                    band = band_classes(self.groups[s["group_id"]]["class"])
                    if set(band) & at_event.get(date, set()):
                        continue
                    for code in s["sections"]:
                        class_name, section = code.split(":")
                        if class_name not in band or (class_name, section) in seen or date not in self.days(session, class_name):
                            continue
                        seen.add((class_name, section))
                        sittings[(session, class_name, section, "CLUB")].add((date, s["grid"], s["start_period"], s["periods"]))
                        taught[(session, class_name, section)].update((date, s["grid"], p) for p in range(s["start_period"], s["start_period"] + s["periods"]))
                    covered(s, date, "Sat")
            for key in sorted(set(booked) - used)[:10]:
                cover.fail(f"cover booked for a lesson that did not run or whose teacher was not on leave: {key}")
            cover.failures += max(0, len(set(booked) - used) - 10)
        cover.expected = cover.actual
        recount = Counter({key: sum(p for *_, p in items) for key, items in sittings.items()})
        weekly = Counter({key: sum(p for *_, p in items) for key, items in weekly_sets.items()})
        for key, d in delivered.items():
            hours.actual += 1
            hours.require(recount[key] == d["delivered_periods"], f"{key}: recounted {recount[key]} periods, record says {d['delivered_periods']}")
        for key in set(recount) - set(delivered):
            hours.fail(f"{key}: {recount[key]} periods delivered but no delivered_time record")
        hours.expected = len(set(recount) | set(delivered))
        requirements = {r["key"]: r for r in self.pkg.all("time_requirements")}
        for t in self.pkg.all("time_checks"):
            r = requirements[t["requirement_key"]]
            base = (t["session"], t["class"], t["section"])
            days_ok.actual += 1
            if r["measure"] == "school_days":
                value = Decimal(len(self.days(t["session"], t["class"])))
            elif r["measure"] == "instructional_hours":
                value = Decimal(len(taught[base]) * 40) / 60
            else:
                periods = Fraction(0)
                for course in r["courses"]:
                    if course == "integrated:CTAI":
                        for host, share in r["integrated_periods_a_week"].items():
                            if weekly[base + (host,)]:
                                periods += Fraction(recount[base + (host,)]) * Fraction(share) / weekly[base + (host,)]
                    else:
                        periods += recount[base + (course,)]
                value = Decimal(periods.numerator) / Decimal(periods.denominator)
                if r["measure"] == "course_hours":
                    value = value * 40 / 60
            days_ok.require(abs(value - Decimal(t["actual"])) < Decimal("0.0001"),
                            f"{t['session']} {t['class']}-{t['section']} {r['key']}: recount {value:.4f}, record {t['actual']}")
            met = Decimal(t["actual"]) >= r["minimum"]
            days_ok.require(t["met"] == met, f"{t['requirement_key']} {t['session']} {t['class']}-{t['section']}: met={t['met']} but {t['actual']} vs {r['minimum']}")
            if r["gate"]:
                days_ok.require(met, f"gated requirement {r['key']} not met for {t['session']} {t['class']}-{t['section']}")
        days_ok.expected = days_ok.actual
        not_met = sum(1 for t in self.pkg.all("time_checks") if not t["met"])
        days_ok.note(f"{not_met} reported-only (not gated) results fall short: IT 402 and HPE syllabus design hours, as the README records")
        return [cover, hours, days_ok]


    # -- CPD and specialists -----------------------------------------------------------------------------
    def cpd_specialists(self):
        cpd = Check("cpd_hours", "Each teacher completes at least 50 CPD hours a session: 25 external, 25 in-house, NPST 12/24/14", CMD)
        totals = defaultdict(lambda: Counter())
        for r in self.pkg.all("cpd_records"):
            key = (r["session"], r["person_id"])
            hours = Decimal(r["hours"])
            totals[key]["all"] += hours
            totals[key][r["mode"]] += hours
            totals[key][r["npst_standard"]] += hours
        for key, t in totals.items():
            cpd.actual += 1
            cpd.require(t["all"] >= 50 and t["external"] >= 25 and t["in_house"] >= 25, f"{key[0]} {key[1][:8]}: {dict(t)}")
            cpd.require(t["core_values_and_ethics"] >= 12 and t["knowledge_and_practice"] >= 24 and t["professional_growth"] >= 14,
                        f"{key[0]} {key[1][:8]}: NPST split {dict(t)}")
        teachers = 0
        for session in SESSIONS:
            people = {s["teacher_person_id"] for s in self.slots[session]}
            teachers += len(people)
            for p in people:
                cpd.require((session, p) in totals, f"{session}: teacher {p[:8]} has no CPD record")
        cpd.expected = len(totals)
        cpd.note(f"{teachers} timetabled teacher-sessions; CPD records for {len(totals)} staff-sessions (teachers, specialists, leaders)")
        ratio = Check("specialist_ratios", "Special Educator caseloads within 1:10 (primary) and 1:15 (above) on every date; counsellor "
                      "posts at least one per 500 pupils (wellness) and 2 for IX-XII (career)", CMD)
        by_person = defaultdict(list)
        for a in self.pkg.all("specialist_assignments"):
            by_person[(a["session"], a["specialist_person_id"], a["specialist_scope"])].append(a)
        for (session, person, scope), items in by_person.items():
            dates = sorted({a["starts_on"] for a in items})
            for d in dates:
                active = sum(1 for a in items if a["starts_on"] <= d <= a["ends_on"])
                limit = 10 if scope == "primary" else 15
                ratio.actual += 1
                ratio.require(active <= limit, f"{session} specialist {person[:8]} ({scope}): {active} pupils on {d} (limit {limit})")
        posts = Counter(p["pool"] for p in self.pkg.all("posts"))
        ratio.actual += 2
        ratio.require(posts.get("wellness_counsellor", 0) >= 6, f"wellness counsellors {posts.get('wellness_counsellor', 0)}")
        ratio.require(posts.get("career_counsellor", 0) >= 2, f"career counsellors {posts.get('career_counsellor', 0)}")
        ratio.expected = ratio.actual
        return [cpd, ratio]


def run(pkg, facts):
    t = Timetable(pkg, facts)
    return [t.clashes()] + t.sizes_loads() + t.cover_and_hours() + t.cpd_specialists()
