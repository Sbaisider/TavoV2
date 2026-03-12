"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "../auth.module.css";

export default function RegistratiClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const verifyExpired = searchParams.get("error") === "verify_expired";
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          email,
          password,
        }),
        credentials: "include",
      });
      const text = await res.text();
      let json: any;
      try {
        json = text ? JSON.parse(text) : null;
      } catch (parseErr) {
        if (process.env.NODE_ENV !== "production") {
          console.error("[registrati] Failed to parse register response", {
            status: res.status,
            body: text,
            error: parseErr,
          });
          setError(`Errore del server (HTTP ${res.status})`);
        } else {
          setError("Errore del server");
        }
        return;
      }
      if (process.env.NODE_ENV !== "production") {
        console.log("[registrati] register response", json);
      }
      if (!res.ok || !json?.ok) {
        const msg = json?.error?.message ?? json?.error ?? "Errore di registrazione";
        setError(msg);
        return;
      }
      if (json.data?.status === "PENDING_EMAIL_VERIFICATION") {
        router.push("/verifica-email?email=" + encodeURIComponent(email));
      } else {
        setError("Risposta inaspettata dal server");
        return;
      }
    } catch {
      setError("Errore di connessione");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {verifyExpired && (
        <div role="alert" className={styles.errorBox} style={{ marginBottom: "var(--space-4)" }}>
          Il link di verifica non è valido o è scaduto. Registrati di nuovo o richiedi un nuovo link dalla pagina Verifica email.
        </div>
      )}
      <h1 className={`h1 ${styles.title}`}>Registrati</h1>
      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="displayName" className={styles.label}>
            Il tuo nome
          </label>
          <input
            id="displayName"
            type="text"
            autoComplete="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className={styles.input}
            required
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="email" className={styles.label}>
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={styles.input}
            required
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="password" className={styles.label}>
            Password (min. 8 caratteri)
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={styles.input}
            minLength={8}
            required
          />
        </div>
        {error && (
          <div role="alert" className={styles.errorBox}>
            {error}
          </div>
        )}
        <button type="submit" className={styles.submitBtn} disabled={loading}>
          {loading ? "Registrazione…" : "Registrati"}
        </button>
      </form>
      <p className={styles.footer}>
        Hai già un account?{" "}
        <Link href="/accedi">Accedi</Link>
      </p>
    </>
  );
}
