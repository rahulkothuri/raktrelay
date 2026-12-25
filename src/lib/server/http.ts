import { cookies } from "next/headers";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { z } from "zod";

export class Refuse extends Error { constructor(readonly status: number, message: string) { super(message); } }
export interface Me { id: string; email: string; jwt: string }

export async function currentUser(): Promise<Me | null> {
  const jar = await cookies();
  const auth = createServerAuth({
    baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth`,
    publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
    cookies: jar,
    setCookies: (list) => { for (const c of list) { try { jar.set(c.name, c.value, c.options as never); } catch { /* read-only context */ } } },
  });
  const { data } = await auth.getSession();
  const s = data.session;
  return s?.user?.email ? { id: s.user.id, email: s.user.email, jwt: s.access_token } : null;
}
export async function mustUser(): Promise<Me> {
  const me = await currentUser();
  if (!me) throw new Refuse(401, "Please sign in first.");
  return me;
}

/** Per-address limit held in memory. It slows one visitor down; the daily cap in cap.ts protects the bill. */
const hits = new Map<string, number[]>();
export function limit(req: Request, name: string, max: number, windowMs = 60_000) {
  // CloudFront writes the first header itself. The second can be faked, so it only serves local runs.
  const ip = req.headers.get("cloudfront-viewer-address")?.replace(/:\d+$/, "") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${name}:${ip}`, now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new Refuse(429, "Too many tries. Please wait a minute.");
  recent.push(now);
  hits.delete(key); hits.set(key, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
}

/** Changes are accepted only from our own pages, so another site cannot act for a signed-in person. */
function sameSite(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  return !!origin && URL.canParse(origin) && new URL(origin).host === host;
}

type Handler<C> = (req: Request, ctx: C) => Promise<unknown>;
export function route<C>(fn: Handler<C>, opt: { anyOrigin?: boolean } = {}) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      if (req.method !== "GET" && !opt.anyOrigin && !sameSite(req)) throw new Refuse(403, "This request came from another site.");
      const out = await fn(req, ctx);
      return out instanceof Response ? out : Response.json(out ?? { ok: true }, { headers: { "cache-control": "no-store" } });
    } catch (err) {
      if (err instanceof Refuse) return Response.json({ error: err.message }, { status: err.status, headers: { "cache-control": "no-store" } });
      if (err instanceof z.ZodError) return Response.json({ error: err.issues[0]?.message ?? "Please check the form." }, { status: 400 });
      console.error("route failed", new URL(req.url).pathname.replace(/\/[\w-]{20,}/g, "/…"), err instanceof Error ? err.message : err);
      return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
    }
  };
}
export const body = async <T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> => schema.parse(await req.json().catch(() => ({})));
