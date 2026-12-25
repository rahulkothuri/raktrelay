/** Whole journey against the local stack (`aws amplifygen3 local run --port 3101`). Made-up people only; everything is deleted at the end. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { mailFeedback } from "@/lib/server/feedback";
import type { Mail } from "@/lib/server/deliver";
import { sendReminders } from "@/lib/server/remind";
import { runStep, type Outgoing } from "@/lib/server/waves";

const SITE = "http://localhost:3000", BACK = "http://localhost:3101", KEY = "hpk_v1.local", MAIL = "http://localhost:8025";
/* eslint-disable @typescript-eslint/no-explicit-any */
const admin = createClient<any>(BACK, { awsCredentialsProvider: async () => ({ accessKeyId: "local", secretAccessKey: "local" }) });
const run = Date.now().toString(36);
/** New addresses for each run, so running twice in a minute does not trip the site's own limits. */
const net = `10.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250)}`;
interface Person { name: string; cookie: string; ip: string }
const people: Person[] = [];

async function signIn(name: string): Promise<Person> {
  const email = `${name}-${run}@raktrelay.local`, h = { apikey: KEY, "content-type": "application/json", origin: SITE };
  await fetch(`${BACK}/auth/email-otp/send-verification-otp`, { method: "POST", headers: h, body: JSON.stringify({ email, type: "sign-in" }) });
  let code = "";
  for (let i = 0; i < 20 && !code; i++) {
    await new Promise((r) => setTimeout(r, 150));
    const box = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    code = /: (\d{6}) /.exec(box.messages?.[0]?.Snippet ?? "")?.[1] ?? "";
  }
  const res = await fetch(`${BACK}/auth/sign-in/email-otp`, { method: "POST", headers: h, body: JSON.stringify({ email, otp: code }) });
  expect(res.status, await res.clone().text()).toBe(200);
  const p = { name, cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), ip: `${net}.${people.length + 1}` };
  people.push(p);
  return p;
}
async function call(who: Person | null, path: string, method = "GET", data?: unknown) {
  const res = await fetch(SITE + path, { method, headers: { origin: SITE, "x-forwarded-for": who?.ip ?? `${net}.250`, ...(who ? { cookie: who.cookie } : {}), ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) as any };
}
const NIMS = { lat: 21.42194, lon: 79.45206 };
const donor = (first_name: string, blood_group: string, lat: number, lon: number, over = {}) => ({ first_name, blood_group, sex: "male", birth_year: 1995, weight_ok: true, area: "Test area", lat, lon, travel_km: 40, quiet_from: 0, quiet_to: 0, wake_if_urgent: false, by_email: true, by_push: false, paused: false, consent: true, ...over });

let family: Person, near: Person, mid: Person, wrong: Person, resting: Person, noconsent: Person, token = "", reqId = "";
beforeAll(async () => {
  family = await signIn("family"); near = await signIn("near"); mid = await signIn("mid"); wrong = await signIn("wrong"); resting = await signIn("resting"); noconsent = await signIn("noconsent");
}, 60_000);
afterAll(async () => { for (const p of people) await call(p, "/api/me", "DELETE"); });

describe("a request reaches the right donors", () => {
  it("saves donors, rounds their area and refuses sign-up without consent", async () => {
    expect((await call(noconsent, "/api/donor", "PUT", { ...donor("N", "O+", 21.43, 79.45), consent: false })).status).toBe(400);
    for (const [p, d] of [[near, donor("Nadeem", "O+", 21.43123, 79.45678)], [mid, donor("Meera", "O-", 21.50456, 79.46, { sex: "female" })], [wrong, donor("Wasim", "AB+", 21.43, 79.45)], [resting, donor("Rhea", "O+", 21.43, 79.45, { last_donated: new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10) })]] as const) expect(await call(p, "/api/donor", "PUT", d)).toMatchObject({ status: 200 });
    const me = (await call(near, "/api/me")).body;
    expect([Number(me.donor.lat), Number(me.donor.lon)]).toEqual([21.43, 79.46]);
    expect((await call(resting, "/api/me")).body).toMatchObject({ blocked: "too_soon", donations: [{ place: "Before joining RaktRelay" }] });
  });
  it("asks only the matching donor in the first ring", async () => {
    expect((await call(family, "/api/requests", "POST", { group: "O+", component: "red_cells", units: 1, hospital: "Pay at http://evil.in", ...NIMS, needed: "now" })).status).toBe(400);
    expect((await call(null, "/api/requests", "POST", { group: "O+", component: "red_cells", units: 1, hospital: "NIMS", ...NIMS, needed: "now" })).status).toBe(401);
    const made = await call(family, "/api/requests", "POST", { group: "O+", component: "red_cells", units: 1, hospital: "NIMS Hospital", ...NIMS, needed: "now" });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    token = made.body.token;
    expect((await call(null, `/api/requests/${token}`)).body).toMatchObject({ owner: false, status: "open", wave: 1, asked: 1, coming: [], events: [{ kind: "wave", detail: { km: 5, asked: 1 } }, { kind: "created" }] });
    expect((await call(near, "/api/me")).body.alerts).toHaveLength(1);
    for (const p of [mid, wrong, resting, family]) expect((await call(p, "/api/me")).body.alerts, p.name).toHaveLength(0);
  });
  it("widens to 15 km, never asks anyone twice, and hands over nothing when nobody is new", async () => {
    reqId = (await admin.from("requests").select("id").eq("share_token", token)).data![0]!.id;
    const out: Outgoing[] = [], keep = async (l: Outgoing[]) => { out.push(...l); };
    expect(await runStep(admin, reqId, keep)).toMatchObject({ asked: 1, waitSeconds: 360 });
    expect(await runStep(admin, reqId, keep)).toMatchObject({ asked: 0, waitSeconds: 3600 });
    expect(out.map((o) => o.donor.first_name)).toEqual(["Meera"]);
  });
  it("answers in one tap, and shows the phone number only to the person who asked", async () => {
    const link = (await call(near, "/api/me")).body.alerts[0].token;
    expect((await call(null, `/api/alerts/${link}`)).body).toMatchObject({ name: "Nadeem", code: null, open: true });
    expect((await call(null, `/api/alerts/${link}`, "POST", { answer: "yes", phone: "12345" })).status).toBe(400);
    expect((await call(null, `/api/alerts/${link}`, "POST", { answer: "yes", phone: "98765 43210" })).body.code).toMatch(/^RR [0-9A-F]{5}$/);
    expect((await call(family, `/api/requests/${token}`)).body).toMatchObject({ owner: true, coming: [{ name: "Nadeem", phone: "+919876543210" }] });
    for (const who of [null, mid]) { const v = (await call(who, `/api/requests/${token}`)).body; expect(v.coming[0].phone).toBeNull(); expect(JSON.stringify(v)).not.toContain("9876543210"); }
    expect(await runStep(admin, reqId, async () => { throw new Error("nobody else should be asked"); })).toMatchObject({ asked: 0, done: false });
  });
  it("hides the donor again when they change their mind", async () => {
    const link = (await call(near, "/api/me")).body.alerts[0].token;
    await call(null, `/api/alerts/${link}`, "POST", { answer: "no" });
    const v = (await call(family, `/api/requests/${token}`)).body;
    expect(v.coming).toEqual([]); expect(JSON.stringify(v)).not.toContain("Nadeem");
    await call(null, `/api/alerts/${link}`, "POST", { answer: "yes", phone: "9876543210" });
  });
  it("lets only the owner close it, and then stops everything", async () => {
    expect((await call(mid, `/api/requests/${token}`, "POST", { action: "arranged" })).status).toBe(403);
    const v = await call(family, `/api/requests/${token}`, "POST", { action: "arranged" });
    expect(v.body).toMatchObject({ status: "arranged", coming: [{ name: "Nadeem", phone: null }] });
    expect(await runStep(admin, reqId, async () => { throw new Error("closed"); })).toMatchObject({ done: true });
    expect((await call(mid, "/api/me")).body.alerts).toHaveLength(0);
  });
  it("counts the safe gap from a new donation", async () => {
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    expect((await call(near, "/api/donations", "POST", { donated_on: today, place: "NIMS" })).status).toBe(200);
    const me = (await call(near, "/api/me")).body;
    expect(me).toMatchObject({ blocked: "too_soon", next: new Date(Date.parse(today) + 90 * 864e5).toISOString().slice(0, 10) });
    await call(near, "/api/donations", "DELETE", { id: me.donations[0].id });
    expect((await call(near, "/api/me")).body.blocked).toBeNull();
  });
});

describe("hosting a blood camp", () => {
  const inDays = (n: number) => new Date(Date.now() + 330 * 60_000 + n * 864e5).toISOString().slice(0, 10);
  const camp = (over = {}) => ({ title: "Rose Park Society", venue: "Community Hall, Nagpur, Maharashtra", lat: 21.146, lon: 79.088, day: inDays(30), from: 9, to: 14, expected: 50, ...over });
  const join = (hour: number, over = {}) => ({ action: "join", first_name: "Asha", blood_group: "B+", hour, fit: true, ...over });
  let t = "";
  it("needs a sign-in, a sensible day and a plain name", async () => {
    expect((await call(null, "/api/host", "POST", camp())).status).toBe(401);
    for (const bad of [{ day: inDays(0) }, { day: inDays(400) }, { to: 10 }, { from: 6, to: 20 }, { title: "Win http://evil.in" }, { expected: 51 }]) expect((await call(family, "/api/host", "POST", camp(bad))).status, JSON.stringify(bad)).toBe(400);
    const made = await call({ ...family, ip: `${net}.201` }, "/api/host", "POST", camp()); expect(made.status, JSON.stringify(made.body)).toBe(200); t = made.body.token;
    expect((await call(null, `/api/host/${t}`)).body).toMatchObject({ owner: false, status: "planning", centre: null, count: 0, people: null, done: null, slots: [{ hour: 9, left: 10 }, {}, {}, {}, {}] });
  });
  it("lets people choose an hour once, and shows names only to the organiser", async () => {
    expect((await call(null, `/api/host/${t}`, "POST", join(9))).status).toBe(401);
    expect((await call(wrong, `/api/host/${t}`, "POST", join(14))).status).toBe(400);
    expect((await call(wrong, `/api/host/${t}`, "POST", join(9, { fit: false }))).status).toBe(400);
    expect((await call(wrong, `/api/host/${t}`, "POST", join(9))).body).toMatchObject({ mine: { hour: 9 }, count: 1, people: null });
    expect((await call(wrong, `/api/host/${t}`, "POST", join(11))).body).toMatchObject({ mine: { hour: 11 }, count: 1 });
    expect(JSON.stringify((await call(mid, `/api/host/${t}`)).body)).not.toContain("Asha");
    expect((await call(family, `/api/host/${t}`)).body).toMatchObject({ owner: true, people: [{ name: "Asha", group: "B+", hour: 11 }] });
    expect((await call(wrong, "/api/host")).body).toMatchObject({ hosting: [], joined: [{ token: t, hour: 11 }] });
  });
  it("uses the donor's safe gap on the day of the camp, not today", async () => {
    // Rhea gave 10 days ago, so day 30 is too soon and day 100 is fine.
    const no = await call(resting, `/api/host/${t}`, "POST", join(10)); expect(no.status).toBe(409); expect(no.body.error).toContain("safely give again");
    const later = (await call({ ...family, ip: `${net}.202` }, "/api/host", "POST", camp({ day: inDays(100) }))).body.token;
    expect((await call(resting, `/api/host/${later}`, "POST", join(10))).status).toBe(200);
  });
  it("stops at a full hour", async () => {
    const id = (await admin.from("hosted_camps").select("id").eq("share_token", t)).data![0]!.id;
    await admin.from("hosted_camps").update({ expected: 20 }).eq("id", id); // four places an hour
    const ids = (await admin.from("donors").select("user_id,first_name")).data!.filter((d: any) => ["Meera", "Nadeem", "Rhea"].includes(d.first_name));
    await admin.from("camp_joins").insert(ids.slice(0, 3).map((d: any) => ({ camp_id: id, user_id: d.user_id, first_name: "Full", hour: 9 })));
    expect((await call(noconsent, `/api/host/${t}`, "POST", join(9))).status).toBe(200);
    expect((await call(wrong, `/api/host/${t}`, "POST", join(9))).body.error).toContain("full");
    await admin.from("camp_joins").delete().eq("camp_id", id).eq("first_name", "Full");
  });
  it("counts as confirmed only with a real licensed centre, and only the organiser may change it", async () => {
    for (const a of [{ action: "centres" }, { action: "cancel" }, { action: "confirm", centre_id: "1" }, { action: "done", done: [] }]) expect((await call(mid, `/api/host/${t}`, "POST", a)).status, a.action).toBe(403);
    const { centres } = (await call(family, `/api/host/${t}`, "POST", { action: "centres" })).body;
    expect(centres.length).toBeGreaterThan(2); expect(centres.every((c: any) => !/priv/i.test(c.type) && c.km <= 60)).toBe(true);
    expect((await call(family, `/api/host/${t}`, "POST", { action: "confirm", centre_id: "made-up" })).status).toBe(400);
    await call(family, `/api/host/${t}`, "POST", { action: "confirm", centre_id: centres[0].id });
    expect((await call(null, `/api/host/${t}`)).body).toMatchObject({ status: "confirmed", centre: { name: centres[0].name } });
    expect((await call(family, `/api/host/${t}`, "POST", { action: "done", done: ["power", "power", "food"] })).body.done).toEqual(["power", "food"]);
    expect((await call(family, `/api/host/${t}`, "POST", { action: "done", done: ["hack"] })).status).toBe(400);
  }, 60_000);
  it("lets people leave, and a cancelled camp stays cancelled", async () => {
    expect((await call(wrong, `/api/host/${t}`, "POST", { action: "leave" })).body).toMatchObject({ mine: null, count: 1 });
    expect((await call(family, `/api/host/${t}`, "POST", { action: "cancel" })).body.status).toBe("cancelled");
    expect((await call(wrong, `/api/host/${t}`, "POST", join(9))).status).toBe(409);
    expect((await call(family, `/api/host/${t}`, "POST", { action: "unconfirm" })).status).toBe(409);
    const ics = await fetch(`${SITE}/api/host/${t}/calendar`); expect(ics.headers.get("content-type")).toContain("text/calendar"); expect(await ics.text()).toContain("STATUS:CANCELLED");
  });
});

describe("a thalassemia circle", () => {
  const day = (n: number) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
  const make = { name: "Little Star circle", group: "O+", units: 1, every: 21, next: day(6), hospital: "Test Hospital", lat: 21.42, lon: 79.45, open: true, guardian: true };
  let mum: Person, asha: Person, bala: Person, t = "";
  const act = (who: Person | null, data: object) => call(who, `/api/circles/${t}`, "POST", data), view = async (who: Person | null) => (await call(who, `/api/circles/${t}`)).body;
  beforeAll(async () => {
    mum = await signIn("mum"); asha = await signIn("asha"); bala = await signIn("bala");
    for (const [p, n, x] of [[asha, "Asha", { sex: "female" }], [bala, "Bala", {}]] as const) expect((await call(p, "/api/donor", "PUT", donor(n, "O+", 21.43, 79.45, x))).status).toBe(200);
  }, 60_000);

  it("needs a sign-in, the family's word, a plain name and a sensible date", async () => {
    expect((await call(null, "/api/circles", "POST", make)).status).toBe(401);
    for (const bad of [{ guardian: false }, { name: "Call 9876543210" }, { next: day(-1) }, { next: day(90) }, { every: 10 }, { units: 4 }, { group: "X" }]) expect((await call("name" in bad || "next" in bad ? mum : bala, "/api/circles", "POST", { ...make, ...bad })).status, JSON.stringify(bad)).toBe(400);
    const r = await call(mum, "/api/circles", "POST", make);
    expect(r.status, JSON.stringify(r.body)).toBe(200); t = r.body.token;
    expect(await view(mum)).toMatchObject({ owner: true, have: 0, want: 8, covered: null, join: null, turns: [{ day: day(6), short: 1 }, {}, {}, {}, {}, {}] });
  });
  it("shows it only to nearby donors who match, and a visitor sees no names, dates or numbers", async () => {
    expect((await call(asha, "/api/circles")).body.near).toMatchObject([{ token: t, have: 0, want: 8 }]);
    expect((await call(wrong, "/api/circles")).body.near).toEqual([]);
    expect((await call(null, "/api/circles")).body).toEqual({ mine: [], member: null, near: [] });
  });
  it("takes matching donors once, never the close family, the wrong group or someone without details", async () => {
    expect((await act(null, { action: "join", not_family: true })).status).toBe(401);
    expect((await act(asha, { action: "join" })).status).toBe(400);
    expect((await act(wrong, { action: "join", not_family: true })).status).toBe(409);
    expect((await act(mum, { action: "join", not_family: true })).status).toBe(409);
    expect((await act(asha, { action: "join", not_family: true, phone: "12" })).status).toBe(400);
    for (let i = 0; i < 2; i++) expect((await act(asha, { action: "join", not_family: true, phone: "98765 43210" })).status).toBe(200);
    expect((await act(bala, { action: "join", not_family: true })).status).toBe(200);
    const visitor = await view(null), member = await view(bala), owner = await view(mum);
    expect(visitor).toMatchObject({ have: 2, join: "signin", me: null, members: null, turns: null, next: null, covered: null });
    for (const v of [visitor, member]) expect(JSON.stringify(v)).not.toMatch(/Asha|98765/);
    expect(owner.members).toMatchObject([{ name: "Asha", phone: "+919876543210" }, { name: "Bala", phone: null }]);
    expect(owner.covered).toBe(day(27));
    expect(owner.turns.slice(0, 3)).toMatchObject([{ people: [{ name: "Asha", state: "asked" }], short: 0 }, { people: [{ name: "Bala" }] }, { short: 1 }]);
  });
  it("moves a turn on after a no, and only the person whose turn it is can answer", async () => {
    expect((await act(bala, { action: "answer", day: day(6), answer: "yes" })).status).toBe(409);
    expect((await act(mum, { action: "answer", day: day(6), answer: "yes" })).status).toBe(403);
    expect((await act(asha, { action: "answer", day: day(6), answer: "no" })).body.me.turn).toMatchObject({ day: day(27), state: "asked" });
    expect((await act(bala, { action: "answer", day: day(6), answer: "yes" })).body.me.turn).toMatchObject({ day: day(6), state: "yes" });
    expect((await call(bala, "/api/circles")).body.member.turn).toMatchObject({ day: day(6), state: "yes" });
  });
  it("emails each donor once when it is due, never in quiet hours or with emails off, and again if sending failed", async () => {
    const got: Mail[] = [], at = (d: number, hour: number) => Date.parse(`${day(d)}T${String(hour).padStart(2, "0")}:00:00+05:30`);
    const id = async (n: string) => (await admin.from("donors").select("user_id").eq("first_name", n)).data![0]!.user_id, ids = { Asha: await id("Asha"), Bala: await id("Bala") };
    const go = (d: number, fail = false, hour = 10) => sendReminders(admin, { site: "https://x", addressOf: async (u) => `${u}@x`, email: async (m) => { if (fail) throw new Error("Throttled"); got.push(m); } }, at(d, hour));
    // Bala said yes today and the window is open: nothing today, one reminder tomorrow.
    expect((await go(0)).sent).toBe(0);
    expect(await go(1, true)).toMatchObject({ sent: 0, failed: 1 });
    expect((await Promise.all([go(1), go(1)])).reduce((n, r) => n + r.sent, 0)).toBe(1);
    expect((await go(2)).sent).toBe(0);
    expect(got).toMatchObject([{ to: `${ids.Bala}@x`, title: expect.stringMatching(/^Please give blood/) }]);
    // Asha's turn is on day 27: asked from day 13.
    await admin.from("donors").update({ quiet_from: 9, quiet_to: 12 }).eq("user_id", ids.Asha);
    expect((await go(13)).sent).toBe(0);
    await admin.from("donors").update({ by_email: false }).eq("user_id", ids.Asha);
    expect((await go(13, false, 18)).sent).toBe(0);
    await admin.from("donors").update({ by_email: true }).eq("user_id", ids.Asha);
    expect((await go(13, false, 18)).sent).toBe(1);
    expect(got[1]).toMatchObject({ to: `${ids.Asha}@x`, title: expect.stringMatching(/^Can you give blood/) });
    const bounce = { detail: { eventType: "Bounce", bounce: { bounceType: "Permanent" }, mail: { tags: { turn: [got[1]!.tag[1]] } } } };
    expect(await mailFeedback(bounce, admin)).toBe("bounced");
    expect((await view(mum)).members).toMatchObject([{ name: "Asha", mails: false }, { name: "Bala", mails: true }]);
  });
  it("records a gift in the donor's own list and starts their rest", async () => {
    expect((await act(bala, { action: "gave", day: day(6), on: day(1) })).status).toBe(400);
    expect((await act(bala, { action: "gave", day: day(6), on: day(0) })).body).toMatchObject({ given: 1, me: { blocked: "too_soon", turn: { state: "gave" } } });
    expect((await act(bala, { action: "gave", day: day(6), on: day(0) })).status).toBe(409);
    expect((await call(bala, "/api/me")).body).toMatchObject({ blocked: "too_soon", donations: [{ donated_on: day(0), place: "Test Hospital, for Little Star circle" }] });
  });
  it("lets only the family change it, and new dates ask everyone again", async () => {
    const change = { action: "change", next: day(8), every: 28, units: 1, open: false };
    for (const a of [change, { action: "end" }, { action: "remove", member: 1 }, { action: "skip", day: day(6), member: 1 }]) expect((await act(asha, a)).status).toBe(403);
    const other = (await call(near, "/api/circles", "POST", { ...make, name: "Other circle" })).body.token, theirs = (await view(mum)).members[0].id;
    expect((await call(near, `/api/circles/${other}`, "POST", { action: "remove", member: theirs })).status).toBe(404);
    const v = (await act(mum, change)).body;
    expect(v).toMatchObject({ every: 28, open: false, next: day(8), given: 1, turns: [{ day: day(8), people: [{ name: "Asha", state: "asked" }] }, {}, {}, {}, {}, {}] });
    expect((await act(mum, { action: "skip", day: day(8), member: v.members[0].id })).body.turns[0]).toMatchObject({ short: 1 });
  });
  it("lets donors leave but still counts what they gave, and ending it frees everyone", async () => {
    expect((await act(bala, { action: "leave" })).body).toMatchObject({ have: 1, given: 1, me: null });
    expect((await act(mum, { action: "end" })).body).toMatchObject({ ended: true, have: 0, turns: [] });
    expect((await act(asha, { action: "join", not_family: true })).status).toBe(409);
    expect((await call(asha, "/api/circles")).body.member).toBeNull();
  });
});

describe("the database itself refuses other people's rows", () => {
  const TABLES = ["donors", "donations", "push_subs", "requests", "alerts", "request_events", "stock_daily", "centre_places", "usage_daily", "hosted_camps", "camp_joins", "circles", "circle_members", "circle_turns", "circle_mails"];
  const jwtOf = (p: Person) => /eyJ[\w-]+\.[\w-]+\.[\w-]+/.exec(decodeURIComponent(p.cookie))?.[0];
  it("gives a signed-out visitor nothing", async () => {
    for (const t of TABLES) { const { data, error } = await createClient<any>(BACK, KEY).from(t).select("*").limit(5); expect(data ?? [], t).toEqual([]); if (t !== "donors") expect(error !== null || data?.length === 0).toBe(true); }
  });
  it("gives a signed-in person only their own rows, and lets them change nobody else", async () => {
    const tok = await fetch(`${BACK}/auth/token`, { headers: { apikey: KEY, cookie: mid.cookie, origin: SITE } }).then((r) => r.json()).catch(() => ({}));
    const jwt = tok.token ?? jwtOf(mid); expect(jwt).toBeTruthy();
    const me = createClient<any>(BACK, KEY, { webTokenProvider: () => jwt });
    expect((await me.from("donors").select("first_name")).data).toEqual([{ first_name: "Meera" }]);
    for (const t of ["donations", "requests"]) expect((await me.from(t).select("*")).data, t).toEqual([]);
    for (const t of ["push_subs", "alerts", "request_events", "stock_daily", "hosted_camps", "camp_joins", "circles", "circle_members", "circle_turns", "circle_mails"]) expect((await me.from(t).select("*")).error, t).not.toBeNull();
    expect((await me.from("donors").update({ paused: true }).eq("first_name", "Nadeem").select("user_id")).data ?? []).toEqual([]);
    expect((await me.from("requests").insert({ share_token: "x".repeat(24) }).select("id")).error).not.toBeNull();
    expect((await me.from("requests").update({ status: "open" }).eq("id", reqId).select("id")).error).not.toBeNull();
  });
});

describe("stopping emails", () => {
  const meera = async () => (await admin.from("donors").select("user_id,stop_token,by_email,email_problem").eq("first_name", "Meera")).data![0]!;
  it("works from a mail app's own Unsubscribe button, without a sign-in", async () => {
    const press = (t: string) => fetch(`${SITE}/api/stop/${t}`, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } }).then((r) => r.status);
    expect(await press("0".repeat(32))).toBe(404);
    expect(await press((await meera()).stop_token)).toBe(200);
    expect((await meera()).by_email).toBe(false);
  });
  it("switches off on a dead address or a complaint, not on a full inbox, and can be turned on again", async () => {
    const id = (await admin.from("alerts").select("id").eq("donor_id", (await meera()).user_id)).data![0]!.id;
    const event = (eventType: string, bounceType?: string) => ({ detail: { eventType, bounce: { bounceType }, mail: { tags: { alert: [id] } } } });
    await call(mid, "/api/donor", "PUT", donor("Meera", "O-", 21.5, 79.46, { sex: "female" }));
    expect(await mailFeedback(event("Bounce", "Transient"), admin)).toBe("ignored"); expect((await meera()).by_email).toBe(true);
    expect(await mailFeedback(event("Bounce", "Permanent"), admin)).toBe("bounced"); expect(await meera()).toMatchObject({ by_email: false, email_problem: "bounced" });
    await call(mid, "/api/donor", "PUT", donor("Meera", "O-", 21.5, 79.46, { sex: "female" }));
    expect(await meera()).toMatchObject({ by_email: true, email_problem: null });
    expect(await mailFeedback(event("Complaint"), admin)).toBe("complained");
  });
});

describe("the daily cost cap", () => {
  it("counts calls, stops at the ceiling, and cannot be called from a browser", async () => {
    expect((await createClient<any>(BACK, KEY).rpc("take_daily", { p_kind: "map", p_max: 5 })).error).not.toBeNull();
    const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10); // the count starts again each day, India time
    const used = (await admin.from("usage_daily").select("used").eq("kind", "map").eq("day", today)).data?.[0]?.used ?? 0;
    expect((await admin.rpc("take_daily", { p_kind: "map", p_max: used + 1 })).data).toBe(true);
    expect((await admin.rpc("take_daily", { p_kind: "map", p_max: used + 1 })).data).toBe(false);
  });
});

describe("leaving", () => {
  it("deletes the donor everywhere, including from the family's history", async () => {
    expect((await call(near, "/api/me", "DELETE")).status).toBe(200);
    const v = (await call(family, `/api/requests/${token}`)).body;
    expect(v.coming).toEqual([]); expect(JSON.stringify(v)).not.toContain("Nadeem");
    expect((await admin.from("donors").select("user_id").eq("first_name", "Nadeem")).data).toEqual([]);
  });
});
