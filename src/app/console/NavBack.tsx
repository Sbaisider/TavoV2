// src/app/console/NavBack.tsx
"use client";
import { usePathname, useRouter } from "next/navigation";

export default function NavBack() {
  const pathname = usePathname();
  const router = useRouter();
  if (pathname === "/console/admin") return null;

  return (
    <button type="button" aria-label="Torna indietro" className="nav-icon-btn" onClick={() => router.back()}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  );
}
