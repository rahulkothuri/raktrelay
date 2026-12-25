import { must, type Db } from "./db";

/** The parts of an Amazon SES event we use. */
export interface MailEvent { detail?: { eventType?: string; bounce?: { bounceType?: string }; mail?: { tags?: Record<string, string[] | undefined> } } }

/** A dead address or a spam complaint switches email off for that donor. A full inbox does not. */
export async function mailFeedback(e: MailEvent, db: Db): Promise<"bounced" | "complained" | "ignored"> {
  const d = e.detail, alert = d?.mail?.tags?.alert?.[0];
  const problem = d?.eventType === "Complaint" ? "complained" : d?.eventType === "Bounce" && d.bounce?.bounceType === "Permanent" ? "bounced" : null;
  const turn = d?.mail?.tags?.turn?.[0], id = alert ?? turn;
  if (!problem || !id || !/^[0-9a-f-]{36}$/.test(id)) return "ignored";
  const [a] = await must<{ donor_id: string }[]>(db.from(alert ? "alerts" : "circle_mails").select("donor_id").eq("id", id));
  if (!a) return "ignored";
  await must(db.from("donors").update({ by_email: false, email_problem: problem }).eq("user_id", a.donor_id).select("user_id"));
  if (alert && problem === "bounced") await must(db.from("alerts").update({ delivery: "failed" }).eq("id", alert).select("id"));
  return problem;
}
