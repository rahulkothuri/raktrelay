import { adminDb } from "../../src/lib/server/db";
import { sendReminders } from "../../src/lib/server/remind";
import { addressOf, from, mailer, mode } from "./mail";

/** Twice a day, so a donor whose quiet hours cover the morning still hears from us in the evening. */
export async function handler() {
  const on = !!from && (mode === "true" || mode === "test");
  const out = on ? await sendReminders(adminDb(), { site: process.env.SITE_URL!, email: mailer("turns"), addressOf }) : { sent: 0, failed: 0 };
  console.log(JSON.stringify({ msg: "reminders", on, ...out }));
  return out;
}
