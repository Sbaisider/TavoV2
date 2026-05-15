import { redirect } from "next/navigation";

/**
 * @deprecated La pagina admin "Libreria layout globali" è stata integrata nella
 * nuova pagina unificata `/app/admin/piantine` (tab "Piantine create").
 * Redirect per non rompere link/bookmark esistenti. La cartella e il client
 * (`FloorplanLibraryClient`) restano: il client è ancora referenziato dalla
 * nuova pagina /piantine.
 */
export default function DeprecatedFloorplanLibraryPage() {
  redirect("/app/admin/piantine");
}
