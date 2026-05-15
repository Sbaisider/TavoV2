import { redirect } from "next/navigation";

/**
 * @deprecated La pagina admin "Assegnazioni layout" è stata integrata nella nuova
 * pagina unificata `/app/admin/piantine` (tab "Assegnazioni").
 * Redirect per non rompere link/bookmark esistenti. La cartella e il client
 * (`FloorplanAssignmentsClient`) restano: il client è ancora referenziato
 * dalla nuova pagina /piantine.
 */
export default function DeprecatedFloorplanAssignmentsPage() {
  redirect("/app/admin/piantine?tab=assegnazioni");
}
