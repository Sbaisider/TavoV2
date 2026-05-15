import { redirect } from "next/navigation";

/**
 * @deprecated La pagina /app/personal/vetrina è stata rimossa.
 * Redirect verso /app/personal (Panoramica della Customer Area).
 * File mantenuto perché la sandbox non consente di cancellare file;
 * eliminare cartella `vetrina/` in un cleanup successivo.
 */
export default function VetrinaRedirectPage() {
  redirect("/app/personal");
}
