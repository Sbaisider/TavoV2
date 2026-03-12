/**
 * Minimal wrapper for /app/club. Does not render the club shell here;
 * /app/club/page.tsx performs redirect. /app/club/[clubSlug]/* uses its own layout with shell.
 */
export default function ClubLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
