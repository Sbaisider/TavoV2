"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "../auth.module.css";

type Props = {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: "current-password" | "new-password";
  required?: boolean;
  minLength?: number;
  placeholder?: string;
  /** Se true il toggle parte gia' su "show" (utile in pagine reset). */
  initialShow?: boolean;
  /**
   * Quando true e il campo non e' vuoto, mostra:
   * - barra di forza password (debole / media / buona / forte)
   * - badge Caps Lock attivo (sempre quando applicabile, anche password vuota)
   * Default: dedotto da autoComplete === "new-password".
   */
  showStrength?: boolean;
};

const STRENGTH_LABELS = ["Troppo corta", "Debole", "Media", "Buona", "Forte"] as const;
const STRENGTH_KEYS = ["weak0", "weak1", "med", "good", "strong"] as const;

/**
 * Score 0-4 della password, calcolato lato client.
 * - 0: < 8 caratteri
 * - 1: solo una classe di caratteri (es. solo lettere minuscole)
 * - 2: due classi
 * - 3: tre classi + lunghezza >= 10
 * - 4: tutte le classi + lunghezza >= 12
 *
 * Non e' un cracking estimator serio (zxcvbn) — e' un hint UX.
 */
function scorePassword(pwd: string): number {
  if (!pwd) return 0;
  if (pwd.length < 8) return 0;
  let classes = 0;
  if (/[a-z]/.test(pwd)) classes++;
  if (/[A-Z]/.test(pwd)) classes++;
  if (/[0-9]/.test(pwd)) classes++;
  if (/[^a-zA-Z0-9]/.test(pwd)) classes++;
  if (pwd.length >= 12 && classes === 4) return 4;
  if (pwd.length >= 10 && classes >= 3) return 3;
  if (classes >= 2) return 2;
  return 1;
}

/**
 * Input password con bottone occhio cliccabile a destra dentro il campo.
 * Quando l'occhio è aperto (show=true) la pupilla segue il cursore in modo
 * fluido (interpolazione lineare con requestAnimationFrame). Quando chiuso
 * (occhio barrato) la pupilla è fissa e non traccia il mouse.
 *
 * Se showStrength=true (o autoComplete === "new-password") mostra anche barra
 * di forza password e warning Caps Lock attivo.
 */
export default function PasswordInput({
  id,
  value,
  onChange,
  autoComplete = "current-password",
  required = false,
  minLength,
  placeholder,
  initialShow = false,
  showStrength,
}: Props) {
  const [show, setShow] = useState(initialShow);
  const [capsLock, setCapsLock] = useState(false);
  const [focused, setFocused] = useState(false);

  const renderStrength = showStrength ?? autoComplete === "new-password";
  const score = useMemo(() => scorePassword(value), [value]);
  const strengthLabel = STRENGTH_LABELS[score] ?? "—";
  const strengthKey = STRENGTH_KEYS[score] ?? "weak0";

  function handleKey(e: React.KeyboardEvent<HTMLInputElement>) {
    // getModifierState e' supportato su tutti i browser moderni
    if ("getModifierState" in e) {
      setCapsLock(e.getModifierState("CapsLock"));
    }
  }

  return (
    <div className={styles.passwordWrap}>
      <input
        id={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKey}
        onKeyUp={handleKey}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className={styles.input}
        required={required}
        minLength={minLength}
        placeholder={placeholder}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className={styles.passwordToggle}
        aria-label={show ? "Nascondi password" : "Mostra password"}
        aria-pressed={show}
        tabIndex={0}
      >
        {show ? <EyeOpenTracking /> : <EyeOffIcon />}
      </button>

      {/* Caps Lock warning — visibile durante focus quando attivo */}
      {focused && capsLock && (
        <span className={styles.capsLockBadge} role="status" aria-live="polite">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4l8 8h-4v6H8v-6H4l8-8z" />
          </svg>
          Caps Lock attivo
        </span>
      )}

      {/* Strength bar — solo per new-password e con campo non vuoto */}
      {renderStrength && value.length > 0 && (
        <div className={styles.strengthWrap} aria-live="polite">
          <div className={styles.strengthBars} aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={styles.strengthSegment}
                data-active={i < Math.max(1, score) && score > 0 ? "true" : "false"}
                data-level={strengthKey}
              />
            ))}
          </div>
          <span className={styles.strengthLabel} data-level={strengthKey}>
            {strengthLabel}
          </span>
        </div>
      )}
    </div>
  );
}

/* ============================================================
 * Eye open with pupil that tracks the cursor.
 *
 * Implementazione:
 *  - Calcoliamo il centro dell'SVG via boundingClientRect.
 *  - Su ogni mousemove globale aggiorniamo "target" (in coordinate viewBox).
 *  - Un loop rAF interpola "current" verso "target" (lerp 0.18) per fluidità.
 *  - Limitiamo il raggio di movimento della pupilla dentro la cornea.
 * ============================================================ */
function EyeOpenTracking() {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pupilRef = useRef<SVGCircleElement | null>(null);
  const targetRef = useRef<{ x: number; y: number }>({ x: 12, y: 12 });
  const currentRef = useRef<{ x: number; y: number }>({ x: 12, y: 12 });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const EYE_CENTER = { x: 12, y: 12 };
    const MAX_OFFSET = 2.6; // unità viewBox (0..24): max scostamento pupilla

    const onMove = (e: MouseEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      // Centro del SVG in pixel viewport
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      // Direzione dal centro al cursore
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist === 0) {
        targetRef.current = { x: EYE_CENTER.x, y: EYE_CENTER.y };
        return;
      }
      // Normalizza e scala: pupilla "tira" verso il cursore ma resta dentro la cornea.
      // Easing: piu' il cursore e' lontano, piu' la pupilla si sposta (saturando a MAX_OFFSET).
      const scale = Math.min(1, dist / 60); // 60px = saturazione massima
      const nx = (dx / dist) * MAX_OFFSET * scale;
      const ny = (dy / dist) * MAX_OFFSET * scale;
      targetRef.current = { x: EYE_CENTER.x + nx, y: EYE_CENTER.y + ny };
    };

    const tick = () => {
      const cur = currentRef.current;
      const tgt = targetRef.current;
      // Lerp leggero per fluidità (motion blur soft).
      const lerp = 0.18;
      cur.x += (tgt.x - cur.x) * lerp;
      cur.y += (tgt.y - cur.y) * lerp;
      const pupil = pupilRef.current;
      if (pupil) {
        pupil.setAttribute("cx", cur.x.toFixed(3));
        pupil.setAttribute("cy", cur.y.toFixed(3));
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    window.addEventListener("mousemove", onMove);
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("mousemove", onMove);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <svg ref={svgRef} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {/* Cornea (palpebra a forma di occhio) */}
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      {/* Iride statica (sfondo) */}
      <circle cx="12" cy="12" r="3" />
      {/* Pupilla che si muove. Più piccola dell'iride; riempita per essere visibile.
       * Usa fill=currentColor + stroke none così "buca" l'iride. */}
      <circle ref={pupilRef} cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9.88 4.24A10.94 10.94 0 0112 4c6.5 0 10 7 10 7a18.45 18.45 0 01-3.27 4.31" />
      <path d="M6.61 6.61A18.45 18.45 0 002 11s3.5 7 10 7a10.94 10.94 0 005.39-1.41" />
      <path d="M14.12 14.12a3 3 0 01-4.24-4.24" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  );
}
