import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { adminDb } from "../../src/lib/server/db";
import { takeDaily } from "../../src/lib/server/cap";
import { deliverer, mayEmail, type Mailer } from "../../src/lib/server/deliver";
import { runStep } from "../../src/lib/server/waves";

const env = process.env, ses = new SESv2Client({});
const from = env.EMAIL_FROM || "", mode = env.ALERTS_ON;
const email: Mailer = async (m) => {
  if (!mayEmail(mode, m.to)) throw new Error("NotAllowedInThisMode");
  if (!(await takeDaily("email"))) throw new Error("DailyEmailCap");
  await ses.send(new SendEmailCommand({
    FromEmailAddress: `RaktRelay <${from}>`, Destination: { ToAddresses: [m.to] }, ConfigurationSetName: env.EMAIL_SET,
    EmailTags: [{ Name: "alert", Value: m.alertId }],
    Content: { Simple: {
      Subject: { Data: m.title, Charset: "UTF-8" }, Body: { Text: { Data: m.text, Charset: "UTF-8" }, Html: { Data: m.html, Charset: "UTF-8" } },
      Headers: [{ Name: "List-Unsubscribe", Value: `<${m.oneClick}>` }, { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" }],
    } },
  }));
};
const deliver = deliverer({
  on: mode === "true" || mode === "test", site: env.SITE_URL!, email: from ? email : undefined,
  addressOf: async (id) => {
    const { data, error } = await createServerAdmin({ baseUrl: `${env.AMPLIFY_BACKEND_URL}/auth` }).getUser({ id });
    if (error) throw new Error(`user ${error.code}`);
    const u = data as { email?: string; user?: { email?: string } } | null;
    return u?.user?.email ?? u?.email ?? null;
  },
  vapid: mode === "true" && env.PUSH_ON === "true" && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.SITE_URL! } : undefined,
});

/** One turn of the Step Functions loop. `waitSeconds` can be shortened only by someone starting a run from the AWS account, for tests. */
export async function handler(input: { requestId: string; testWaitSeconds?: number }) {
  const r = await runStep(adminDb(), input.requestId, deliver);
  console.log(JSON.stringify({ msg: "step", request: input.requestId, asked: r.asked, done: r.done, wait: r.waitSeconds }));
  return { ...input, done: r.done, waitSeconds: input.testWaitSeconds ?? r.waitSeconds };
}
