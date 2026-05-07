"use client";

import styles from "../auth.module.css";

type Props = {
  intent: "login" | "register";
  /** Path interno dove tornare dopo login OAuth (default: /app). */
  redirectTo?: string;
};

/**
 * Bottoni "Continua con Google / Apple / Microsoft".
 * Ogni bottone fa un GET a /api/auth/oauth/<provider>/start che redirige al provider.
 *
 * I bottoni sono SEMPRE renderizzati (non dipendono da env runtime per evitare
 * differenze di server/client rendering): il backend a /start risponde con un
 * redirect a /accedi?oauth_error=PROVIDER_NOT_CONFIGURED se il provider non e'
 * configurato lato server, e la UI mostra il messaggio.
 */
export default function OAuthButtons({ intent, redirectTo }: Props) {
  function startUrl(provider: "google" | "apple" | "microsoft") {
    const params = new URLSearchParams({ intent });
    if (redirectTo) params.set("redirect", redirectTo);
    return `/api/auth/oauth/${provider}/start?${params.toString()}`;
  }

  return (
    <div className={styles.oauthGroup}>
      <a href={startUrl("google")} className={styles.oauthBtn} aria-label="Continua con Google">
        <GoogleIcon />
        <span>Continua con Google</span>
      </a>
      <a href={startUrl("apple")} className={styles.oauthBtn} aria-label="Continua con Apple">
        <AppleIcon />
        <span>Continua con Apple</span>
      </a>
      <a href={startUrl("microsoft")} className={styles.oauthBtn} aria-label="Continua con Microsoft">
        <MicrosoftIcon />
        <span>Continua con Microsoft</span>
      </a>
    </div>
  );
}

function GoogleIcon() {
  // Multicolor Google "G" (versione semplificata, conforme alle brand guideline).
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.49h4.84a4.14 4.14 0 0 1-1.8 2.71v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.81 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A8.99 8.99 0 0 0 9 18z" />
      <path fill="#FBBC04" d="M3.97 10.71A5.41 5.41 0 0 1 3.68 9c0-.59.1-1.17.29-1.71V4.96H.96A8.99 8.99 0 0 0 0 9c0 1.45.35 2.82.96 4.04l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A8.99 8.99 0 0 0 9 0 8.99 8.99 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden>
      <path d="M14.32 9.51c-.02-2.05 1.67-3.04 1.75-3.09-.95-1.39-2.43-1.58-2.96-1.6-1.26-.13-2.46.74-3.1.74-.65 0-1.63-.72-2.69-.7-1.38.02-2.66.8-3.37 2.04-1.44 2.49-.37 6.18 1.03 8.21.69.99 1.5 2.1 2.57 2.06 1.04-.04 1.43-.66 2.68-.66s1.6.66 2.69.64c1.11-.02 1.82-1 2.5-1.99.79-1.14 1.11-2.25 1.13-2.31-.03-.01-2.16-.83-2.18-3.29zM12.4 3.34c.57-.69.96-1.65.85-2.61-.83.04-1.83.55-2.42 1.24-.53.61-.99 1.59-.87 2.53.93.07 1.87-.47 2.44-1.16z" />
    </svg>
  );
}

function MicrosoftIcon() {
  // 4 quadrati Microsoft (palette ufficiale).
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <rect x="1" y="1" width="7.5" height="7.5" fill="#F25022" />
      <rect x="9.5" y="1" width="7.5" height="7.5" fill="#7FBA00" />
      <rect x="1" y="9.5" width="7.5" height="7.5" fill="#00A4EF" />
      <rect x="9.5" y="9.5" width="7.5" height="7.5" fill="#FFB900" />
    </svg>
  );
}
