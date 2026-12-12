// Gmail send (SMTP) and read (IMAP) using an App Password.
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { env } from "./config";
import { db } from "./db";

export interface Incoming {
  id: string;
  from: string;
  subject: string;
  text: string;
  date: string;
  messageId?: string;
  authFailed: boolean;
}

export async function sendMail(opts: {
  to: string[];
  subject: string;
  html: string;
  text: string;
  inReplyTo?: string;
  log?: { category?: string; summary: string };
}) {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: env.gmailUser, pass: env.gmailAppPassword },
  });
  await transport.sendMail({
    from: `Anchorline News Pilot <${env.gmailUser}>`,
    to: opts.to.join(", "),
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
    ...(opts.inReplyTo ? { inReplyTo: opts.inReplyTo, references: opts.inReplyTo } : {}),
  });
  await db.addEmail({
    at: new Date().toISOString(),
    direction: "out",
    from: env.gmailUser,
    to: opts.to.join(", "),
    subject: opts.subject,
    category: opts.log?.category,
    summary: opts.log?.summary ?? "",
  });
}

/** Reads recent inbox messages that have not been processed yet. */
export async function fetchNewMail(sinceDays = 4, max = 25): Promise<Incoming[]> {
  const processed = new Set(await db.processedMail());
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: env.gmailUser, pass: env.gmailAppPassword },
    logger: false,
  });
  await client.connect();
  const out: Incoming[] = [];
  const lock = await client.getMailboxLock("INBOX");
  try {
    // Only look at mail from the authorised command senders, so the rest of the inbox
    // (which may be a personal mailbox) is never read, stored or shown.
    const since = new Date(Date.now() - sinceDays * 864e5);
    const senders = env.commandFrom;
    const query =
      senders.length === 1
        ? { since, from: senders[0] }
        : { since, or: senders.map((from) => ({ from })) };
    const found = senders.length ? await client.search(query, { uid: true }) : [];
    const uids = (found || []).slice(-80);
    for (const uid of uids) {
      if (out.length >= max) break;
      const msg = await client.fetchOne(String(uid), { source: true, envelope: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const id = msg.envelope?.messageId || `uid-${uid}`;
      if (processed.has(id)) continue;
      const parsed = await simpleParser(msg.source);
      const from = (parsed.from?.value?.[0]?.address ?? "").toLowerCase();
      if (from === env.gmailUser.toLowerCase()) {
        await db.addProcessedMail(id);
        continue;
      }
      const authHeader = String(parsed.headers.get("authentication-results") ?? "");
      out.push({
        id,
        from,
        subject: parsed.subject ?? "(no subject)",
        text: (parsed.text ?? "").replace(/\n>.*$/gm, "").slice(0, 6000),
        date: (parsed.date ?? new Date()).toISOString(),
        messageId: msg.envelope?.messageId,
        authFailed: /dmarc=fail|spf=fail/i.test(authHeader) && !/dmarc=pass/i.test(authHeader),
      });
    }
  } finally {
    lock.release();
    await client.logout().catch(() => undefined);
  }
  return out;
}
