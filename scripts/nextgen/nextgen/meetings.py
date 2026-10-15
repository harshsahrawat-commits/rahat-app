"""Parent-teacher meetings, need-based meetings and the new-IX curriculum orientation.

Brief s4: four PTMs a session (July, October, December, March) on the dated
Saturdays from calendar.py (a PTM that falls on a holiday has already moved
to the nearest preceding available 2nd/4th Saturday, as a new calendar
version). PTMs are appointments, not pupil attendance days. Every active
pupil's family is invited to a slot with the Class teacher; each invitation
has one outcome (attended, attended by another guardian, rescheduled and then
held, or not attended), and every held meeting has notes and the parent's own
comment. Twenty need-based meetings a session come from real reasons in the
records (planned re-examination cases, the long medical absence, low
attendance, newly identified support needs, X subject guidance), and the
2026-27 session opens with the new-IX curriculum orientation for IX families.
"""

import datetime as dt

from .calendar import session_calendar
from .ids import uid
from .lookup import guardian_links, posts_in, holder
from .plan import CLASSES, SESSION_YEARS, new_ix_scheme, session_label
from .rng import stream

SLOT_MINUTES = 6
FIRST_SLOT = 8 * 60 + 30
NEED_BASED_PER_SESSION = 20
OUTCOMES = [("attended", 78), ("attended_by_other_guardian", 6), ("rescheduled", 6), ("not_attended", 10)]
TOPICS = {
    1: ["settling in after the summer", "the first periodic test", "reading habits at home", "attendance so far"],
    2: ["the mid-year report", "strengths and areas to build on", "homework routine", "participation in activities"],
    3: ["progress since the mid-year report", "preparation for the annual assessment", "winter break reading", "well-being"],
    4: ["the annual report", "readiness for the next Class", "summer reading and practice", "next session's subject choices"],
}
PARENT_COMMENTS = [
    "Thanked the teacher; will keep a fixed time for reading at home.",
    "Asked for practice material for the holidays.",
    "Said the child enjoys the activity periods most.",
    "Will check the school diary every evening.",
    "Asked how to help with mathematics at home.",
    "Shared that the child has been unwell twice this term.",
    "Happy with the progress; asked about clubs.",
    "Asked about the timing of the next assessments.",
    "Will limit screen time on school nights.",
    "Asked for more feedback on written work.",
]
TEACHER_NOTES = [
    "Discussed {topic}; agreed on a simple weekly routine.",
    "Reviewed {topic} with the work folder; family to encourage regular practice.",
    "Shared examples of recent work; talked about {topic}.",
    "Went through {topic}; no concerns raised.",
    "Talked about {topic}; follow up at the next meeting.",
]
NEED_REASONS = {
    "reexamination": ("academic concern", "Discussed the subject at risk before the annual paper; extra practice and a weekly check agreed."),
    "condonation": ("long medical absence", "Agreed a return plan: catch-up work, rest breaks and the attendance-shortage application."),
    "attendance": ("attendance concern", "Reviewed the absences this term; the family agreed to inform the school on the first day of any absence."),
    "support": ("support need discussion", "Shared the screening observations; consent for the support plan and next review date agreed."),
    "guidance": ("subject guidance for Class XI", "Talked through the XI combinations, the pupil's interests and the X results so far."),
    "wellbeing": ("well-being", "The counsellor and family agreed small steps; the Class teacher will check in weekly."),
}


def ptm_slot(roll_no):
    start = FIRST_SLOT + (int(roll_no) - 1) * SLOT_MINUTES
    return f"{start // 60:02d}:{start % 60:02d}"


class Meetings:
    def __init__(self, world, attendance, assessment, inclusion):
        self.world = world
        self.attendance = attendance
        self.assessment = assessment
        self.inclusion = inclusion
        self.ptms, self.invitations, self.need_based, self.orientations = [], [], [], []
        self.parent_input = {}   # (pupil key, year, ptm number) -> the parent's comment at a held meeting

    def build(self):
        for year in SESSION_YEARS:
            self._ptms(year)
            self._need_based(year)
        self._orientation(next(year for year in SESSION_YEARS if new_ix_scheme(year)))
        return self

    # -- regular PTMs ----------------------------------------------------------------
    def _ptms(self, year):
        calendar = session_calendar(year)
        label = session_label(year)
        timetable = self.world.timetables[year]
        groups = self.world.groups
        pop = self.world.population
        for ptm in calendar.ptms:
            date = ptm["date"]
            ptm_id = uid("ptm", f"{year}:{ptm['number']}")
            moved = ptm["ordinary_date"] != date
            self.ptms.append({"id": ptm_id, "session": label, "number": ptm["number"], "date": date.isoformat(),
                              "ordinary_date": ptm["ordinary_date"].isoformat(), "moved": moved,
                              "moved_because": ptm["moved_because"], "start_time": "08:30", "end_time": "12:00",
                              "classes": list(CLASSES), "kind": "regular_ptm", "topics": TOPICS[ptm["number"]],
                              "circular_no": f"NGPS/CIR/{label}/PTM-{ptm['number']}",
                              "pupil_attendance_day": False, "recorded_at": f"{date.isoformat()}T13:00:00+05:30"})
            for class_name in CLASSES:
                for section in ("A", "B", "C", "D", "E"):
                    teacher = timetable.class_teacher_person(class_name, section)
                    for key in groups.sections[(year, class_name, section)]:
                        enrolment = groups.enrolments[(key, year)]
                        self._invitation(year, ptm, ptm_id, date, key, enrolment, teacher, pop)

    def _invitation(self, year, ptm, ptm_id, date, key, enrolment, teacher, pop):
        rng = stream(f"ptm:{key}:{year}:{ptm['number']}")
        links = guardian_links(self.world, key)
        primary = links[0]
        outcome = rng.weighted([o for o, _ in OUTCOMES], [w for _, w in OUTCOMES])
        if outcome == "attended_by_other_guardian" and len(links) < 2:
            outcome = "attended"
        held_on, held_time, participants = date, ptm_slot(enrolment["roll_no"]), []
        rescheduled_to = None
        if outcome == "rescheduled":
            calendar = session_calendar(year)
            later = [d for d in calendar.main_weekdays if date < d <= date + dt.timedelta(days=21)]
            held_on = later[rng.below(min(5, len(later)))] if later else date
            held_time = "14:00"
            rescheduled_to = held_on.isoformat()
        if outcome in ("attended", "rescheduled"):
            participants = [pop.guardians[primary["guardian_key"]]["id"]]
            if len(links) > 1 and rng.chance(0.35):
                participants.append(pop.guardians[links[1]["guardian_key"]]["id"])
        elif outcome == "attended_by_other_guardian":
            participants = [pop.guardians[links[1]["guardian_key"]]["id"]]
        held = bool(participants)
        notes = comment = None
        if held:
            topic = rng.choice(TOPICS[ptm["number"]])
            notes = rng.choice(TEACHER_NOTES).format(topic=topic)
            comment = rng.choice(PARENT_COMMENTS)
            self.parent_input[(key, year, ptm["number"])] = {"comment": comment, "date": held_on.isoformat()}
        self.invitations.append({
            "id": uid("ptm_invitation", f"{year}:{ptm['number']}:{key}"), "ptm_id": ptm_id, "session": session_label(year),
            "ptm_number": ptm["number"], "pupil_id": pop.pupils[key]["id"], "enrolment_id": enrolment["id"],
            "family_id": pop.families[pop.pupils[key]["family_key"]]["id"],
            "invited_guardian_id": pop.guardians[primary["guardian_key"]]["id"], "teacher_person_id": teacher,
            "slot_date": date.isoformat(), "slot_time": ptm_slot(enrolment["roll_no"]), "outcome": outcome,
            "rescheduled_to": rescheduled_to, "held_on": held_on.isoformat() if held else None,
            "held_time": held_time if held else None, "participant_guardian_ids": participants,
            "teacher_notes": notes, "parent_comment": comment,
            "recorded_at": f"{(held_on if held else date).isoformat()}T15:00:00+05:30"})

    # -- need-based meetings ---------------------------------------------------------
    def _need_based(self, year):
        calendar = session_calendar(year)
        label = session_label(year)
        pop, groups = self.world.population, self.world.groups
        rng = stream(f"meetings:need:{year}")
        chosen = []
        # Reasons found in the records, in a fixed order, then well-being meetings to make up twenty.
        planned = sorted(k for k, course in self.assessment.planned_by_year.get(year, {}).items())
        for key in planned:
            chosen.append((key, "reexamination"))
        for case in self.attendance.condonations:
            if case["session_year"] == year:
                chosen.append((case["pupil_key"], "condonation"))
        for need in self.inclusion.records["needs"]:
            day = dt.date.fromisoformat(need["identified_on"])
            if dt.date(year, 4, 1) <= day <= dt.date(year + 1, 3, 31):
                chosen.append((need["pupil_key"], "support"))
        low = sorted(((self._rate(k, year), k) for k in pop.enrolled(year)), key=lambda t: t)[:4]
        chosen.extend((k, "attendance") for _, k in low)
        x_pupils = [k for k in pop.enrolled(year) if groups.enrolments[(k, year)]["class"] == "X"]
        chosen.extend((k, "guidance") for k in rng.sample(x_pupils, 3))
        seen, picked = set(), []
        for key, reason in chosen:
            if key not in seen and len(picked) < NEED_BASED_PER_SESSION:
                seen.add(key)
                picked.append((key, reason))
        others = [k for k in pop.enrolled(year) if k not in seen]
        while len(picked) < NEED_BASED_PER_SESSION:
            key = rng.choice(others)
            if key not in seen:
                seen.add(key)
                picked.append((key, "wellbeing"))
        counsellors = posts_in(self.world, "wellness_counsellor")
        for number, (key, reason) in enumerate(picked, start=1):
            mrng = stream(f"meetings:need:{year}:{key}")
            enrolment = groups.enrolments[(key, year)]
            date = self._meeting_date(year, key, reason, mrng, calendar)
            teacher = self.world.timetables[year].class_teacher_person(enrolment["class"], enrolment["section"])
            staff = [teacher]
            if reason in ("wellbeing", "condonation"):
                staff.append(holder(self.world, counsellors[number % len(counsellors)], date)["id"])
            if reason == "support":
                plan = next((p for p in self.inclusion.records["plans"] if p["pupil_key"] == key and p["session"] == label), None)
                if plan:
                    staff.append(plan["written_by_person_id"])
            if reason == "guidance":
                staff.append(holder(self.world, posts_in(self.world, "career_counsellor")[0], date)["id"])
            links = guardian_links(self.world, key)
            title, note = NEED_REASONS[reason]
            self.need_based.append({
                "id": uid("need_meeting", f"{year}:{key}"), "session": label, "pupil_id": pop.pupils[key]["id"],
                "enrolment_id": enrolment["id"], "date": date.isoformat(), "time": "14:00",
                "requested_by_role": "parent" if reason == "guidance" else "class_teacher",
                "reason": title, "reason_key": reason, "participant_guardian_ids": [pop.guardians[links[0]["guardian_key"]]["id"]],
                "participant_staff_ids": staff, "notes": note,
                "follow_up_on": (date + dt.timedelta(days=28)).isoformat(),
                "recorded_at": f"{date.isoformat()}T15:30:00+05:30"})

    def _rate(self, key, year):
        counts = self.attendance.summaries[(key, year)]["session"]
        total = sum(counts.values())
        return (counts["present"] + counts["exempt"]) / total if total else 1.0

    def _meeting_date(self, year, key, reason, rng, calendar):
        days = calendar.main_weekdays
        if reason == "reexamination":
            pool = [d for d in days if dt.date(year + 1, 2, 2) <= d <= dt.date(year + 1, 2, 27)]
        elif reason == "condonation":
            case = next(c for c in self.attendance.condonations if c["pupil_key"] == key and c["session_year"] == year)
            end = dt.date.fromisoformat(case["spell_end"])
            pool = [d for d in days if d > end][:5]
        elif reason == "support":
            need = self.inclusion.needs[key]
            start = dt.date.fromisoformat(need["identified_on"])
            pool = [d for d in days if d > start][2:8]
        elif reason == "guidance":
            pool = [d for d in days if dt.date(year, 11, 1) <= d <= dt.date(year, 12, 20)]
        elif reason == "attendance":
            pool = [d for d in days if dt.date(year, 10, 1) <= d <= dt.date(year, 11, 30)]
        else:
            pool = [d for d in days if dt.date(year, 7, 1) <= d <= dt.date(year + 1, 1, 31)]
        return rng.choice(pool)

    # -- new-IX orientation --------------------------------------------------------------
    def _orientation(self, year):
        """The new-IX scheme begins (2026-27): one orientation meeting for every IX family (brief s4)."""
        calendar = session_calendar(year)
        label = session_label(year)
        first = dt.date(year, 4, 1)
        date = first + dt.timedelta(days=(5 - first.weekday()) % 7 + 7)  # second Saturday of April: closed, so the hall is free
        assert date.weekday() == 5 and date not in calendar.main_set
        meeting_id = uid("orientation", f"{year}:new-ix")
        pop, groups = self.world.population, self.world.groups
        coordinator = next(r for r in self.world.timetables[year].responsibilities
                           if r["role"] == "stage_coordinator" and r["scope"] == "IX-X")
        self.orientations.append({
            "id": meeting_id, "session": label, "date": date.isoformat(), "start_time": "09:30", "end_time": "11:00",
            "title": "Curriculum orientation: the new Class IX scheme", "classes": ["IX"],
            "led_by_person_ids": [coordinator["person_id"]], "notice_no": f"NGPS/CIR/{label}/IX-ORIENTATION",
            "agenda": ["R1, R2 and R3 languages", "Kaushal Vikas vocational education", "Physical Education and Well-being",
                       "Individuals in Society", "Computational Thinking and AI module", "how the year is assessed"],
            "recorded_at": f"{date.isoformat()}T12:00:00+05:30", "invitations": []})
        for key in sorted(k for k in pop.enrolled(year) if groups.enrolments[(k, year)]["class"] == "IX"):
            rng = stream(f"orientation:{key}")
            links = guardian_links(self.world, key)
            attended = rng.chance(0.86)
            self.orientations[-1]["invitations"].append({
                "id": uid("orientation_invitation", f"{year}:{key}"), "pupil_id": pop.pupils[key]["id"],
                "invited_guardian_id": pop.guardians[links[0]["guardian_key"]]["id"],
                "outcome": "attended" if attended else "not_attended",
                "participant_guardian_ids": [pop.guardians[links[0]["guardian_key"]]["id"]] if attended else []})
