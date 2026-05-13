# Setup auth — checklist finale per chiusura /registrati e /accedi

Guida per configurare i provider OAuth (Google, Apple, Microsoft) e l'invio email
per i flussi di verifica email, password reset, e marketing opt-in.

## Quick checklist (da fare prima del lancio)

- [ ] **DB**: `npm run db:migrate` (applica `0040_oauth_and_password_reset` e `0041_marketing_opt_in`).
- [ ] **Typecheck**: `npm run typecheck:scoped` deve passare senza errori.
- [ ] **Env**: `.env.local` popolato con `AUTH_SECRET` (>= 32 char), `AUTH_ENC_KEY` (>= 32 char hex), `NEXT_PUBLIC_APP_URL`.
- [ ] **SMTP** configurato (Resend/Postmark/SendGrid/Brevo): senza, le email di verifica e reset password sono solo loggate in dev e falliscono silenziosamente in prod.
- [ ] **Google OAuth** registrato e popolato in `.env.local` (vedi sotto). Bottone "Continua con Google" funzionante end-to-end.
- [ ] **Microsoft OAuth** registrato (opzionale ma consigliato per clienti aziendali).
- [ ] **Apple OAuth** registrato (richiede dominio HTTPS pubblico, rimanda al lancio se in dev locale).
- [ ] **Termini e Privacy**: i contenuti di `src/app/(legal)/{termini,privacy}/page.tsx` sono **DRAFT**. Farli revisionare da un legale prima della pubblicazione live.
- [ ] **Test end-to-end manuale** sui flussi: registrazione → email verifica → login → 2FA → password forgot/reset → OAuth login → /app/account modifiche profilo → unlink provider OAuth → soft-delete account.



## SMTP (verifica email + password reset)

Senza SMTP configurato il sistema **logga il link** su console in dev e **fallisce
silenziosamente** in produzione. Per attivare l'invio reale:

```env
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=apikey-or-username
SMTP_PASS=your-password
SMTP_SECURE=false           # true se usi porta 465
SMTP_FROM="Tavò <noreply@tuodominio.it>"
```

Provider compatibili (qualunque SMTP standard): Resend, SendGrid, Postmark,
Mailgun, AWS SES, Brevo (ex Sendinblue), un Postfix self-hosted, ecc.

## Google OAuth

1. Vai su [Google Cloud Console — APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Crea un nuovo progetto se non ne hai uno.
3. Configura il **OAuth consent screen**:
   - Tipo: External (a meno che tu non sia su Google Workspace).
   - Compila app name, user support email, logo, dominio autorizzato.
   - Scopes: `email`, `profile`, `openid` (nessun scope sensibile).
   - Test users: aggiungi le email che useranno l'app finché lo stato è "Testing".
4. Crea credenziali → **OAuth client ID**:
   - Application type: **Web application**.
   - Authorized JavaScript origins: `https://tuodominio.it` (e `http://localhost:3000` per dev).
   - Authorized redirect URIs:
     - `https://tuodominio.it/api/auth/oauth/google/callback`
     - `http://localhost:3000/api/auth/oauth/google/callback`
5. Copia Client ID e Client Secret in `.env.local`:

```env
GOOGLE_OAUTH_CLIENT_ID=123456-abc.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=GOCSPX-...
```

Tempo: ~30 minuti. Costo: gratuito.

## Microsoft OAuth (Azure AD / Microsoft consumer)

1. Vai su [portal.azure.com](https://portal.azure.com) → **Microsoft Entra ID** (ex Azure AD) → **App registrations** → **New registration**.
2. Configura:
   - Name: "Tavò".
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts** (per accettare sia account di lavoro che personali).
   - Redirect URI: Web → `https://tuodominio.it/api/auth/oauth/microsoft/callback`.
3. Aggiungi un secondo redirect URI per dev: `http://localhost:3000/api/auth/oauth/microsoft/callback`.
4. Vai in **Certificates & secrets** → **New client secret** → copia il **Value** (non l'ID).
5. Vai in **API permissions** → assicurati di avere `openid`, `email`, `profile` (default).
6. In **Overview** copia **Application (client) ID**.
7. In `.env.local`:

```env
MICROSOFT_OAUTH_CLIENT_ID=00000000-0000-0000-0000-000000000000
MICROSOFT_OAUTH_CLIENT_SECRET=<il-Value-non-l-ID>
MICROSOFT_OAUTH_TENANT_ID=common
```

`MICROSOFT_OAUTH_TENANT_ID`:
- `common` → accetta sia account personali che organizzativi (consigliato per B2C/B2B mixed).
- `consumers` → solo account Microsoft personali.
- `<tenant-id>` → solo organizzazione specifica.

Tempo: ~20 minuti. Costo: gratuito.

## Apple OAuth (Sign in with Apple)

Il più scocciante. Serve un Apple Developer Program account (99 USD/anno).
Se pubblichi un'app iOS che fa già login con email/password, **Sign in with Apple
è obbligatorio** per regola App Store — quindi questa spesa è dovuta a prescindere.

1. Vai su [developer.apple.com → Certificates, Identifiers & Profiles → Identifiers](https://developer.apple.com/account/resources/identifiers/list).
2. Crea un **App ID** se non ne hai uno (per la tua app principale): abilita "Sign in with Apple".
3. Crea uno **Services ID** nuovo (questo è il `client_id` per il web):
   - Description: "Tavò Web".
   - Identifier: `it.tavo.web` (formato reverse-DNS).
   - Abilita "Sign in with Apple" → Configure:
     - Primary App ID: scegli l'App ID creato sopra.
     - Domains and Subdomains: `tuodominio.it` (no `http://`, no path).
     - Return URLs: `https://tuodominio.it/api/auth/oauth/apple/callback`.
   - Apple non accetta `localhost` né `http://` qui — per testare in dev devi
     passare da un tunnel HTTPS pubblico (ngrok / cloudflared) e registrare quel
     dominio temporaneo come Return URL.
4. Crea una **Key** in Keys → +:
   - Key Name: "Tavò Sign in with Apple".
   - Abilita "Sign in with Apple" → Configure → seleziona l'App ID primario.
   - Scarica il file **.p8** (puoi farlo solo UNA volta).
   - Annota il **Key ID** (10 caratteri).
5. Annota il **Team ID** (in alto a destra del developer account, 10 caratteri).
6. In `.env.local`:

```env
APPLE_OAUTH_CLIENT_ID=it.tavo.web
APPLE_OAUTH_TEAM_ID=ABCDE12345
APPLE_OAUTH_KEY_ID=XYZW67890
APPLE_OAUTH_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIGTAgEAMBMGByqGSM49AgEGCCqGSM49...\n-----END PRIVATE KEY-----\n"
```

La private key può avere `\n` letterali (la normalizzazione è gestita in
`src/lib/oauth/providers.ts → generateAppleClientSecret`).

Tempo: ~60-90 minuti (la prima volta). Costo: 99 USD/anno per Apple Developer Program.

## Test del flusso

In dev, dopo aver popolato `.env.local`:

```bash
npm run db:migrate
npm run dev
```

Vai su `http://localhost:3000/accedi` o `/registrati` — i bottoni "Continua con
Google / Apple / Microsoft" sono sempre visibili. Se un provider non è configurato,
cliccare il bottone reindirizza a `/accedi?oauth_error=PROVIDER_NOT_CONFIGURED`
con un messaggio per l'utente.

## Linking policy

Default: **auto-link su email verificata**.

- Se un utente esistente (verificato) clicca "Continua con Google" sulla stessa
  email → l'account OAuth viene collegato automaticamente.
- Se l'utente esistente NON è verificato → blocco con messaggio "verifica email prima".
- Se il provider non ha verificato l'email → blocco con messaggio dedicato.
- Se l'utente non esiste → creazione nuovo account, email già verificata,
  password placeholder (l'utente può poi impostarla via `/password/dimenticata`).

Per gli utenti registrati solo via OAuth, `users.password_hash` contiene
`oauth-only:noop` — `bcrypt.compare` ritorna sempre false su questo valore,
quindi è impossibile fare login email/password su questi account finché
l'utente non imposta una password.

## Password reset

Pagine pubbliche:

- `/password/dimenticata` — form email → POST `/api/auth/password/forgot`.
- `/password/reset?token=...` — form nuova password → POST `/api/auth/password/reset`.

Il token è random (32 byte hex), salvato in DB come SHA-256 hash, valido 1 ora,
monouso. Dopo un reset andato a buon fine: tutti gli altri token reset
dell'utente sono invalidati e il lockout viene resettato.
