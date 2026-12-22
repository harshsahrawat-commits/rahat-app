"use client";

/**
 * The side menu's Feedback and ideas row, staff and parent alike. Pressing it
 * takes a picture of the page the person is on, then opens the Feedback page,
 * where they look at the picture and send it with their words or remove it
 * (Harsh, 22 December 2026, option A; components/app/screen-picture.ts).
 *
 * It stays a link: opened in a new tab, or from the Feedback page itself, it
 * opens the page with no picture.
 */

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { MessageSquareHeart } from "lucide-react";
import { MenuLink } from "./MenuFrame";
import { MENU_COPY } from "./side-menu";
import { dropScreenPicture, pageSchool, pressFeedback, readyScreenPicture, wentElsewhere, type FeedbackSide } from "./screen-picture";

export default function FeedbackLink({
  href,
  side,
  school,
  current,
}: {
  href: string;
  side: FeedbackSide;
  /** The school whose page this is, as that side's Feedback page names it; left out where the page itself says (pageSchool). */
  school?: string;
  current: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();

  // Arriving anywhere but the Feedback page lets the picture go, so a later
  // visit never finds a picture of a page the person left long ago.
  useEffect(() => {
    if (!current) dropScreenPicture();
  }, [pathname, current]);

  async function press(e: React.MouseEvent<HTMLAnchorElement>) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const row = e.currentTarget;
    if (await pressFeedback(() => wentElsewhere(row), side, school ?? pageSchool())) router.push(href);
  }

  return (
    <MenuLink
      href={href}
      icon={MessageSquareHeart}
      move="beat"
      label={MENU_COPY.feedback}
      current={current}
      onPress={current ? undefined : press}
      onNear={current ? undefined : readyScreenPicture}
    />
  );
}
