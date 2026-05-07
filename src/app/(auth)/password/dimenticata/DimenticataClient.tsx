"use client";

import { useState } from "react";
import Link from "next/link";
import styles from "../../auth.module.css";

export default function DimenticataClient() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/password/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? json?.error ?? "Errore nell'invio");
        return;
      }
      setSent(true);
    } catch {
      setError("Errore di connessione");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <>
        <h1 className={`h1 ${styles.title}`}>Controlla la tua email</h1>
        <p className={`lead ${styles.subtitle}`}>
          Se l&apos;indirizzo è registrato, ti abbiamo inviato un link per reimpostare la password. Il link scade dopo 1 ora.
        </p>
        <p className={styles.footer}>
          <Link href="/accedi">← Torna ad accedere</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className={`h1 ${styles.title}`}>Password dimenticata</h1>
      <p className={`lead ${styles.subtitle}`}>
        Inserisci la tua email: ti invieremo un link per reimpostare la password.
      </p>
      <form onSubmit={handleSubmit} className={styles.form}>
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
        {error && (
          <div role="alert" className={styles.errorBox}>
            {error}
          </div>
        )}
        <button type="submit" className={styles.submitBtn} disabled={loading}>
          {loading ? "Invio…" : "Invia link di reset"}
        </button>
      </form>
      <p className={styles.footer}>
        Te la sei ricordata?{" "}
        <Link href="/accedi">Accedi</Link>
      </p>
    </>
  );
}
