---
purpose: Transport as built, part by part. The school's buses with their driver and marshal, routes, stops and times, which child boards where from which day, who sees a child's place, the transport module and the tick "Keep transport", the owner's decisions, the ten checks, and what is not built yet
read_when: Changing buses, bus_routes, bus_stops, bus_crew or bus_places, set_bus_crew(), place_child_on_bus(), take_child_off_bus() or child_bus(), the transport module, the tick transport.manage, or any transport screen
kind: living
verified: 2026-12-22 at 0d5cfc7
---
# Transport

Mr Khan (Transport in-charge) keeps the school's buses in Rahat: Bus 4 with
Ramesh (driver) and Kavita (marshal), its route "Rohini Sector 21", the stops
with their pick-up and drop times, and which child boards where from which
day. Aarav's family then sees his bus, his stop and his times.

## The owner's decisions

| When | Decision |
|---|---|
| 21 Nov 2026 | Each bus has a set route, and besides the driver a marshal who sees that every child boards and gets down. |
| 5 Dec 2026 (audit F-042) | Drivers and marshals see only the children on their own bus. |
| 21 Dec 2026 | Fees charges the bus band. Transport never changes a fee. |
| 22 Dec 2026 | Transport is built now; trips come later. |
| 22 Dec 2026 | The bus driver and the marshal are two user types of their own, in place of audit F-043 (5 December, on record with no sign-in). The driver sees the route, the stops, the children on the bus and where each gets off; the marshal the same, and who collects each small child at the stop. Both can tell families and the school that the bus is late or early. The marshal taps each child who boards: a saved record, not a notification. |

The two user types are not built yet. Until they are, the post titles Driver,
Conductor and Bus Attendant belong to the Support kind, which never signs in,
and the Transport kind is the Transport in-charge's, because it keeps every
child's place.

## The checks it must pass

| # | Check | Built in |
|---|---|---|
| 1 | Mr Khan writes down Bus 4 with 48 seats, Ramesh (driver) and Kavita (marshal), and the route "Rohini Sector 21" with each stop's pick-up and drop time. From 11 January Suresh (driver) takes over: Ramesh drives up to 10 January, Suresh from the 11th. | Part 1 |
| 2 | Mr Khan puts Aarav (6-B) on the stop "Sector 21 market" from Monday 4 January 2027, to school and home. On 3 January Aarav is on no bus; on 4 January he is on Bus 4, picked up at 7:05 and dropped at 2:35. | Part 1 |
| 3 | Aarav moves to Bus 7 from 1 February: Bus 4 up to 31 January, never two at once. A child may ride one bus to school and another home. | Part 1 |
| 4 | Bus 4 has 48 seats and 48 children on its route to school. The 49th is refused, and Bus 4 cannot be set to 40 seats while 48 ride. If one of the 48 leaves the bus on 15 January, the 49th can start on the 16th. | Part 1 |
| 5 | Aarav's last day at the school is 20 February, so his place ends that day, and one that was to begin later goes. Ramesh's (driver) last day ends his place on Bus 4 the same way. | Part 1 |
| 6 | Aarav's place is read by his family, Mr Khan, the admin, the principal, his Class teacher Mrs Sharma (teacher; Class teacher of 6-B), and Kavita (marshal of Bus 4) if she signs in, on the days he rides her bus. The Class teacher of 4-A, another family, a marshal of another bus and another school do not read it. | Part 1 |
| 7 | Aarav's mother sees his bus, his stop and the two times in her app, and nobody else's child, stop or phone number. | Part 1 reads it; her app shows it later |
| 8 | On a morning when Bus 4 is late, Mr Khan sends one notice, and it reaches the families whose children ride Bus 4 that day and nobody on Bus 7. | Not yet |
| 9 | Putting Aarav on a bus, moving him or taking him off changes nothing in his fees. | Part 1 |
| 10 | A school that does not use Transport in Rahat sees it nowhere. | Part 1 |

## Part 1: buses, and which child boards where (20261223090000)

| Piece | What it holds |
|---|---|
| Module `transport` | Off for every school until the Rahat team switches it on (`school_modules`). While off, nobody reads or writes a bus or a place. `transport_on(s)`. |
| `buses` | A bus: its name, number plate, and seats, the number of children the school says it takes. Rahat never guesses that number. |
| `bus_routes` | A route a bus runs. A bus may run two (the older Classes, then Balvatika); each is a journey of its own, with its seats counted on its own. |
| `bus_stops` | A stop of a route: when children are picked up on the way to school (`to_school_at`) and dropped on the way home (`to_home_at`). A stop used one way only has one time. The stops' order is the order of their times. |
| `bus_crew` | A bus's driver and its marshal, each from a day until a day. |
| `bus_places` | A child's place: a stop, for the journey to school or home, from a day until a day. |

Nothing is deleted: removing a bus, a route or a stop sets `removed_at`, and
its past places stay. A stop with a child on it, today or later, is not
removed and keeps its time; a route goes with its stops; a bus goes only once
it has no route.

| Function | Who | What it does |
|---|---|---|
| `set_bus_crew()` | whoever keeps transport | From a day, puts a driver or marshal on a bus, or nobody. Whoever had the job keeps it up to the day before. One person has one job on one bus at a time, while they work at the school. |
| `place_child_on_bus()` | whoever keeps transport | From a day, puts a child on a stop, to school, home or both. The place they had for that journey ends the day before. Refused when any day from then, or from today when that day is past, has no free seat (`bus_full`). |
| `take_child_off_bus()` | whoever keeps transport | Ends a child's place on a day, for the journeys named. |
| `bus_crew_of()` | the school's staff | Every driver's and marshal's turn. A turn ends on the person's last day at the school, which the row itself does not say, so nobody reads `bus_crew` directly. |
| `child_bus()` | the family, whoever keeps transport, the principal, the child's Class teacher | A child's bus, stop, time and days, today and to come, and nothing else. |

- **A day that has begun is history.** A change starts on its day and ends
  what ran before it. A place or a turn that began earlier than today is
  never written over by a change dated before it.
- **Seats are counted on every day from the start day,** for each journey, so
  a seat promised to a child from the 16th is not given away on the 10th. Two
  people saving at once wait for each other.
- **A route moves to another bus only until a child has ridden it**
  (`bus_route_ridden`): a child's past days are read through the route's bus.
  A new vehicle in Bus 4's place is Bus 4's new number plate and seats.
- **A child's last day at the school ends the place that day**
  (`student_admissions_left_ends_bus()`), and one still to begin goes. A
  driver's or marshal's last day ends the turn, a joining day moved later
  begins it later, and a day taken back gives it back (`bus_crew_dated()`).
- **Each change writes one line in the ledger** (`transport.crew_set`,
  `transport.child_placed`, `transport.child_taken_off`), with what it replaced.

### Who sees what

| | Buses, routes, stops | Driver and marshal | A child's place |
|---|---|---|---|
| Transport in-charge and the Transport kind, the admin, anyone given "Keep transport" | reads and changes | reads and changes | every child: reads and changes |
| Principal kind, but not someone in charge of only some Classes | reads | reads | every child: reads |
| Class teacher and co-Class teacher | reads | reads | the children of their own Section today |
| Driver or marshal, if they sign in | reads | reads | the children on their own bus, on the days they ride it |
| Other staff | reads | reads | none |
| The family | none | none | their own child's bus, stop and times |

"Keep transport" (`transport.manage`) is given or taken for the whole school
only, and a kind that reaches only its own children cannot hold it.

## Not built yet

The Transport in-charge's pages and Transport in the side menu; the children
on a bus with the seats left and the printed Bus list; the bus in the family's
app and on the child's page; the late-bus notice to one bus's families; a
family asking for a stop. Until those pages come, the list shown before a
member of staff's last day is saved does not say that a bus is left without
its driver or marshal. After those: Driver and Marshal as user types with a
page of their own, the boarding record, handing a small child over at the
stop, late and early messages, and a substitute driver or marshal for a day.
Left for later: the bus's live position.
