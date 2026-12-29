import "server-only";
import nodemailer from "nodemailer";

/** Email works once SMTP_USER and SMTP_PASS are set. The default server is Gmail's. */
export const mailReady = () => !!(process.env.SMTP_USER && process.env.SMTP_PASS);

export async function sendMail(to: string, subject: string, text: string, html: string) {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT) || 465;
  const local = /^(127\.0\.0\.1|localhost)$/.test(host);
  const transport = nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: port !== 465 && !local, auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASS! },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  await transport.sendMail({ from: { name: "DayForge", address: process.env.MAIL_FROM || process.env.SMTP_USER! }, to, subject, text, html });
}
