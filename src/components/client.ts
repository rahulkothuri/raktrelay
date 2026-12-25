"use client";
import { createClient } from "@aws-amplifygen3/backend-client-js";

/* eslint-disable @typescript-eslint/no-explicit-any */
let client: ReturnType<typeof createClient<any>> | undefined;
/** Sign-in only. The session sits in a cookie so our own server can see who is asking. */
export const backend = () => (client ??= createClient<any>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, { auth: { sessionStore: "cookie" } }));

const SIGNED = "rr-signed";
/** Tells the header straight away, because signing in does not load a new page. */
export const tellSignedIn = (yes: boolean) => window.dispatchEvent(new CustomEvent(SIGNED, { detail: yes }));
export function onSignedIn(fn: (yes: boolean) => void) {
  const h = (e: Event) => fn((e as CustomEvent<boolean>).detail);
  window.addEventListener(SIGNED, h);
  return () => window.removeEventListener(SIGNED, h);
}

export class ApiError extends Error { constructor(message: string, readonly status: number) { super(message); } }
export async function api<T>(path: string, method: "GET" | "POST" | "PUT" | "DELETE" = "GET", data?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, cache: "no-store", headers: data ? { "content-type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined });
  } catch { throw new ApiError("No connection. Check your internet and try again.", 0); }
  const out = await res.json().catch(() => ({ error: "The server sent an unreadable reply. Please try again." }));
  if (!res.ok) throw new ApiError(out.error ?? "Something went wrong. Please try again.", res.status);
  return out as T;
}
export const dayText = (day: string, year = true) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}) });
export const weekDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
export const timeText = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
