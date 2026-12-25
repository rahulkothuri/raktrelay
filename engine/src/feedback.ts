import { adminDb } from "../../src/lib/server/db";
import { mailFeedback, type MailEvent } from "../../src/lib/server/feedback";

export async function handler(event: MailEvent) {
  // The event holds the donor's address, so only the outcome is logged.
  console.log(JSON.stringify({ msg: "mail feedback", outcome: await mailFeedback(event, adminDb()) }));
}
