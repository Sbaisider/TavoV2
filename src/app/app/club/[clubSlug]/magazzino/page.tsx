import { redirect } from "next/navigation";

type Props = { params: Promise<{ clubSlug: string }> };

/** Landing Magazzino → redirect alla tab di default (Catalogo). */
export default async function MagazzinoPage({ params }: Props) {
  const { clubSlug } = await params;
  redirect(`/app/club/${clubSlug}/magazzino/catalogo`);
}
