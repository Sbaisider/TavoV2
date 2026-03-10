/**
 * Mailer — send verification emails via SMTP.
 * In dev, if SMTP is not configured, log the link to console instead of failing.
 */
import nodemailer from "nodemailer";

const ENV_KEYS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"] as const;

function hasSmtpConfig(): boolean {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT;
  return Boolean(host && port);
}

export type SendVerificationEmailParams = {
  to: string;
  verifyUrl: string;
  displayName?: string;
};

export async function sendVerificationEmail(params: SendVerificationEmailParams): Promise<{ sent: boolean; error?: string }> {
  const { to, verifyUrl, displayName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const subject = "Verifica il tuo indirizzo email — Tavò";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Verifica email</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>Per completare la registrazione su Tavò, clicca il link qui sotto per verificare il tuo indirizzo email:</p>
  <p><a href="${verifyUrl}" style="color: #d4af37;">${verifyUrl}</a></p>
  <p>Il link scade dopo 24 ore. Se non hai richiesto questa email, puoi ignorarla.</p>
  <p>— Il team Tavò</p>
</body>
</html>`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — verification link (dev only):", verifyUrl);
    return { sent: true };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT),
      secure: process.env.SMTP_SECURE === "true",
      auth:
        process.env.SMTP_USER && process.env.SMTP_PASS
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
    });
    await transporter.sendMail({
      from,
      to,
      subject,
      html,
      text: `Verifica il tuo indirizzo email — Tavò\n\nClicca il link per verificare: ${verifyUrl}\n\nIl link scade dopo 24 ore.`,
    });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendVerificationEmail failed:", message);
    return { sent: false, error: message };
  }
}
