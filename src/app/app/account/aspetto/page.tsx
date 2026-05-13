import { redirect } from "next/navigation";

/**
 * Sezione Aspetto rimossa. Redirect verso /app/account.
 * I file restano in repository perche' la sandbox non puo' eliminarli; in un
 * cleanup successivo si possono cancellare a mano:
 *   - src/app/app/account/aspetto/page.tsx
 *   - src/app/app/account/aspetto/AspettoClient.tsx
 */
export default function AspettoRedirectPage() {
  redirect("/app/account");
}
