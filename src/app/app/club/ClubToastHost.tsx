"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CLUB_TOAST_EVENT, type ClubToastDetail, type ClubToastPlacement, type ClubToastVariant } from "@/lib/club-toast";
import { playClubNotificationSound } from "@/lib/club-notification-sound";
import styles from "@/modules/club/ui/club.module.css";

type ToastItem = {
  message: string;
  id: number;
  variant: ClubToastVariant;
  placement: ClubToastPlacement;
  exiting: boolean;
};

function IconWarning({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <path
        d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const TOAST_LEAVE_MS = 320;

/**
 * Ascolta {@link showClubToast}: dissolvenza in/out + suono notifica.
 */
export function ClubToastHost() {
  const [mounted, setMounted] = useState(false);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const idRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const removeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const onToast = (e: Event) => {
      const ce = e as CustomEvent<ClubToastDetail>;
      const msg = ce.detail?.message?.trim();
      if (!msg) return;
      const durationMs = ce.detail.durationMs ?? 5000;
      const variant = ce.detail.variant ?? "default";
      const placement = ce.detail.placement ?? "top-end";
      const id = ++idRef.current;

      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (removeTimerRef.current) clearTimeout(removeTimerRef.current);

      void playClubNotificationSound();

      setToast({ message: msg, id, variant, placement, exiting: false });

      hideTimerRef.current = setTimeout(() => {
        setToast((t) => (t?.id === id ? { ...t, exiting: true } : t));
        hideTimerRef.current = null;
      }, durationMs);
    };
    window.addEventListener(CLUB_TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(CLUB_TOAST_EVENT, onToast);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (removeTimerRef.current) clearTimeout(removeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!toast?.exiting) return;
    const id = toast.id;
    if (removeTimerRef.current) clearTimeout(removeTimerRef.current);
    removeTimerRef.current = setTimeout(() => {
      setToast((t) => (t?.id === id && t.exiting ? null : t));
      removeTimerRef.current = null;
    }, TOAST_LEAVE_MS);
    return () => {
      if (removeTimerRef.current) clearTimeout(removeTimerRef.current);
    };
  }, [toast?.exiting, toast?.id]);

  if (!mounted || !toast) return null;

  const stackClass =
    toast.placement === "top-center" ? styles.clubToastStackTopCenter : styles.clubToastStackTopEnd;
  const boxClass =
    toast.variant === "warning"
      ? `${styles.clubToast} ${styles.clubToastWarning}`
      : styles.clubToast;
  const leavingClass = toast.exiting ? ` ${styles.clubToastLeaving}` : "";

  return createPortal(
    <div
      className={stackClass}
      aria-live={toast.variant === "warning" ? "assertive" : "polite"}
      role={toast.variant === "warning" ? "alert" : "status"}
    >
      <div className={`${boxClass}${leavingClass}`}>
        {toast.variant === "warning" ? (
          <IconWarning className={styles.clubToastWarningIcon} />
        ) : null}
        <span className={styles.clubToastText}>{toast.message}</span>
      </div>
    </div>,
    document.body
  );
}
