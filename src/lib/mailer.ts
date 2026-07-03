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

/**
 * In ambienti non-production, se EMAIL_DEV_OVERRIDE_TO è settata, dirotta TUTTE
 * le email verso quell'indirizzo. Utile quando il provider (es. Resend in
 * modalità testing senza dominio verificato) accetta come destinatario solo
 * l'email dell'account.
 *
 * Il destinatario originale viene preservato come prefisso nel subject così
 * resta chiaro a chi sarebbe stata inviata in produzione.
 *
 * In production la variabile è ignorata: NON deve mai dirottare email reali.
 */
function resolveRecipient(to: string, subject: string): { to: string; subject: string; redirected: boolean } {
  if (process.env.NODE_ENV === "production") {
    return { to, subject, redirected: false };
  }
  const override = process.env.EMAIL_DEV_OVERRIDE_TO?.trim();
  if (!override) {
    return { to, subject, redirected: false };
  }
  if (override.toLowerCase() === to.toLowerCase()) {
    return { to, subject, redirected: false };
  }
  return {
    to: override,
    subject: `[dev → ${to}] ${subject}`,
    redirected: true,
  };
}

export type SendVerificationEmailParams = {
  to: string;
  verifyUrl: string;
  displayName?: string;
};

export async function sendVerificationEmail(params: SendVerificationEmailParams): Promise<{ sent: boolean; error?: string }> {
  const { to: originalTo, verifyUrl, displayName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Verifica il tuo indirizzo email — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: verification email per", originalTo, "→ inviata a", to);
  }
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
  const { to: originalTo, verifyUrl, displayName, currentEmail } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Conferma il cambio email — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: email change verification per", originalTo, "→ inviata a", to);
  }
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Conferma cambio email</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>Hai richiesto di cambiare l'indirizzo email del tuo account Tavò${currentEmail ? ` da <strong>${currentEmail}</strong> a <strong>${originalTo}</strong>` : ""}.</p>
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
  const { to: originalTo, resetUrl, displayName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Reimposta la tua password — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: password reset per", originalTo, "→ inviata a", to);
  }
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
 * Send confirmation email when a user submits an affiliation request.
 * Sent from the configured noreply address to the requester to confirm receipt.
 * If SMTP is configured, sends the email; otherwise no-op (or log in dev).
 */
export type SendAffiliationRequestReceivedParams = {
  to: string;
  displayName?: string;
  clubName: string;
  city?: string | null;
  address?: string | null;
};

export async function sendAffiliationRequestReceivedEmail(
  params: SendAffiliationRequestReceivedParams
): Promise<{ sent: boolean; error?: string }> {
  const { to: originalTo, displayName, clubName, city, address } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Richiesta di affiliazione ricevuta — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: affiliation request received per", originalTo, "→ inviata a", to);
  }
  const locationParts = [city?.trim(), address?.trim()].filter(Boolean) as string[];
  const locationLine = locationParts.length > 0 ? locationParts.join(" — ") : null;
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Richiesta affiliazione ricevuta</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>Abbiamo ricevuto la tua richiesta di affiliazione per <strong>${clubName}</strong>${locationLine ? ` (${locationLine})` : ""}.</p>
  <p>Il nostro team la esaminerà a breve. Riceverai una nuova email non appena ci sarà un aggiornamento.</p>
  <p>Questa è una notifica automatica, non rispondere a questa email.</p>
  <p>— Il team Tavò</p>
</body>
</html>`;
  const text = `Abbiamo ricevuto la tua richiesta di affiliazione per "${clubName}"${locationLine ? ` (${locationLine})` : ""}.\n\nIl nostro team la esaminerà a breve. Riceverai una nuova email non appena ci sarà un aggiornamento.\n\nQuesta è una notifica automatica, non rispondere a questa email.\n\n— Il team Tavò`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — affiliation request received email (dev only) to:", to);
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
      text,
      replyTo: from,
    });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendAffiliationRequestReceivedEmail failed:", message);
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
  const { to: originalTo, displayName, clubName, noteFromAdmin } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Richiesta di affiliazione — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: affiliation rejection per", originalTo, "→ inviata a", to);
  }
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
  const { to: originalTo, displayName, clubName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Affiliazione approvata — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: affiliation approval per", originalTo, "→ inviata a", to);
  }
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

/* ============================================================
 * Email transazionali — Richiesta piantina
 * ============================================================ */

export type SendFloorplanRequestReceivedParams = {
  to: string;
  displayName?: string;
  clubName?: string | null;
};

/**
 * Email di conferma "ricezione" inviata al club richiedente subito dopo il submit
 * della richiesta piantina. Fire-and-forget pattern.
 */
export async function sendFloorplanRequestReceivedEmail(
  params: SendFloorplanRequestReceivedParams
): Promise<{ sent: boolean; error?: string }> {
  const { to: originalTo, displayName, clubName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Richiesta piantina ricevuta — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: floorplan request received per", originalTo, "→ inviata a", to);
  }
  const clubLine = clubName ? ` per "${clubName}"` : "";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Richiesta piantina ricevuta</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>Abbiamo ricevuto la tua richiesta di piantina${clubLine}.</p>
  <p>Il nostro team la esaminerà a breve. Riceverai una nuova email non appena ci sarà un aggiornamento.</p>
  <p>Questa è una notifica automatica, non rispondere a questa email.</p>
  <p>— Il team Tavò</p>
</body>
</html>`;
  const text = `Abbiamo ricevuto la tua richiesta di piantina${clubLine}.\n\nIl nostro team la esaminerà a breve. Riceverai una nuova email non appena ci sarà un aggiornamento.\n\nQuesta è una notifica automatica, non rispondere a questa email.\n\n— Il team Tavò`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — floorplan request received email (dev only) to:", to);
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
    await transporter.sendMail({ from, to, subject, html, text, replyTo: from });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendFloorplanRequestReceivedEmail failed:", message);
    return { sent: false, error: message };
  }
}

export type SendFloorplanRequestApprovedParams = {
  to: string;
  displayName?: string;
  clubName?: string | null;
};

/**
 * Email inviata al club richiedente quando il platform admin approva la richiesta piantina.
 */
export async function sendFloorplanRequestApprovedEmail(
  params: SendFloorplanRequestApprovedParams
): Promise<{ sent: boolean; error?: string }> {
  const { to: originalTo, displayName, clubName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Piantina approvata — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: floorplan approved per", originalTo, "→ inviata a", to);
  }
  const clubLine = clubName ? ` per "${clubName}"` : "";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Piantina approvata</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>La tua richiesta di piantina${clubLine} è stata approvata. Puoi consultarla dalla sezione <strong>Piantine</strong> dell'area locale.</p>
  <p>— Il team Tavò</p>
</body>
</html>`;
  const text = `La tua richiesta di piantina${clubLine} è stata approvata. Puoi consultarla dalla sezione Piantine dell'area locale.\n\n— Il team Tavò`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — floorplan approved email (dev only) to:", to);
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
    await transporter.sendMail({ from, to, subject, html, text });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendFloorplanRequestApprovedEmail failed:", message);
    return { sent: false, error: message };
  }
}

export type SendFloorplanRequestRejectedParams = {
  to: string;
  displayName?: string;
  clubName?: string | null;
  noteFromAdmin?: string | null;
};

/**
 * Email inviata al club richiedente quando il platform admin rifiuta la richiesta piantina.
 */
export async function sendFloorplanRequestRejectedEmail(
  params: SendFloorplanRequestRejectedParams
): Promise<{ sent: boolean; error?: string }> {
  const { to: originalTo, displayName, clubName, noteFromAdmin } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, "Richiesta piantina — Tavò");
  if (redirected) {
    console.log("[mailer] dev override: floorplan rejected per", originalTo, "→ inviata a", to);
  }
  const clubLine = clubName ? ` per "${clubName}"` : "";
  const noteLine = noteFromAdmin?.trim() ? `\n\nNote dal team: ${noteFromAdmin}` : "";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Richiesta piantina</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao${displayName ? ` ${displayName}` : ""},</p>
  <p>La tua richiesta di piantina${clubLine} non è stata approvata. Puoi inviarne una nuova dalla sezione <strong>Piantine</strong> dell'area locale.</p>${
    noteFromAdmin?.trim() ? `<p>Note dal team: ${noteFromAdmin}</p>` : ""
  }
  <p>— Il team Tavò</p>
</body>
</html>`;
  const text = `La tua richiesta di piantina${clubLine} non è stata approvata. Puoi inviarne una nuova dalla sezione Piantine dell'area locale.${noteLine}\n\n— Il team Tavò`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — floorplan rejected email (dev only) to:", to);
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
    await transporter.sendMail({ from, to, subject, html, text });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendFloorplanRequestRejectedEmail failed:", message);
    return { sent: false, error: message };
  }
}

/* ============================================================
 * Email transazionale — Invito a un club (RBAC team)
 * ============================================================ */

export type SendInviteEmailParams = {
  to: string;
  inviteLink: string;
  clubName: string;
  /** Ruolo in italiano già formattato (es. "Manager"). */
  roleLabel: string;
  /** Nome di chi ha inviato l'invito (opzionale). */
  inviterName?: string;
};

/**
 * Invito a entrare in un club come membro dello staff. L'utente clicca il link,
 * accede (o registra un account con la STESSA email a cui ha ricevuto l'invito)
 * e accetta. Best-effort come gli altri invii: in dev senza SMTP logga il link.
 */
export async function sendInviteEmail(
  params: SendInviteEmailParams
): Promise<{ sent: boolean; error?: string }> {
  const { to: originalTo, inviteLink, clubName, roleLabel, inviterName } = params;
  const from = process.env.SMTP_FROM || "Tavò <noreply@tavo.local>";
  const { to, subject, redirected } = resolveRecipient(originalTo, `Invito a ${clubName} — Tavò`);
  if (redirected) {
    console.log("[mailer] dev override: invito club per", originalTo, "→ inviata a", to);
  }
  const inviterLine = inviterName ? ` da ${inviterName}` : "";
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Invito a ${clubName}</title></head>
<body style="font-family: system-ui, sans-serif; line-height: 1.6; color: #333; max-width: 520px; margin: 0 auto;">
  <p>Ciao,</p>
  <p>Hai ricevuto un invito${inviterLine} a entrare in <strong>${clubName}</strong> su Tavò come <strong>${roleLabel}</strong>.</p>
  <p>Per accettare, clicca il link qui sotto. Se non hai ancora un account, registrati con <strong>questo stesso indirizzo email</strong>.</p>
  <p><a href="${inviteLink}" style="color: #f5b921;">${inviteLink}</a></p>
  <p>L'invito scade tra 7 giorni ed è utilizzabile una sola volta. Se non ti aspettavi questa email, puoi ignorarla.</p>
  <p>— Il team Tavò</p>
</body>
</html>`;
  const text = `Hai ricevuto un invito${inviterLine} a entrare in "${clubName}" su Tavò come ${roleLabel}.\n\nAccetta dal link (registrati con questo stesso indirizzo email se non hai un account):\n${inviteLink}\n\nL'invito scade tra 7 giorni ed è utilizzabile una sola volta.\n\n— Il team Tavò`;

  if (!hasSmtpConfig()) {
    if (process.env.NODE_ENV === "production") {
      return { sent: false, error: "SMTP not configured" };
    }
    console.log("[mailer] SMTP not configured — invite link (dev only):", inviteLink);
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
    await transporter.sendMail({ from, to, subject, html, text });
    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[mailer] sendInviteEmail failed:", message);
    return { sent: false, error: message };
  }
}
