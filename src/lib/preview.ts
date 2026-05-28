import { cookies } from "next/headers";
import { getSessionFromCookies } from "./auth";

/**
 * Lato Server Component: ritorna true se il viewer ha il cookie preview (set
 * via /preview?key=PREVIEW_KEY) o una session attiva. Stessi due bypass
 * riconosciuti dal middleware del soft launch.
 *
 * Uso tipico: gate-are pezzi di UI marketing (footer, sezioni roadmap, ecc.)
 * che vuoi mostrare solo a te / team / utenti loggati, lasciando le pagine
 * pubbliche più snelle per i visitatori normali.
 *
 *   const isPriv = await isPrivilegedViewer();
 *   ...
 *   {isPriv ? <Footer /> : null}
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SOFT_LAUNCH_REMOVAL_CHECKLIST — quando Tavò sarà pronta e il soft launch
 * finisce, per togliere TUTTO l'apparato (gate pagine + gate UI + rate
 * limit API) ti basta seguire questa checklist. Tutto il codice temporaneo
 * è marcato `SOFT_LAUNCH` per grep.
 *
 *   grep -rn "SOFT_LAUNCH" src/
 *
 * Punti da toccare:
 *
 *   1) src/middleware.ts
 *      → svuotare PUBLIC_PATHS (lasciando solo "/" se vuoi)
 *      → cancellare il blocco "Soft launch gate" finale (le ultime 3-4 righe
 *        sopra il return finale) e tenere solo la logica `/app/*` esistente
 *
 *   2) src/app/preview/route.ts e src/app/preview/exit/route.ts
 *      → cancellare le directory `src/app/preview/`
 *
 *   3) src/lib/preview.ts  (questo file)
 *      → cancellarlo
 *
 *   4) src/app/page.tsx, src/app/servizi/page.tsx, src/app/contatti/page.tsx
 *      → rimuovere import isPrivilegedViewer
 *      → rimuovere `const isPriv = await isPrivilegedViewer();`
 *      → rimuovere i wrap `{isPriv ? ... : null}` lasciando solo il
 *        contenuto della branch positiva (footer + sezione "Dove gira"
 *        diventano sempre visibili)
 *      → tornare a `export default function ...` se vuoi (non più async)
 *
 *   5) Nav + footer pubblici in home/servizi/contatti
 *      → rimettere i link a /discoteche, /prezzi, /registrati, /accedi
 *        dove erano stati tolti (vedi git blame del commit soft-launch)
 *      → CTA in home: ripristinare "Affilia il tuo locale" → /registrati
 *
 *   6) Pagina /contatti
 *      → valutare se promuovere PublicHeader/PublicFooter (oggi componenti
 *        locali in src/app/contatti/page.tsx) a `@/app/components/` per
 *        riusarli, o se tornare al pattern originale di nav inline
 *
 *   7) src/lib/rate-limit.ts e le call-site in src/app/api/auth/*
 *      → rimuovere le righe marcate `SOFT_LAUNCH` (4 endpoint:
 *        login, 2fa/verify, password/forgot, register)
 *      → cancellare src/lib/rate-limit.ts
 *      → opzionale: tenere il rate limit anche fuori soft launch è
 *        comunque buona pratica; se lo tieni, togli solo il commento
 *        `SOFT_LAUNCH` per smarcare il codice come permanente
 *
 *   8) Env vars
 *      → rimuovere PREVIEW_KEY da .env.local / pannello host
 *      → AUTH_SECRET resta (è del sistema auth normale)
 *
 *   9) Memoria
 *      → svuotare project_soft_launch.md (o aggiornarlo con data fine)
 * ─────────────────────────────────────────────────────────────────────────
 */
export async function isPrivilegedViewer(): Promise<boolean> {
  const cookieStore = await cookies();
  if (cookieStore.get("tavo_preview")?.value === "1") return true;
  const session = await getSessionFromCookies(cookieStore);
  return !!session;
}
