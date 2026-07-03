import { requireFreshSession } from "@/lib/auth-guards";
import { AppHeader } from "./AppHeader";

/**
 * Server-side auth guard: /app/* requires session.
 * Middleware also enforces this; layout è defense-in-depth e applica la session
 * revocation (tokens_valid_after) che il middleware edge non può controllare.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireFreshSession();
  return (
    <div style={{ minHeight: "100vh" }}>
      <AppHeader />
      {children}
    </div>
  );
}
