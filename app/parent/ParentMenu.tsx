"use client";

/**
 * The menu under the person's name on the parent side (#202, #225): "My
 * details", "Switch to staff side" for someone who is also on a school's staff
 * (never shown otherwise), and the sign-out choice.
 *
 * Whether they are also staff comes from GET /api/parent/children, the same
 * endpoint the pages read (its `staff` field), because the parent surface
 * reads nothing from the database itself (parent-view.test.ts, "the parent
 * surface's data path"). Until it answers, the menu offers My details and
 * sign out; a failed read only leaves the switch out.
 */

import { useEffect, useState } from "react";
import { SIGN_OUT_COPY } from "@/components/app/sign-out-copy";
import SignOutButton from "@/components/app/SignOutButton";
import { fetchChildren } from "./parent-api";

export default function ParentMenu({ name }: { name: string }) {
  const [alsoStaff, setAlsoStaff] = useState(false);

  useEffect(() => {
    let live = true;
    void fetchChildren().then((result) => {
      if (live && result.ok) setAlsoStaff(result.staff === true);
    });
    return () => {
      live = false;
    };
  }, []);

  const links = [
    { href: "/parent/me", label: SIGN_OUT_COPY.myDetails },
    ...(alsoStaff ? [{ href: "/app", label: SIGN_OUT_COPY.toStaff }] : []),
  ];
  return <SignOutButton name={name} links={links} />;
}
