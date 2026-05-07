"use client";

import Link from "next/link";
import styles from "../auth.module.css";

/** Inline SVG home icon — light, minimal */
function HomeIcon() {
  return (
    <svg
      className={styles.backButtonIcon}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 11l9-8 9 8" />
      <path d="M5 10v10h14V10" />
      <path d="M10 20v-6h4v6" />
    </svg>
  );
}

/**
 * Bottone "Home" nella pagine auth: porta SEMPRE a "/" (no history.back).
 * Reso come Link cosi' funziona col cmd-click (apri in nuova tab) e col
 * preload Next.js.
 */
export default function BackButton() {
  return (
    <Link href="/" className={styles.backButton} aria-label="Vai alla home">
      <HomeIcon />
      <span className={styles.backButtonLabel}>Home</span>
    </Link>
  );
}
