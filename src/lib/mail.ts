import nodemailer from "nodemailer";

type MailOpts = {
  to: string | string[];   // singolo o array
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
};

const DEV_LOG = (process.env.MAIL_DEV_LOG || "").toLowerCase() === "true";
const MAIL_DISABLED = (process.env.MAIL_DISABLED || "").toLowerCase() === "true";
const IS_PROD = process.env.NODE_ENV === "production";

let _transporter: nodemailer.Transporter | null = null;

function ensureTransporter() {
  if (_transporter) return _transporter;

  if (DEV_LOG || MAIL_DISABLED) {
    // In dev (o quando disabilitato) usiamo un transport JSON finto (tanto non inviamo)
    _transporter = nodemailer.createTransport({ jsonTransport: true });
    return _transporter;
  }

  const host = process.env.MAIL_HOST;
  const port = Number(process.env.MAIL_PORT || 465);
  const secure = String(process.env.MAIL_SECURE || "true") === "true";
  const user = process.env.MAIL_USER;
  const pass = process.env.MAIL_PASS;

  if (!host || !user || !pass) {
    if (!IS_PROD) {
      console.warn(
        "[mail] MAIL_* env mancanti (MAIL_HOST/MAIL_USER/MAIL_PASS). In dev uso jsonTransport (nessun invio)."
      );
      _transporter = nodemailer.createTransport({ jsonTransport: true });
      return _transporter;
    }
    throw new Error("MAIL_* env mancanti: controlla MAIL_HOST, MAIL_USER, MAIL_PASS");
  }

  _transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  return _transporter;
}

function toList(to: string | string[]): string {
  return Array.isArray(to) ? to.join(",") : to;
}

export async function sendMail(opts: MailOpts) {
  if (DEV_LOG) {
    console.log("┌─ MAIL_DEV_LOG ─────────────────────────────");
    console.log("To:      ", opts.to);
    console.log("Subject: ", opts.subject);
    if (opts.text) console.log("Text:    ", opts.text);
    if (opts.html) console.log("HTML:    ", opts.html);
    console.log("└───────────────────────────────────────────");
    return { ok: true as const, dev: true };
  }

  const transporter = ensureTransporter();
  const from = process.env.MAIL_FROM || process.env.MAIL_USER;

  await transporter.sendMail({
    from,
    to: toList(opts.to),
    subject: opts.subject,
    text: opts.text || "",
    html: opts.html,
    replyTo: opts.replyTo,
  });

  return { ok: true as const };
}

export async function sendAdmin(
  subject: string,
  html: string,
  text?: string
) {
  const adminList = (process.env.TAVO_ADMIN_NOTIFY || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const to = adminList.length ? adminList : (process.env.MAIL_USER || "");

  return sendMail({ to, subject, html, text });
}
