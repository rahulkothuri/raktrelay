import { mailDue, span, words, type Turn } from "../circle";
import { inQuietHours, istParts } from "../matching";
import { loadCircle, type CircleRow } from "./circle";
import { must, type Db } from "./db";
import { letter, type Mailer } from "./deliver";

type Kind = "ask" | "remind";
/** The words of one reminder. The child is never named, only the circle. */
export function turnLetter(c: Pick<CircleRow, "name" | "hospital" | "share_token">, t: Pick<Turn, "day" | "from" | "by">, state: "asked" | "yes", kind: Kind, donor: { first_name: string; stop_token?: string }, site: string) {
  const when = span(t.from, t.by), on = words(t.day), foot = "Eat something, drink water, and bring a photo ID. The blood centre checks your health and decides. Donors are never paid.";
  return letter(donor, site, {
    title: state === "yes" ? `Please give blood ${when}` : `Can you give blood ${when}?`,
    line: state === "yes" ? `You said yes to a turn in ${c.name}. The child's transfusion is on ${on}, at ${c.hospital}. After you give, open the circle and tap "I gave blood".`
      : `${kind === "remind" ? "We do not have your answer yet. " : ""}It is your turn in ${c.name}. The child's next transfusion is on ${on}, at ${c.hospital}. If you cannot come, say no and we ask the next donor.`,
    button: state === "yes" ? "Open the circle" : "Answer yes or no", link: `${site}/g/${c.share_token}`, foot, why: "You joined this circle on RaktRelay.",
  });
}

export interface RemindOptions { site: string; email: Mailer; addressOf: (userId: string) => Promise<string | null> }
/** Sends the reminders that are due now. Safe to run at any time and as often as you like. */
export async function sendReminders(db: Db, opt: RemindOptions, now = Date.now()) {
  const { day: today, hour } = istParts(now), out = { sent: 0, failed: 0 };
  const circles = await must<CircleRow[]>(db.from("circles").select("*").eq("ended", false).order("id").limit(1000));
  for (const c of circles) {
    const { rows, answers, turns } = await loadCircle(c, db, today);
    if (!rows.length) continue;
    const before = await must<{ donor_id: string; day: string; kind: Kind; sent_at: string }[]>(db.from("circle_mails").select("donor_id,day,kind,sent_at").eq("circle_id", c.id).gte("day", today));
    for (const t of turns.slice(0, 2)) for (const p of t.people) {
      const d = rows.find((r) => r.donor_id === p.id)?.donors;
      if (!d || p.state === "gave" || !d.by_email || d.email_problem || inQuietHours(hour, d.quiet_from, d.quiet_to)) continue;
      const was = (kind: Kind) => { const m = before.find((x) => x.donor_id === p.id && x.day === t.day && x.kind === kind); return m ? istParts(Date.parse(m.sent_at)).day : null; };
      const yes = answers.find((a) => a.donor_id === p.id && a.day === t.day)?.at;
      const kind = mailDue(t, p.state, today, { asked: was("ask"), reminded: was("remind"), answered: yes ? istParts(Date.parse(yes)).day : null });
      if (!kind) continue;
      // Written first: if two runs meet, only one of them gets the row and sends.
      const [row] = await must<{ id: string }[]>(db.from("circle_mails").upsert({ circle_id: c.id, donor_id: p.id, day: t.day, kind, sent_at: new Date(now).toISOString() }, { onConflict: "circle_id,donor_id,day,kind", ignoreDuplicates: true }).select("id"));
      if (!row) continue;
      try {
        const to = await opt.addressOf(p.id!);
        if (!to) throw new Error("NoAddress");
        await opt.email({ to, tag: ["turn", row.id], ...turnLetter(c, t, p.state, kind, d, opt.site) });
        out.sent++;
      } catch (err) {
        out.failed++; console.error("reminder failed", err instanceof Error ? (err.name === "Error" ? err.message : err.name) : "unknown");
        await must(db.from("circle_mails").delete().eq("id", row.id).select("id")); // the next run tries again
      }
    }
  }
  return out;
}
