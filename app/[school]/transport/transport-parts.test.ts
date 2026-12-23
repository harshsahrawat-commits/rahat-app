import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ahead, type CrewTurn, type Span, type Stop } from "@/lib/transport/view";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";

/**
 * The parts of the Transport pages that say what is planned, drawn as Mr Khan
 * (Transport in-charge) reads them: a bus's card, and a stop with the boxes
 * that change its times (docs/transport.md, part 2).
 */

vi.mock("@/app/actions/transport", () => ({ changeStop: vi.fn(), removeStop: vi.fn(), setStopTimes: vi.fn() }));

import { BusCard } from "./Cards";
import { StopRows } from "./routes/[routeId]/StopRows";

const TODAY = "2026-12-22";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("a bus's card on the Transport page", () => {
  const card = (turns: CrewTurn[]) =>
    text(
      renderToStaticMarkup(
        createElement(BusCard, {
          school: "nextgen",
          bus: { id: "bus4", name: "Bus 4", numberPlate: null, seats: 48 },
          all: { buses: [], turns, names: new Map([["ramesh", "Ramesh Kumar"], ["suresh", "Suresh Yadav"]]) },
          today: TODAY,
        }),
      ),
    );
  const turn = (staffId: string, from: string, to: string | null): CrewTurn => ({ busId: "bus4", job: "driver", staffId, from, to });

  it("Suresh (driver) for five days while Ramesh (driver) is on leave reads as five days, not as for good", () => {
    expect(card([turn("ramesh", "2026-07-01", "2027-01-10"), turn("suresh", "2027-01-11", "2027-01-15"), turn("ramesh", "2027-01-16", null)])).toContain(
      "Driver Ramesh Kumar Up to 10 January 2027 Suresh Yadav from 11 January 2027 to 15 January 2027",
    );
  });

  it("when Ramesh's (driver) last day is 10 January and nobody follows, the card gives that day", () => {
    expect(card([turn("ramesh", "2026-07-01", "2027-01-10")])).toContain("Driver Ramesh Kumar Up to 10 January 2027 Marshal No marshal today");
    expect(card([turn("ramesh", "2026-07-01", null)])).toContain("Driver Ramesh Kumar Marshal");
  });
});

describe("a stop on its route's page, with the boxes that change its times", () => {
  const always = (value: string): Span<string>[] => [{ from: "2026-07-01", to: null, value }];
  const rows = (toSchool: Span<string>[], toHome: Span<string>[] = []) => {
    const stop: Stop = { id: "park", name: "Sector 22 park", times: { to_school: ahead(toSchool, TODAY), to_home: ahead(toHome, TODAY) } };
    const table = createElement("table", null, createElement(StopRows, { school: "nextgen", routeId: "rohini", stop, today: TODAY }) as ReactElement);
    return renderToStaticMarkup(table);
  };
  const box = (html: string, name: string) => new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(html)?.[0];

  it("each time box goes with the time it started with, so changing the pick-up alone never touches a drop planned from 20 January", () => {
    const html = rows(always("07:05"), [{ from: "2026-07-01", to: "2027-01-19", value: "14:35" }, { from: "2027-01-20", to: null, value: "14:45" }]);
    expect(box(html, "shown_to_school")).toContain('value="07:05"');
    expect(box(html, "shown_to_home")).toContain('value="14:35"');
  });

  it("Keep stands under a time with a change planned, and not under the other", () => {
    const html = rows([{ from: "2026-07-01", to: "2027-01-10", value: "07:05" }, { from: "2027-01-11", to: null, value: "06:55" }], always("14:35"));
    expect(box(html, "keep_to_school")).toContain('type="checkbox"');
    expect(box(html, "keep_to_home")).toBeUndefined();
    expect(html).toContain(words.keepTimeHint);
    expect(html).not.toContain(words.notBegunHint);
  });

  it("a time that has not begun has Keep too, to start it today or hold it for longer, and says that an empty box takes it back", () => {
    const html = rows([{ from: "2027-01-04", to: "2027-01-08", value: "07:10" }]);
    expect(box(html, "to_school")).toContain('value="07:10"');
    expect(box(html, "keep_to_school")).toContain('type="checkbox"');
    expect(box(html, "keep_to_home")).toBeUndefined();
    expect(html).toContain(words.notBegunHint);
    expect(words.notBegunHint).toBe("For a time that has not begun, tick Keep to start it on another day or hold it for longer, or empty its box to take it back.");
  });

  it("the families read the reason of a new time, and the page says so", () => {
    expect(rows(always("07:05"))).toContain(words.familyReasonHint.replace(/'/g, "&#x27;"));
  });
});
