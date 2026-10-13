"""Basic school authority, dated per session, and the changes between sessions.

docs/nextgen-staff-and-authority.md: the Principal releases formal reports
and leads academic decisions; the two Vice Principals lead their wings; stage
coordinators, department heads and Class teachers hold their responsibilities
(timetable.py assigns them); subject teachers own their teaching groups'
records; the School Administrator maintains set-up and staff assignments; the
records, accounts and admissions offices record authorised changes in their
areas; specialist and service leads own their areas. A holder change for the
same role and scope between sessions is an authority change with its own
dated order (rendered as a document in Stage 3). Nothing here grants an
account or data access in Rahat.
"""

from .ids import uid
from .lookup import holder, posts_in
from .plan import SESSION_YEARS, session_label

POST_AUTHORITY = [
    ("principal", "formal report release and school-level academic decisions", "whole school"),
    ("vice_principal", "wing leadership under the Principal", None),
    ("school_administrator", "school set-up and staff assignments", "school office"),
    ("records", "recording authorised changes to pupil and staff records", "records office"),
    ("accounts", "fee records: charges, concessions, receipts, allocations and refunds", "accounts office"),
    ("admissions", "admission records", "admissions office"),
    ("transport_manager", "transport service, routes, crews and temporary pickups", "transport"),
    ("nurse", "infirmary records", "infirmary"),
    ("librarian", "library", "library"),
]
RESPONSIBILITY_AUTHORITY = {
    "class_teacher": "Section pupil overview, attendance responsibility, family contact and consolidating formal reports",
    "stage_coordinator": "stage coordination under the relevant Vice Principal",
    "head_of_department": "subject leadership across the assigned Classes",
    "house_master": "house membership, house teams and house points",
    "council_adviser": "council nominations, selection panel and vacancies",
}


def build_authority(world, activities):
    rows, changes = [], []
    previous = {}
    for year in SESSION_YEARS:
        label = session_label(year)
        start, end = f"{year}-04-01", f"{year + 1}-03-31"
        current = {}

        def add(role, scope, person_id, basis, post_key=None, group_id=None, per_post=False):
            # An office held by several posts (two records officers, two nurses) has one assignment per post.
            key = (role, scope, post_key) if per_post else (role, scope)
            stable = f"{year}:{role}:{scope}" + (f":{post_key}" if per_post else "")
            record = {"id": uid("authority", stable), "session": label, "role": role, "scope": scope,
                      "authority": basis, "person_id": person_id, "post_key": post_key, "group_id": group_id,
                      "valid_from": start, "valid_to": end, "granted_by_role": "principal" if role != "principal" else "manager",
                      "recorded_at": f"{year}-03-28T10:00:00+05:30", "grants_rahat_access": False}
            rows.append(record)
            current[key] = record
        for pool, basis, scope in POST_AUTHORITY:
            posts = posts_in(world, pool)
            for post_key in posts:
                post = next(p for p in world.staff["posts"] if p["post_key"] == post_key)
                person = holder(world, post_key, start)
                add(pool, scope or post.get("wing") or post_key, person["id"], basis, post_key=post_key, per_post=len(posts) > 1 and bool(scope))
        for responsibility in world.timetables[year].responsibilities + [r for r in activities.responsibilities if r["session"] == label]:
            add(responsibility["role"], responsibility["scope"], responsibility["person_id"],
                RESPONSIBILITY_AUTHORITY[responsibility["role"]], post_key=responsibility["post_key"])
        tt = world.timetables[year]
        seen = set()
        for unit in sorted(tt.units, key=lambda u: u.key):
            for part in unit.parts:
                if part.group_id in seen or part.course == "CLUB":
                    continue
                seen.add(part.group_id)
                add("subject_teacher", part.group_id, tt.teachers[part.teacher].person["id"],
                    "accuracy and completeness of the group's subject records", post_key=part.teacher, group_id=part.group_id)
        for key, record in sorted(current.items()):
            before = previous.get(key)
            if before and before["person_id"] != record["person_id"] and record["role"] != "subject_teacher":
                changes.append({"id": uid("authority_change", f"{year}:" + ":".join(k for k in key if k)), "session": label, "role": key[0],
                                "scope": key[1], "from_person_id": before["person_id"], "to_person_id": record["person_id"],
                                "effective_date": start, "previous_assignment_id": before["id"], "new_assignment_id": record["id"],
                                "order_no": None, "ordered_by_role": record["granted_by_role"],
                                "recorded_at": f"{year}-03-28T10:00:00+05:30"})
        previous = current
    for number, change in enumerate(sorted(changes, key=lambda c: (c["effective_date"], c["role"], c["scope"])), start=1):
        change["order_no"] = f"NGPS/AUTH/{change['session']}/{number:03d}"
    return rows, changes
