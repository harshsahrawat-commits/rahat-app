"""Builds the whole fictional school once, in dependency order, and keeps it in memory.

Each family reads only what earlier families produced: calendar and school,
staff, people, choices and groups, timetables, staffing, attendance, then the
academic, activity, finance and transport records. generate.py asks this
object for records; nothing here writes files.
"""

from functools import cached_property

from .calendar import session_calendar
from .choices import build_choices
from .groups import build_groups
from .people import build_population
from .plan import SESSION_YEARS
from .records import assign_admissions
from .school import build_rooms, build_static
from .staff import build_staff
from .staffing import Staffing
from .timetable import build_timetable


class World:
    @cached_property
    def calendars(self):
        return {year: session_calendar(year) for year in SESSION_YEARS}

    @cached_property
    def static(self):
        return build_static()

    @cached_property
    def rooms(self):
        return build_rooms()

    @cached_property
    def staff(self):
        return build_staff()

    @cached_property
    def population(self):
        population = build_population(self.staff)
        population.admission_rows = assign_admissions(population)
        return population

    @cached_property
    def choices(self):
        return build_choices(self.population)

    @cached_property
    def groups(self):
        return build_groups(self.population, self.choices)

    @cached_property
    def timetables(self):
        result, previous = {}, None
        for year in SESSION_YEARS:
            result[year] = build_timetable(year, self.staff, self.groups, self.rooms, previous)
            previous = {(u.class_name, part.item[4], part.course): part.teacher
                        for u in result[year].units for part in u.parts if part.item[4]}
        return result

    @cached_property
    def staffing(self):
        staffing = Staffing(self.staff, self.timetables)
        for year in SESSION_YEARS:
            staffing.build_leave(year)
            staffing.build_substitutions(year)
            staffing.build_cpd(year)
        return staffing

    @cached_property
    def attendance(self):
        from .attendance import Attendance
        return Attendance(self.population, self.groups, self.timetables).plan_cases()
