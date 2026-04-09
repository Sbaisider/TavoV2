import { AppHeader } from "@/app/app/AppHeader";

export default function DiscotecheLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh" }}>
      <AppHeader />
      {children}
    </div>
  );
}
