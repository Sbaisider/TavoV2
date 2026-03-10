"use client";

import { useRouter, usePathname } from "next/navigation";
import { useRef, useEffect } from "react";
import styles from "../auth.module.css";

/** Inline SVG back arrow — light, minimal */
function BackArrowIcon() {
  return (
    <svg
      className={styles.backButtonIcon}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}

export default function BackButton() {
  const router = useRouter();
  const pathname = usePathname();
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleClick = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      timeoutRef.current = setTimeout(() => {
        if (window.location.pathname === pathname) {
          router.push("/");
        }
        timeoutRef.current = null;
      }, 250);
    } else {
      router.push("/");
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={styles.backButton}
      aria-label="Torna indietro"
    >
      <BackArrowIcon />
      <span className={styles.backButtonLabel}>Indietro</span>
    </button>
  );
}
