import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { takeDaily } from "../../src/lib/server/cap";
import { mayEmail, type Mailer } from "../../src/lib/server/deliver";

const env = process.env, ses = new SESv2Client({});
export const mode = env.ALERTS_ON, from = env.EMAIL_FROM || "";
/** `budget` is the daily ceiling the emails count towards. */
export const mailer = (budget: "email" | "turns"): Mailer => async (m) => {
  if (!mayEmail(mode, m.to)) throw new Error("NotAllowedInThisMode");
  if (!(await takeDaily(budget))) throw new Error("DailyEmailCap");
  await ses.send(new SendEmailCommand({
    FromEmailAddress: `RaktRelay <${from}>`, Destination: { ToAddresses: [m.to] }, ConfigurationSetName: env.EMAIL_SET,
    EmailTags: [{ Name: m.tag[0], Value: m.tag[1] }],
    Content: { Simple: {
      Subject: { Data: m.title, Charset: "UTF-8" }, Body: { Text: { Data: m.text, Charset: "UTF-8" }, Html: { Data: m.html, Charset: "UTF-8" } },
      Headers: [{ Name: "List-Unsubscribe", Value: `<${m.oneClick}>` }, { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" }],
    } },
  }));
};
export async function addressOf(id: string): Promise<string | null> {
  const { data, error } = await createServerAdmin({ baseUrl: `${env.AMPLIFY_BACKEND_URL}/auth` }).getUser({ id });
  if (error) throw new Error(`user ${error.code}`);
  const u = data as { email?: string; user?: { email?: string } } | null;
  return u?.user?.email ?? u?.email ?? null;
}
