"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./backLink.module.css";

/**
 * Bottone "Torna indietro" condiviso nell'area /app — pill outline coerente
 * (warm-dark surface + line border), freccia + label.
 *
 * Comportamento:
 * - Default (nessun `href`): torna alla pagina precedente con `router.back()`.
 *   Fallback a `/app` se l'utente è entrato direttamente sulla pagina (history vuota).
 * - Se viene passato `href`: si comporta come un Link normale verso quell'URL fisso
 *   (utile quando vogliamo sempre la stessa destinazione, es. "Torna all'hub").
 */
export function BackLink({
  href,
  label = "Torna indietro",
  className,
}: {
  href?: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const cls = `${styles.back}${className ? " " + className : ""}`;

  // Variante con href fisso: comportamento navigazionale predicibile.
  if (href) {
    return (
      <Link href={href} className={cls}>
        <span aria-hidden className={styles.arrow}>
          ←
        </span>
        <span>{label}</span>
      </Link>
    );
  }

  // Variante "indietro": usa router.back con fallback se l'utente è arrivato
  // direttamente sulla pagina (nessun history precedente nella sessione SPA).
  function handleClick() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/app");
    }
  }

  return (
    <button type="button" className={cls} onClick={handleClick}>
      <span aria-hidden className={styles.arrow}>
        ←
      </span>
      <span>{label}</span>
    </button>
  );
}
