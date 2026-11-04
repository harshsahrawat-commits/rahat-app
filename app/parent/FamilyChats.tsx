"use client";

/**
 * Your chats on the parent side (the Rahat bar, pull request 7), the same
 * page as on the staff side (components/app/YourChats.tsx). Its chats can be
 * at each school of the family's children, and each chat answers at its own;
 * a new chat asks at the first child's school, in the family list's order,
 * as the Ask Rahat box does away from a child's page (schoolForBar). The
 * children come from GET /api/parent/children, like every other parent page.
 */

import { useEffect, useState } from "react";
import YourChats from "@/components/app/YourChats";
import { fetchChildren } from "./parent-api";
import { CHATS_PATH, schoolForBar } from "./parent-view";

export default function FamilyChats() {
  const [school, setSchool] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void fetchChildren().then((read) => {
      if (live && read.ok) setSchool(schoolForBar(read.value, CHATS_PATH));
    });
    return () => {
      live = false;
    };
  }, []);

  return <YourChats where={{ side: "parent", newChatSchool: school }} />;
}
