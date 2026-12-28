import "server-only";

/** Optional phone-call alarms through Twilio. Calls go only to numbers their owner verified and consented to. */
export const phoneReady = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER);
const escape = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function placeCall(to: string, message: string) {
  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const say = `<Say>${escape(message)}</Say><Pause length="1"/>`;
  const res = await fetch(`${process.env.TWILIO_BASE_URL || "https://api.twilio.com"}/2010-04-01/Accounts/${sid}/Calls.json`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}` },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM_NUMBER!, Twiml: `<Response>${say.repeat(3)}</Response>` }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Twilio returned ${res.status}`);
}
