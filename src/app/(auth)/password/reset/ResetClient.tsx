"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "../../auth.module.css";
import PasswordInput from "../../components/PasswordInput";

export default function ResetClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!token) {
    return (
      <>
        <h1 className={`h1 ${styles.title}`}>Link non valido</h1>
        <p className={`lead ${styles.subtitle}`}>
          Il link di reset non è valido o è incompleto. Richiedi un nuovo link.
        </p>
        <p className={styles.footer}>
          <Link href="/password/dimenticata">Richiedi un nuovo link</Link>
        </p>
      </>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("Le due password non coincidono.");
      return;
    }
    if (password.length < 8) {
      setError("La password deve avere almeno 8 caratteri.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? json?.error ?? "Errore nel reset");
        return;
      }
      router.push("/accedi?password_reset=1");
    } catch {
      setError("Errore di connessione");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <h1 className={`h1 ${styles.title}`}>Imposta una nuova password</h1>
      <p className={`lead ${styles.subtitle}`}>
        Scegli una password di almeno 8 caratteri.
      </p>
      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="password" className={styles.label}>
            Nuova password
          </label>
          <PasswordInput
            id="password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="confirmPassword" className={styles.label}>
            Conferma password
          </label>
          <PasswordInput
            id="confirmPassword"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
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
          {loading ? "Salvataggio…" : "Imposta password"}
        </button>
      </form>
      <p className={styles.footer}>
        <Link href="/accedi">← Torna ad accedere</Link>
      </p>
    </>
  );
}
