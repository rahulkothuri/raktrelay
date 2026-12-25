import { adminDb } from "../../src/lib/server/db";
import { deliverer } from "../../src/lib/server/deliver";
import { runStep } from "../../src/lib/server/waves";
import { addressOf, from, mailer, mode } from "./mail";

const env = process.env;
const deliver = deliverer({
  on: mode === "true" || mode === "test", site: env.SITE_URL!, email: from ? mailer("email") : undefined, addressOf,
  vapid: mode === "true" && env.PUSH_ON === "true" && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.SITE_URL! } : undefined,
});

/** One turn of the Step Functions loop. `waitSeconds` can be shortened only by someone starting a run from the AWS account, for tests. */
export async function handler(input: { requestId: string; testWaitSeconds?: number }) {
  const r = await runStep(adminDb(), input.requestId, deliver);
  console.log(JSON.stringify({ msg: "step", request: input.requestId, asked: r.asked, done: r.done, wait: r.waitSeconds }));
  return { ...input, done: r.done, waitSeconds: input.testWaitSeconds ?? r.waitSeconds };
}
