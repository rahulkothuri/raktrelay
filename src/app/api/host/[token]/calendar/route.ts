import { calendar } from "@/lib/host";
import { campByToken } from "@/lib/server/host";
import { limit, route } from "@/lib/server/http";

/** Opened as a plain link, because phones then offer to add it to the calendar. */
export const GET = route<{ params: Promise<{ token: string }> }>(async (req, { params }) => {
  limit(req, "calendar", 30);
  const c = await campByToken((await params).token);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host, plain = /^localhost(:|$)/.test(host);
  const ics = calendar({ id: c.id, title: c.title, venue: c.venue, day: c.day, from: c.from_hour, to: c.to_hour, status: c.status }, `${plain ? "http" : "https"}://${host}/c/${c.share_token}`);
  return new Response(ics, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'inline; filename="blood-camp.ics"', "cache-control": "no-store" } });
});
