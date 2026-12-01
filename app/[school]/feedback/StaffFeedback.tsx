"use client";

/**
 * The staff side's box on Feedback and ideas: the shared box
 * (components/app/FeedbackForm.tsx), sent by the staff side's server action,
 * which re-reads who is asking from their sign-in. The action revalidates the
 * page, so what the person has sent is read again once it is saved.
 */

import FeedbackForm from "@/components/app/FeedbackForm";
import { sendStaffFeedback } from "@/app/actions/feedback";

export default function StaffFeedback({ school }: { school: string }) {
  return <FeedbackForm send={({ words, key }) => sendStaffFeedback({ school, words, key })} />;
}
