import { redirect } from "next/navigation";

/**
 * @deprecated La pagina admin "Richieste piantina" è stata integrata nella nuova
 * pagina unificata `/app/admin/piantine` (tab "Richieste").
 * Redirect per non rompere link/bookmark esistenti. La cartella e il client
 * (`FloorplanRequestsListClient`) restano: il client è ancora referenziato
 * dalla nuova pagina /piantine.
 */
export default function DeprecatedFloorplanRequestsPage() {
  redirect("/app/admin/piantine?tab=richieste");
}
