import { FloorplanEditorClient } from "./FloorplanEditorClient";

/**
 * Editor piantine — full-screen canvas. Nessun chrome di pagina (titolo/desc):
 * lo shell è il canvas stesso. Back button + actions stanno nella top bar dell'editor.
 */
export default async function AdminFloorplanEditorPage(props: {
  searchParams?: Promise<{ layoutId?: string }>;
}) {
  const sp = props.searchParams ? await props.searchParams : undefined;
  const layoutId = typeof sp?.layoutId === "string" ? sp.layoutId.trim() : "";

  return <FloorplanEditorClient layoutId={layoutId || undefined} />;
}
