import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { InvitiClient } from "./InvitiClient";

type Props = { searchParams: Promise<{ token?: string }> };

/**
 * Pagina pubblica di accettazione invito (RBAC R3): /inviti?token=...
 * - Senza token → messaggio di errore.
 * - Non autenticato → redirect a /accedi con `next` per tornare qui dopo il login.
 * - Autenticato → componente client che chiama POST /api/invites/accept.
 */
export default async function InvitiPage({ searchParams }: Props) {
  const { token } = await searchParams;
  const cookieStore = await cookies();
  const session = await getSessionFromCookies(cookieStore);

  if (!token) {
    return <InvitiClient state="no-token" />;
  }
  if (!session) {
    const next = `/inviti?token=${encodeURIComponent(token)}`;
    redirect(`/accedi?next=${encodeURIComponent(next)}`);
  }

  return <InvitiClient state="ready" token={token} userEmail={session.email} />;
}
