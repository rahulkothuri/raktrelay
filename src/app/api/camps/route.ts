import { z } from "zod";
import { campsInState } from "@/lib/camps";
import { SourceError } from "@/lib/eraktkosh";
import { Refuse, limit, route } from "@/lib/server/http";
import { STATES } from "@/lib/states";

export const maxDuration = 60;
export const GET = route(async (req) => {
  limit(req, "camps", 30);
  const state = z.coerce.number().refine((n) => STATES.some(([c]) => c === n), "Please choose a state.").parse(new URL(req.url).searchParams.get("state"));
  try {
    const { data, fetchedAt, stale } = await campsInState(state);
    return { camps: data, fetchedAt: new Date(fetchedAt).toISOString(), stale };
  } catch (err) {
    if (err instanceof SourceError) throw new Refuse(503, "The government camp list is not answering right now. Please try again in a minute.");
    throw err;
  }
});
