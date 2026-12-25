import { sendNotification } from "web-push";
import { byMachine } from "../matching";
import type { Db } from "./db";
import type { Outgoing } from "./waves";

const LABEL = { red_cells: "red cells", whole_blood: "whole blood", platelets: "platelets", plasma: "plasma" } as const;
const WHEN = { now: "as soon as possible", today: "today", tomorrow: "tomorrow", later: "in the next few days" } as const;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

interface Letter { title: string; line: string; button: string; link: string; foot: string; why: string }
/** Every email looks the same and always says why it came and how to stop it. */
export function letter(donor: { first_name: string; stop_token?: string }, site: string, l: Letter) {
  const stop = `${site}/stop/${donor.stop_token}`;
  return {
    title: l.title, oneClick: `${site}/api/stop/${donor.stop_token}`,
    text: `Hello ${donor.first_name},\n\n${l.line}\n\n${l.button}: ${l.link}\n\n${l.foot}\n\n${l.why}\nStop these emails: ${stop}\nChange your details: ${site}/donate\nReplies to this address are not read.\n`,
    html: `<div style="font-family:Arial,sans-serif;font-size:17px;line-height:1.5;color:#2b1821;max-width:520px"><p style="font-family:Georgia,serif;font-size:19px;color:#6e5862">RaktRelay</p><h1 style="font-family:Georgia,serif;font-weight:400;font-size:28px;line-height:1.2">${esc(l.title)}</h1><p>Hello ${esc(donor.first_name)},</p><p>${esc(l.line)}</p><p><a href="${esc(l.link)}" style="display:inline-block;background:#c2203b;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px">${esc(l.button)}</a></p><p style="color:#6e5862;font-size:15px">${esc(l.foot)}</p><p style="font-size:15px">${esc(l.why)} <a href="${esc(stop)}" style="color:#2b1821">Stop these emails</a> or <a href="${esc(site)}/donate" style="color:#2b1821">change your details</a>. Replies to this address are not read.</p></div>`,
  };
}

/** The patient is never named. The donor sees the group, the hospital, the distance and how to answer. */
export function compose(o: Outgoing, site: string) {
  const link = `${site}/a/${o.token}`, title = `${o.request.blood_group} needed ${o.km} km from you`;
  const line = `${o.request.hospital} needs ${o.request.blood_group} ${LABEL[o.request.component]} ${WHEN[o.request.needed]}. Can you come?`;
  const foot = (byMachine(o.request.component) ? "For this you need to weigh 50 kg or more. " : "") + "Eat something, drink water, and bring a photo ID. The blood centre checks your health and decides. Donors are never paid.";
  return { line, link, ...letter(o.donor, site, { title, line, link, foot, button: "Answer yes or no", why: "You joined RaktRelay as a blood donor." }) };
}

/** `tag` tells us which alert or turn an email belonged to if it bounces. */
export interface Mail { to: string; tag: ["alert" | "turn", string]; title: string; text: string; html: string; oneClick: string }
export type Mailer = (m: Mail) => Promise<void>;

/** In test mode only the AWS mailbox simulator can be reached, never a person. */
export const mayEmail = (mode: string | undefined, to: string) => mode === "true" || (mode === "test" && /^[\w+-]+@simulator\.amazonses\.com$/.test(to));
export interface DeliverOptions { on: boolean; site: string; email?: Mailer; addressOf?: (userId: string) => Promise<string | null>; vapid?: { publicKey: string; privateKey: string; subject: string } }

/** With `on: false` nothing leaves our servers. Donors still see the request when they open RaktRelay. */
export function deliverer(opt: DeliverOptions) {
  return async (list: Outgoing[], db: Db) => {
    if (!opt.on) return;
    for (const o of list) {
      const m = compose(o, opt.site);
      const results: boolean[] = [];
      if (o.donor.by_push && opt.vapid) {
        const { data } = await db.from("push_subs").select("id,endpoint,p256dh,auth").eq("user_id", o.donor.user_id);
        for (const s of (data ?? []) as { id: number; endpoint: string; p256dh: string; auth: string }[]) {
          try {
            await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              JSON.stringify({ title: m.title, body: m.line, url: m.link }), { vapidDetails: opt.vapid, TTL: 3600, urgency: "high", timeout: 8000 });
            results.push(true);
          } catch (err) {
            results.push(false);
            const code = (err as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) await db.from("push_subs").delete().eq("id", s.id);
          }
        }
      }
      if (o.donor.by_email && !o.donor.email_problem && opt.email && opt.addressOf) {
        try {
          const to = await opt.addressOf(o.donor.user_id);
          if (to) { await opt.email({ to, tag: ["alert", o.alertId], title: m.title, text: m.text, html: m.html, oneClick: m.oneClick }); results.push(true); }
        } catch (err) { results.push(false); console.error("email failed", err instanceof Error ? (err.name === "Error" ? err.message : err.name) : "unknown"); }
      }
      if (results.length) await db.from("alerts").update({ delivery: results.some(Boolean) ? "sent" : "failed" }).eq("id", o.alertId);
    }
  };
}
