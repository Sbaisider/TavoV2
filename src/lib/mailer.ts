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
  <p><a href="${verifyUrl}" style="color: #f5b921;">${verifyUrl}</a></p>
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

/**
 * Email di conferma cambio indirizzo email.
 * Spedita al NUOVO indirizzo. L'utente clicca il link e l'email del suo account
 * viene aggiornata.
 */
export type SendEmailChangeVerificationParams = {
  to: string;
  verifyUrl: string;
  displayName?: string;
  currentEmail?: string;
};

export async function sendEmailChangeVerificationEmail(
  params: SendEmailChangeVerificationParams
): Promise<{ sent: boolean; error?: string }> {
  const { to, verifyUrl, displayName, currentEmail } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const subject = "Conferma il cambio email — Tavò";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Conferma cambio email</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>Hai richiesto di cambiare l'indirizzo email del tuo account Tavò${currentEmail ? ` da <strong>${currentEmail}</strong> a <strong>${to}</strong>` : ""}.</p>
  <p>Per confermare clicca il link qui sotto:</p>
  <p><a href="${verifyUrl}" style="color: #f5b921;">${verifyUrl}</a></p>
  <p>Il link scade dopo 1 ora ed è utilizzabile una sola volta. Se non hai richiesto questa modifica, ignora questa email — la tua email resta invariata.</p>
  <p>— Il team Tavò</p>
</body>
</html>`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — email change verification link (dev only):", verifyUrl);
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
      text: `Conferma il cambio email Tavò.\n\nClicca il link: ${verifyUrl}\n\nIl link scade dopo 1 ora.`,
    });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendEmailChangeVerificationEmail failed:", message);
    return { sent: false, error: message };
  }
}

/**
 * Email per password reset.
 * Stesso approccio di sendVerificationEmail: in dev senza SMTP logga il link in console.
 */
export type SendPasswordResetEmailParams = {
  to: string;
  resetUrl: string;
  displayName?: string;
};

export async function sendPasswordResetEmail(
  params: SendPasswordResetEmailParams
): Promise<{ sent: boolean; error?: string }> {
  const { to, resetUrl, displayName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const subject = "Reimposta la tua password — Tavò";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Reimposta password</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>Hai richiesto di reimpostare la password del tuo account Tavò. Clicca il link qui sotto per procedere:</p>
  <p><a href="${resetUrl}" style="color: #f5b921;">${resetUrl}</a></p>
  <p>Il link scade dopo 1 ora ed è utilizzabile una sola volta. Se non hai richiesto questa email, puoi ignorarla — la tua password resta invariata.</p>
  <p>— Il team Tavò</p>
</body>
</html>`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — password reset link (dev only):", resetUrl);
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
      text: `Reimposta la tua password Tavò\n\nClicca il link: ${resetUrl}\n\nIl link scade dopo 1 ora.`,
    });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendPasswordResetEmail failed:", message);
    return { sent: false, error: message };
  }
}

/**
 * Send email when an affiliation request is rejected.
 * If SMTP is configured, sends the email; otherwise no-op (or log in dev).
 */
export type SendAffiliationRejectionParams = {
  to: string;
  displayName?: string;
  clubName?: string | null;
  noteFromAdmin?: string | null;
};

export async function sendAffiliationRejectionEmail(
  params: SendAffiliationRejectionParams
): Promise<{ sent: boolean; error?: string }> {
  const { to, displayName, clubName, noteFromAdmin } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const subject = "Richiesta di affiliazione — Tavò";
  const clubLine = clubName ? ` per "${clubName}"` : "";
  const noteLine = noteFromAdmin?.trim() ? `\n\nNote dal team: ${noteFromAdmin}` : "";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Richiesta affiliazione</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>La tua richiesta di affiliazione${clubLine} non è stata approvata. Puoi inviare una nuova richiesta quando vuoi dalla tua area personale.</p>${noteLine ? `<p>Note dal team: ${noteFromAdmin}</p>` : ""}
  <p>— Il team Tavò</p>
</body>
</html>`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — affiliation rejection email (dev only) to:", to);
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
      text: `Richiesta di affiliazione${clubLine} non approvata. Puoi inviare una nuova richiesta dalla tua area personale.${noteLine}`,
    });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendAffiliationRejectionEmail failed:", message);
    return { sent: false, error: message };
  }
}

/**
 * Send email when an affiliation request is approved.
 * If SMTP is configured, sends the email; otherwise no-op (or log in dev).
 */
export type SendAffiliationApprovalParams = {
  to: string;
  displayName?: string;
  clubName?: string | null;
};

export async function sendAffiliationApprovalEmail(
  params: SendAffiliationApprovalParams
): Promise<{ sent: boolean; error?: string }> {
  const { to, displayName, clubName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const subject = "Affiliazione approvata — Tavò";
  const clubLine = clubName ? ` per "${clubName}"` : "";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Affiliazione approvata</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>La tua richiesta di affiliazione${clubLine} è stata approvata. Puoi ora accedere all'area del tuo locale su Tavò con il tuo account.</p>
  <p>— Il team Tavò</p>
</body>
</html>`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — affiliation approval email (dev only) to:", to);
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
      text: `La tua richiesta di affiliazione${clubLine} è stata approvata. Puoi ora accedere all'area del tuo locale su Tavò con il tuo account.`,
    });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendAffiliationApprovalEmail failed:", message);
    return { sent: false, error: message };
  }
}
