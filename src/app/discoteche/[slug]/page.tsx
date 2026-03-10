import Link from "next/link";
import { notFound } from "next/navigation";
import { getClubBySlug } from "@/services/public.service";
import { ClubDetailClient } from "./ClubDetailClient";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const result = await getClubBySlug(slug);
  if (!result) return { title: "Club non trovato — Tavò" };
  return {
    title: `${result.club.displayName} — Tavò`,
    description: `Scopri ${result.club.displayName} e le sue liste PR`,
  };
}

export default async function ClubDetailPage({ params }: Props) {
  const { slug } = await params;
  const result = await getClubBySlug(slug);
  if (!result) notFound();

  return (
    <div style={{ minHeight: "100vh", padding: "var(--space-8) var(--space-4)" }}>
      <div className="container" style={{ maxWidth: "var(--container)" }}>
        <header style={{ marginBottom: "var(--space-8)" }}>
          <Link
            href="/discoteche"
            className="nav-link small"
            style={{ marginBottom: "var(--space-4)", display: "inline-block" }}
          >
            ← Tutte le discoteche
          </Link>
          <h1 className="h1">{result.club.displayName}</h1>
          <p className="lead" style={{ marginTop: "var(--space-3)", color: "var(--muted)" }}>
            Club affiliato a Tavò
          </p>
        </header>
        <ClubDetailClient club={result.club} prLists={result.prLists} />
      </div>
    </div>
  );
}
