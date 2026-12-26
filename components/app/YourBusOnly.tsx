"use client";

/**
 * Keeps a driver and a marshal on Your bus: any other address of the school is
 * sent there, as YourTimeOnly.tsx does for a leaver. The [school] layout
 * cannot see the address, so this does it in the browser.
 *
 * This is NOT what keeps the school's data safe: the account they sign in
 * with is on no staff row's user_id, so every other page finds no member of
 * staff and row-level security gives them nothing (docs/transport.md, "Driver
 * and Marshal"). It only spares them a page that has nothing for them.
 */

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { yourBusPath } from "@/lib/redirects";
import { YOUR_BUS_WORDS as words } from "@/lib/transport/your-bus-words";

export default function YourBusOnly({ school, children }: { school: string; children: React.ReactNode }) {
  const router = useRouter();
  const home = yourBusPath(school);
  const here = usePathname() === home;
  useEffect(() => {
    if (!here) router.replace(home);
  }, [here, home, router]);
  return here ? <>{children}</> : <p className="px-6 py-16 text-center text-[18px] text-muted">{words.opening}</p>;
}
