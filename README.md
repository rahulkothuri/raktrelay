# RaktRelay

RaktRelay helps a family in India find blood. It checks live stock at licensed blood centres, asks matching donors nearby, and shows the family who is coming on one shared page.
Built for the AWS "Amplify Your Ideas" competition, Social good category.

**Try it:** https://blood-finder.amplify.app

## What works

- **Find blood:** live stock from the government portal eRaktKosh, ranked by distance, how fresh the listing is, and compatible groups.
- **Ask donors:** matching donors within 5 km, then 15, then 40. Donors who gave recently, are paused, or are in quiet hours are left alone.
- **Live page:** one private link for the family, updated as donors answer.
- **Donor page:** next safe date, donation history, travel distance, quiet hours, and one-tap account deletion.
- **Voice helper:** press Talk and say what you need in Hindi or English. It answers aloud from the same live data and shows the centres on screen.
- **Blood camps:** the government list for every state, by day and district.
- **Host a camp:** works out the team and beds from the Drugs Rules, finds the nearest government, Red Cross and charitable blood centres to call, lets people choose an hour, and prints a poster. A camp shows as confirmed only after the organiser says a licensed centre agreed.
- **Thalassemia circles:** a small group of donors takes turns for one child. `src/lib/circle.ts` plans a year of turns from fixed rules (safe gap, blood group, fresh blood), moves a turn on when someone says no, and shows how long the child is covered. Donors get one email a week before they can give and one when it is time (`src/lib/server/remind.ts`, run twice a day). Sources: TIF guidelines (2021) and India's hemoglobinopathies guidelines (2016).
- **Daily stock record:** totals per state and group, kept for spotting shortages later.

Donors are asked by email and on their own page. Phone notifications are built but switched off (`PushOn`).

The engine setting `AlertsOn` has three values: `false` sends nothing, `test` can reach only the AWS mailbox simulator, `true` emails donors. To stop all emails at once, set it back to `false`, and set `ALERTS_ON=false` for the site so its notes match. Emails stop by themselves for an address that bounces or complains, carry a one-click unsubscribe, and are capped at 300 a day, with a separate limit of 200 for circle reminders.

## Voice helper

The browser opens a private address that works for one minute (`/api/voice`), then talks to our own Node.js program on Bedrock AgentCore in Mumbai. That program passes the sound to Amazon Nova 2.5 Sonic in Tokyo, the nearest region that has the model, and runs its two lookups: blood stock near a place, and camps in a city or state. It cannot contact donors.

- Speech is not recorded or stored. Logs hold only the length, token counts and cost of a call.
- A call ends after 5 minutes, or after a minute of silence. All calls together stop at 30 minutes a day (`src/lib/server/cap.ts`).
- Calls measured in testing cost about 2 US cents a minute for the model.
- It gives no medical advice, and sends emergencies to 108.

To deploy a change: `node engine/build.mjs`, then `engine/pack-voice.sh HISTORY_BUCKET`, then `sam deploy` with the printed key as `VoiceCode`. An empty `VoiceCode` removes the voice helper. After the first deploy, keep its logs for 30 days only: `aws logs put-retention-policy --retention-in-days 30 --log-group-name /aws/bedrock-agentcore/runtimes/VOICE_ID-DEFAULT`.

## Donor rules

Fixed in `src/lib/matching.ts` and tested, never decided by an AI model. The blood centre always has the final say.

- 90 days between whole blood donations for men, 120 for women
- Age 18 to 65; a first-time donor or a platelet or plasma donor cannot be over 60
- At least 45 kg, or 50 kg for platelets and plasma collected by machine (we tell the donor, the centre checks)

They follow the Drugs Rules, Schedule F (G.S.R. 166(E), 11 March 2020) and the health ministry's *Guidelines for Voluntary Blood Donation*, with criteria approved in December 2024.

## AWS services

| Service | Used for |
| --- | --- |
| Amplify | Hosting, Postgres database, sign-in by email code |
| Step Functions | One run per request: ask, wait, widen |
| Bedrock | Amazon Nova 2.5 Sonic, the voice that listens and speaks |
| Bedrock AgentCore | Runs the voice helper, one small machine per call |
| Lambda | Donor steps, daily record, signed calls for maps and place search |
| Location Service | Hospital search, map pictures, corrected centre positions |
| EventBridge | Starts the daily stock record and the circle reminders, passes on bounced emails |
| S3 | Keeps the full daily stock record |
| CloudWatch | Logs and failure alarms |
| SES | Donor emails from our own sender |

## Built with the AWS Agent Toolkit

RaktRelay was built with Claude Code and the **AWS Amplify skill** from the [AWS Agent Toolkit](https://github.com/aws/agent-toolkit-for-aws). The skill was installed on 24 December 2026, before the first deploy:

    npx skills add https://github.com/aws/agent-toolkit-for-aws/tree/main/skills --skill aws-amplify --agent claude-code

- [`skills-lock.json`](skills-lock.json) records the source and checksum of the installed skill.
- [`.claude/skills/aws-amplify`](.claude/skills/aws-amplify) holds the skill itself, as the coding agent read it.

What the skill guided:

| Part of the app | Where to look |
| --- | --- |
| Amplify Gen 3 app with preview and production environments | [`amplify.jsonc`](amplify.jsonc) |
| Sign-in by email code, without passwords | [`amplify.jsonc`](amplify.jsonc) |
| Postgres tables and access rules | [`migrations/`](migrations) |
| Local database and test inbox, then deploys | [Run it](#run-it) |

## Run it

Needs Node.js 22.12 or later, Docker, and the AWS CLI with Amplify Gen 3.

    npm install
    aws amplifygen3 local run --port 3101

That starts a local database, a test inbox for sign-in codes, and the site at http://localhost:3000. Maps and hospital search need AWS access; run the engine locally for them:

    node engine/build.mjs
    AWS_PROFILE=... AWS_REGION=ap-south-1 node engine/local.mjs

`.env.local` needs `ENGINE_URL=http://127.0.0.1:3199` and an `ENGINE_SECRET` of at least 32 characters.

Checks: `npm run typecheck`, `npm test`, `npm run test:local` (needs the local stack), `npm run test:live` (calls the real portal), `npm run build`.

## Code map

- `src/lib/blood.ts`, `src/lib/matching.ts`: compatibility, safe gaps, distances and quiet hours. Plain tested rules. No AI decides who gives to whom.
- `src/lib/eraktkosh.ts`, `search.ts`, `camps.ts`: government data and ranking.
- `src/lib/server/waves.ts`: one step of asking donors.
- `engine/src/voice`: the voice helper. `tools.ts` holds its instructions and lookups.
- `src/app/api`: the website's own API. `engine/`: the AWS alert engine (SAM). `migrations/`: tables and access rules.

## Privacy

Donor areas are rounded to about 1 km. A donor's first name appears only after they say yes, and a phone number only if they type it, only to the person who asked, and only while the request is open. Every table has row level security.

## Limits

eRaktKosh has no published API and can change without notice. Centres enter their own stock, so always phone first. About a third of the portal's map positions are missing or shared placeholders; most of those with stock were looked up again, and town-level ones are marked "About".
The blood centre always checks the donor and cross-matches the blood. This is an independent project, not a government or medical service.
