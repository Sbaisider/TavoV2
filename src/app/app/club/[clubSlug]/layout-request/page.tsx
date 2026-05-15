import { redirect } from "next/navigation";

/**
 * @deprecated /app/club/[clubSlug]/layout-request è stata integrata come modale
 * "Richiedi piantina" dentro /app/club/[clubSlug]/piantine.
 * Redirect per non rompere link/bookmark esistenti. Cancellare in cleanup batch.
 */
type Props = { params: Promise<{ clubSlug: string }> };

export default async function LayoutRequestRedirect({ params }: Props) {
  const { clubSlug } = await params;
  redirect(`/app/club/${clubSlug}/piantine`);
}
