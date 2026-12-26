import { HOUSE_COLOURS, type HouseColour } from "@/lib/school/student-groups";

/** A house's colour as a spot beside its name; its word is read with it, unless the same name was read just before (`quiet`). */
export default function ColourSpot({ colour, quiet = false }: { colour: HouseColour; quiet?: boolean }) {
  return (
    <span
      aria-hidden={quiet || undefined}
      className="mr-2 inline-block h-4 w-4 shrink-0 rounded-full border border-edge align-[-2px]"
      style={{ backgroundColor: HOUSE_COLOURS[colour].ink }}
    >
      {quiet ? null : <span className="sr-only">{HOUSE_COLOURS[colour].label}</span>}
    </span>
  );
}
