/**
 * The "House points" tile of the home page for the principal and the admin
 * (lib/school/house-points-tile.ts): each house's points this year beside its
 * colour and name, in the order of the names and never of the points, each
 * name opening the house's page. A failed read says so in place of the houses.
 *
 * Plain links, because Next.js 15.5 stalls its Link on long pages (#252).
 */

import { totalInWords } from "@/lib/school/house-points";
import { HOUSE_POINTS_TILE_WORDS as WORDS, type HousePointsTile } from "@/lib/school/house-points-tile";
import ColourSpot from "./admin/clubs/ColourSpot";

export default function HousePointsTileCard({ tile, school }: { tile: HousePointsTile; school: string }) {
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{WORDS.label}</p>
      {"failed" in tile ? (
        <p className="mt-1 text-[15px] leading-[1.5] text-error">{WORDS.failed}</p>
      ) : (
        <>
          <p className="mt-1 text-[18px] leading-[1.4] text-text">{WORDS.line}</p>
          <ul className="mt-1">
            {tile.houses.map((house) => (
              <li key={house.id} className="flex min-h-[44px] items-center justify-between gap-4 text-[18px] text-text">
                <span className="min-w-0 break-words">
                  {house.colour ? <ColourSpot colour={house.colour} /> : null}
                  <a href={`/${school}/clubs/${house.id}`} className="underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
                    {house.name}
                  </a>
                </span>
                <span className="shrink-0 font-heading text-[22px] font-semibold tabular-nums">{totalInWords(house.points)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </li>
  );
}
