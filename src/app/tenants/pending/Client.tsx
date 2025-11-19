"use client";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

export default function ClientPending() {
  const sp = useSearchParams();
  const name = sp.get("name") || "la tua discoteca";
  return (
    <div className="container" style={{ padding: 24, textAlign: "center" }}>
      <h1 className="h1">Richiesta inviata</h1>
      <p className="lead">Stiamo verificando <b>{name}</b>. Ti avvisiamo via email.</p>
      <div style={{ marginTop: 16 }}>
        <Link href="/" className="btn">Home</Link>{" "}
        <Link href="/console/login" className="btn btn-primary">Login</Link>
      </div>
    </div>
  );
}
