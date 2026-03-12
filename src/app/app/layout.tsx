import { requireSession } from "@/lib/auth";
import { AppHeader } from "./AppHeader";

/**
 * Server-side auth guard: /app/* requires session.
 * Middleware also enforces this; layout is defense-in-depth.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return (
    <div style={{ minHeight: "100vh" }}>
      <AppHeader />
      {children}
    </div>
  );
}
