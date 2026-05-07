import Link from "next/link";
import { notFound } from "next/navigation";
import { getClubBySlug } from "@/services/public.service";
import { ClubDetailClient } from "./ClubDetailClient";
import home from "@/app/home.module.css";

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
    <section className="section-sm">
      <div className="container" style={{ maxWidth: "var(--container)" }}>
        <Link
          href="/discoteche"
          className="nav-link"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, marginBottom: "var(--space-6)" }}
        >
          ← Tutte le discoteche
        </Link>

        <header style={{ marginBottom: "var(--space-8)" }}>
          <span className={home.heroEyebrow} style={{ marginBottom: "var(--space-4)" }}>
            <span className={home.heroEyebrowDot} aria-hidden />
            Club affiliato
          </span>
          <h1 className={home.heroTitle} style={{ fontSize: "clamp(28px, 4vw, 44px)" }}>
            {result.club.displayName}
          </h1>
        </header>

        <ClubDetailClient club={result.club} prLists={result.prLists} />
      </div>
    </section>
  );
}
