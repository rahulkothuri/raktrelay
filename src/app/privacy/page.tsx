import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Privacy" };
const PARTS: [string, string[]][] = [
  ["What we keep about donors", ["First name, email, blood group, sex, year of birth, area, how far you will travel, quiet hours and your donation dates.", "Your area is rounded to about 1 km. We never store your exact address."]],
  ["What families see", ["Nothing about you until you say yes. Then they see your first name, blood group and distance.", "Your phone number is shown only if you type it in, and only to the person who made the request."]],
  ["What we keep about requests", ["Blood group, units, hospital and when it is needed. We never ask for the patient's name.", "Anyone with the request link can open it, so share it only with people you trust."]],
  ["When you host or join a blood camp", ["For a camp we keep who is hosting, the place, the day and the blood centre you choose. Anyone with the camp link can see these.", "If you sign up, we keep your first name, blood group and time. Only the organiser sees them. Everyone else sees only how many places are left."]],
  ["Thalassemia circles", ["We keep the circle's name, the blood group, how much blood and how often, the next date and the hospital. We never ask for the child's name.", "Someone who opens the link sees the blood group, the hospital, how often, and how many donors have joined. Dates are only for the circle. Donors' names, and a phone number if they share one, are only for the person who looks after it.", "If you let us, we show the circle to matching donors near the hospital.", "Donors in a circle get an email before their turn, unless they switch emails off."]],
  ["Who helps us run this", ["Amazon Web Services stores the data in Mumbai, finds places on the map and delivers our emails. Blood stock and camps come from the government portal eRaktKosh, and we never send them your details."]],
  ["When you talk to the voice helper", ["Your speech is sent to Amazon Web Services in Tokyo, Japan, where a computer voice understands it and answers. We do not record the call or save what was said.", "We only count how long calls last, so we can keep the service running."]],
  ["How to leave", ["Open your page and choose Delete my account. Your details, donations, requests, answers, camps, circles and sign-ups are deleted straight away."]],
];
export default function Page() {
  return <div className="narrow stack" style={{ "--g": "30px" } as React.CSSProperties}><h1>Privacy</h1>{PARTS.map(([h, ps]) => <section key={h} className="stack" style={{ "--g": "8px" } as React.CSSProperties}><h2 style={{ fontSize: 28 }}>{h}</h2>{ps.map((p) => <p key={p}>{p}</p>)}</section>)}<Link className="btn soft" style={{ alignSelf: "start" }} href="/donate">Go to my page</Link></div>;
}
