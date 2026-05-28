"use client";

import { useRouter } from "next/navigation";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import styles from "./discoteche.module.css";
import {
  ITALY_PATH_D,
  ITALY_VIEWBOX_H,
  ITALY_VIEWBOX_W,
  MAP_CLUBS,
  type MapClub,
  projectLatLng,
} from "./italy-shape";

type Props = {
  clubs?: MapClub[];
  /** Slug del club da evidenziare (es. dal risultato di una ricerca). */
  highlightSlug?: string | null;
  ariaLabel?: string;
};

type CursorTooltip = {
  club: MapClub;
  x: number;
  y: number;
};

type CardPos = {
  /** posizione card (px relativi al container .mapWrap) */
  x: number;
  y: number;
  /** posizione marker in px container — usata per disegnare l'ancora visiva se serve */
  markerX: number;
  markerY: number;
};

const TOOLTIP_W = 220;
const TOOLTIP_H = 56;
const CURSOR_OFFSET = 14;
const CARD_W = 240;
const CARD_H = 88;
const CARD_OFFSET = 28;

export function ItalyMap({
  clubs = MAP_CLUBS,
  highlightSlug = null,
  ariaLabel,
}: Props) {
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tooltip, setTooltip] = useState<CursorTooltip | null>(null);
  const [cardPos, setCardPos] = useState<CardPos | null>(null);

  const projected = useMemo(
    () =>
      clubs.map((club) => {
        const [x, y] = projectLatLng(club.lng, club.lat);
        return { club, x, y };
      }),
    [clubs]
  );

  const highlighted = useMemo(
    () =>
      highlightSlug ? projected.find((p) => p.club.slug === highlightSlug) ?? null : null,
    [projected, highlightSlug]
  );

  // Quando c'è un highlight da search, nascondo il tooltip hover.
  useEffect(() => {
    if (highlighted) setTooltip(null);
  }, [highlighted]);

  // Posizione card persistente — ricalcolata al cambio highlight o al resize del viewport.
  const computeCardPos = useCallback(() => {
    if (!highlighted || !wrapRef.current || !svgRef.current) {
      setCardPos(null);
      return;
    }
    const wrapRect = wrapRef.current.getBoundingClientRect();
    const svgRect = svgRef.current.getBoundingClientRect();
    if (svgRect.width === 0 || svgRect.height === 0) return;
    const sx = svgRect.width / ITALY_VIEWBOX_W;
    const sy = svgRect.height / ITALY_VIEWBOX_H;
    const markerX = svgRect.left - wrapRect.left + highlighted.x * sx;
    const markerY = svgRect.top - wrapRect.top + highlighted.y * sy;
    // default: card a destra del marker, centrata verticalmente
    let x = markerX + CARD_OFFSET;
    let y = markerY - CARD_H / 2;
    // flip a sinistra se sforerebbe
    if (x + CARD_W > wrapRect.width) {
      x = Math.max(8, markerX - CARD_OFFSET - CARD_W);
    }
    if (y < 8) y = 8;
    if (y + CARD_H > wrapRect.height - 8) {
      y = Math.max(8, wrapRect.height - 8 - CARD_H);
    }
    setCardPos({ x, y, markerX, markerY });
  }, [highlighted]);

  useLayoutEffect(() => {
    computeCardPos();
  }, [computeCardPos]);

  useEffect(() => {
    if (!highlighted) return;
    const onResize = () => computeCardPos();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [highlighted, computeCardPos]);

  const positionTooltip = useCallback(
    (e: ReactMouseEvent | { clientX: number; clientY: number }, club: MapClub) => {
      if (highlighted) return; // in modalità search highlight non mostriamo tooltip hover
      const wrap = wrapRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const cx = (e as { clientX: number }).clientX - rect.left;
      const cy = (e as { clientY: number }).clientY - rect.top;
      const x =
        cx + CURSOR_OFFSET + TOOLTIP_W > rect.width
          ? Math.max(0, cx - CURSOR_OFFSET - TOOLTIP_W)
          : cx + CURSOR_OFFSET;
      const y =
        cy + CURSOR_OFFSET + TOOLTIP_H > rect.height
          ? Math.max(0, cy - CURSOR_OFFSET - TOOLTIP_H)
          : cy + CURSOR_OFFSET;
      setTooltip({ club, x, y });
    },
    [highlighted]
  );

  const goTo = useCallback(
    (slug: string) => router.push(`/discoteche/${slug}`),
    [router]
  );

  const onMarkerKey = (e: ReactKeyboardEvent<SVGGElement>, slug: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      goTo(slug);
    }
  };

  return (
    <div
      ref={wrapRef}
      className={styles.mapWrap}
      aria-label={ariaLabel ?? "Mappa dell'Italia con i locali Tavò"}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${ITALY_VIEWBOX_W} ${ITALY_VIEWBOX_H}`}
        className={styles.italySvg}
        role="img"
        aria-label="Mappa stilizzata dell'Italia con i locali Tavò"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          {/* Alone "atmosferico" per i marker: centro amber pieno → bordo
             completamente trasparente. Niente edge definito. */}
          <radialGradient id="tavoMarkerGradient" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f5b921" stopOpacity="0.55" />
            <stop offset="35%" stopColor="#f5b921" stopOpacity="0.22" />
            <stop offset="70%" stopColor="#f5b921" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#f5b921" stopOpacity="0" />
          </radialGradient>
          {/* Gradient più intenso per il marker risultato della search */}
          <radialGradient id="tavoMarkerGradientStrong" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f5b921" stopOpacity="0.95" />
            <stop offset="30%" stopColor="#f5b921" stopOpacity="0.5" />
            <stop offset="60%" stopColor="#f5b921" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#f5b921" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path
          d={ITALY_PATH_D}
          className={styles.italyShape}
          vectorEffect="non-scaling-stroke"
        />

        {projected.map(({ club, x, y }, i) => {
          const isHighlighted = highlighted?.club.slug === club.slug;
          const className = isHighlighted
            ? `${styles.marker} ${styles.markerHighlighted}`
            : styles.marker;
          return (
            <g
              key={club.slug}
              data-club-marker={club.slug}
              tabIndex={0}
              role="link"
              aria-label={`${club.displayName} — ${club.city}, ${club.region}. Apri scheda club.`}
              className={className}
              onClick={() => goTo(club.slug)}
              onKeyDown={(e) => onMarkerKey(e, club.slug)}
              onMouseEnter={(e) => positionTooltip(e, club)}
              onMouseMove={(e) => positionTooltip(e, club)}
              onMouseLeave={() =>
                setTooltip((prev) =>
                  prev?.club.slug === club.slug ? null : prev
                )
              }
            >
              {isHighlighted ? (
                <circle
                  cx={x}
                  cy={y}
                  r={22}
                  className={styles.markerRing}
                />
              ) : null}
              <circle
                cx={x}
                cy={y}
                r={32}
                className={styles.markerHalo}
                style={{
                  // Stagger del pulse: ogni alone respira con fase e durata
                  // diverse così non sono in sync.
                  animationDelay: `${(i * 0.41) % 3}s`,
                  animationDuration: `${3.2 + (i % 3) * 0.35}s`,
                }}
              />
              <circle cx={x} cy={y} r={7} className={styles.markerDot} />
              <circle
                cx={x}
                cy={y}
                r={28}
                fill="transparent"
                className={styles.markerHit}
              />
            </g>
          );
        })}
      </svg>

      {/* Tooltip hover al cursore — solo quando non c'è search highlight */}
      {tooltip && !highlighted ? (
        <div
          className={styles.mapTooltip}
          role="status"
          aria-live="polite"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          <span className={styles.tooltipDot} aria-hidden />
          <div className={styles.tooltipText}>
            <p className={styles.tooltipName}>{tooltip.club.displayName}</p>
            <p className={styles.tooltipMeta}>
              {tooltip.club.city} · {tooltip.club.region}
            </p>
          </div>
        </div>
      ) : null}

      {/* Card persistente — risultato della search, ancorata vicino al marker */}
      {highlighted && cardPos ? (
        <div
          className={styles.mapCard}
          role="dialog"
          aria-label={`Risultato ricerca: ${highlighted.club.displayName}`}
          style={{ left: cardPos.x, top: cardPos.y }}
        >
          <span className={styles.tooltipDot} aria-hidden />
          <div className={styles.mapCardText}>
            <p className={styles.mapCardName}>{highlighted.club.displayName}</p>
            <p className={styles.mapCardMeta}>
              {highlighted.club.city} · {highlighted.club.region}
            </p>
            <button
              type="button"
              className={styles.mapCardCta}
              onClick={() => goTo(highlighted.club.slug)}
            >
              Apri scheda →
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
