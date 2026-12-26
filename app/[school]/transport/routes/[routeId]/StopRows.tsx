import { changeStop, removeStop, setStopTimes } from "@/app/actions/transport";
import { ConfirmDeleteSave } from "@/components/app/ConfirmDeleteSave";
import { SaveForm } from "@/components/app/SaveForm";
import { clockInWords } from "@/lib/timetable/times";
import { TRIPS, type Trip } from "@/lib/transport/form";
import { firstOf, type Stop } from "@/lib/transport/view";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";
import { BOX, BUTTON, DaysBoxes, HINT, LABEL, PlaceBox, SUMMARY } from "../../parts";

// The stops of a route's page (docs/transport.md, part 2), apart from the page
// so a test can draw them.

const timeInWords = (at: string | null) => (at ? clockInWords(at) : words.notUsed);

/** One stop with its times today and as planned, and under Edit the boxes that change them, its name, and Remove. */
export function StopRows({ school, routeId, stop, today }: { school: string; routeId: string; stop: Stop; today: string }) {
  // Where something is planned, the time in the box can be kept as it stands: today's instead of the planned one, or a planned one from an earlier day or for longer.
  const kept = TRIPS.filter((trip) => stop.times[trip].next.length > 0);
  const stopsToday = (trip: Trip) => stop.times[trip].now.value !== null;
  return (
    <tbody className="border-t border-border">
      <tr className="align-top">
        <th scope="row" id={`name-${stop.id}`} className="break-words pt-3 pr-4 text-[18px] font-medium text-text">
          {stop.name}
        </th>
        {TRIPS.map((trip) => (
          <td key={trip} className="pt-3 pr-4 tabular-nums">
            <span className={stop.times[trip].now.value ? "text-[18px] text-text" : "text-muted"}>{timeInWords(stop.times[trip].now.value)}</span>
            {stop.times[trip].next.map((span) => (
              <span key={span.from} className="block text-[14px] text-muted">
                {words.planned(timeInWords(span.value), span.from, span.to)}
              </span>
            ))}
          </td>
        ))}
      </tr>
      <tr>
        <td colSpan={3} className="pb-1">
          <details>
            <summary className={SUMMARY} aria-label={words.changeStop(stop.name)}>
              {words.edit}
            </summary>
            <SaveForm action={setStopTimes.bind(null, school, routeId, stop.id)} className="mt-2 flex flex-col items-start gap-3">
              {/* Each box starts with today's time, or the first one planned where the bus does not stop there today. */}
              <TimeBoxes times={{ to_school: firstOf(stop.times.to_school), to_home: firstOf(stop.times.to_home) }} keep={kept} hintId={`times-${stop.id}`} />
              {kept.some(stopsToday) ? <p className={HINT}>{words.keepTimeHint}</p> : null}
              {kept.some((trip) => !stopsToday(trip)) ? <p className={HINT}>{words.notBegunHint}</p> : null}
              <DaysBoxes today={today} id={`stop-${stop.id}`} hint={words.timesHint} reasonHint={words.familyReasonHint} fromToday />
              <button type="submit" className={BUTTON}>
                {words.save}
              </button>
            </SaveForm>
            <SaveForm action={changeStop.bind(null, school, routeId, stop.id)} className="mt-6 flex flex-wrap items-end gap-3">
              <PlaceBox label={words.stop} name={stop.name} />
              <button type="submit" className={BUTTON}>
                {words.save}
              </button>
            </SaveForm>
            <div className="my-4">
              <ConfirmDeleteSave
                label={words.remove}
                className={BUTTON}
                describedBy={`name-${stop.id}`}
                what={stop.name}
                note={words.removeStopNote}
                action={removeStop.bind(null, school, routeId, stop.id)}
                fields={{}}
              />
            </div>
          </details>
        </td>
      </tr>
    </tbody>
  );
}

/**
 * A stop's two times. With `times`, what each box started with goes along, so
 * only a changed one is saved, or one ticked Keep, which holds as it stands
 * from the first day on (timesToChange).
 */
export function TimeBoxes({ times, keep = [], hintId }: { times?: Record<Trip, string | null>; keep?: readonly Trip[]; hintId: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-4">
        {TRIPS.map((trip) => (
          <div key={trip} className="flex flex-col gap-1">
            <label className="flex flex-col gap-1">
              <span className={LABEL}>{words.time[trip]}</span>
              <input name={trip} type="time" defaultValue={times?.[trip] ?? ""} aria-describedby={hintId} className={BOX} />
            </label>
            {times ? <input type="hidden" name={`shown_${trip}`} value={times[trip] ?? ""} /> : null}
            {keep.includes(trip) ? (
              <label className="flex min-h-[44px] items-center gap-2 text-[15px] text-text">
                <input type="checkbox" name={`keep_${trip}`} value="1" aria-label={words.keepTimeOf(words.time[trip])} className="h-6 w-6 accent-primary" />
                {words.keepTime}
              </label>
            ) : null}
          </div>
        ))}
      </div>
      <p id={hintId} className={HINT}>
        {times ? words.emptyTimeHint : words.oneWayHint}
      </p>
    </div>
  );
}
