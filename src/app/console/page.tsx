// src/app/console/page.tsx
import { redirect } from "next/navigation";
import { readSession } from "@/lib/auth";

export default async function ConsoleRoot() {
  // Usa readSession() per uniformità (legge SESSION_COOKIE e decodifica)
  const session = await readSession();

  if (!session) {
    // Cookie non presente o decode fallito → redirect con reason
    redirect("/console/login?reason=invalid_token");
  }

  // Sessione valida: verifica se ha tenant selezionato
  // Se non è platform admin e non ha tid, redirect a select-tenant
  if (!session.isPlatformAdmin && !session.tid) {
    redirect("/console/select-tenant");
  }

  // Redirect in base a ruolo
  if (session.isPlatformAdmin) {
    redirect("/console/admin");
  } else {
    redirect("/console/app");
  }
}
