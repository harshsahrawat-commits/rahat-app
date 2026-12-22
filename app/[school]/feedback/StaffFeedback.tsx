"use client";

/**
 * The staff side's box on Feedback and ideas: the shared box
 * (components/app/FeedbackForm.tsx), sent by the staff side's server action,
 * which re-reads who is asking from their sign-in. The action revalidates the
 * page, so what the person has sent is read again once it is saved; a picture
 * arrives after that, so with one the page is read once more.
 */

import FeedbackForm from "@/components/app/FeedbackForm";
import { useRefreshPage } from "@/components/app/use-refresh-page";
import { sendStaffFeedback } from "@/app/actions/feedback";

export default function StaffFeedback({ school }: { school: string }) {
  const refresh = useRefreshPage();
  return (
    <FeedbackForm
      side="staff"
      school={school}
      send={({ words, key }) => sendStaffFeedback({ school, words, key })}
      onSent={(withPicture) => {
        if (withPicture) refresh();
      }}
    />
  );
}
