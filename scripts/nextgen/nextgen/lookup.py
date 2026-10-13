"""Small look-ups several record families share, so each answer is computed one way.

Who held a post on a date, a pupil's name as it stood on a date (identity
corrections change it from their effective date), a pupil's guardians in the
order the school contacts them, and a pupil's Class and Section in a session.
"""

import datetime as dt

from .staff import holder_on


def holder(world, post_key, date):
    if isinstance(date, str):
        date = dt.date.fromisoformat(date)
    return holder_on(world.staff, post_key, date)


def first_post(world, pool):
    return next(p["post_key"] for p in world.staff["posts"] if p["pool"] == pool)


def posts_in(world, pool):
    return [p["post_key"] for p in world.staff["posts"] if p["pool"] == pool]


def principal_on(world, date):
    return holder(world, first_post(world, "principal"), date)


def name_on(pupil, date):
    """The pupil's registered name fields and date of birth as they stood on `date` (ISO string or date)."""
    day = date.isoformat() if isinstance(date, dt.date) else date
    fields = {k: pupil[k] for k in ("given_name", "middle_name", "family_name", "date_of_birth")}
    # identity_history holds each superseded value with the last date it was in force ("until").
    for change in sorted(pupil.get("identity_history", []), key=lambda c: c["until"], reverse=True):
        if day < change["until"]:
            fields[change["field"]] = change["value"]
    fields["full_name"] = " ".join(x for x in (fields["given_name"], fields["middle_name"], fields["family_name"]) if x)
    return fields


def guardian_links(world, pupil_key):
    """Links for a pupil, primary contact first, then by guardian key."""
    index = getattr(world, "_links_by_pupil", None)
    if index is None:
        index = {}
        for link in world.population.links:
            index.setdefault(link["pupil_key"], []).append(link)
        for links in index.values():
            links.sort(key=lambda l: (not l["primary_contact"], l["guardian_key"]))
        world._links_by_pupil = index
    return index[pupil_key]


def class_section(world, pupil_key, year):
    enrolment = world.groups.enrolments[(pupil_key, year)]
    return enrolment["class"], enrolment["section"]
