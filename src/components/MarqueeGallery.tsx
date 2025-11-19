"use client";

import { useEffect, useRef } from "react";

/**
 * Marquee a 1 o 2 corsie, loop infinito.
 * - items: array di path immagini (mettile in /public/… e riferiscile con /shots/xxx.jpg)
 * - reverse: true per muovere la corsia in senso opposto
 * - speed: px al secondo (facoltativo, default 60)
 */
function Track({
  items,
  reverse = false,
  speed = 60,
}: {
  items: string[];
  reverse?: boolean;
  speed?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Calcola durata animazione in base alla larghezza reale del contenuto
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // larghezza di una "metà" (prima lista)
    const half = el.querySelector<HTMLElement>(".marquee-half");
    if (!half) return;
    const width = half.scrollWidth;
    // durata = distanza / velocità
    const duration = Math.max(10, Math.round(width / speed));
    el.style.setProperty("--marquee-duration", `${duration}s`);
  }, [items, speed]);

  return (
    <div
      ref={ref}
      className={`marquee-track ${reverse ? "is-reverse" : ""}`}
      aria-hidden="true"
    >
      {/* Duplico la lista per il loop senza scatti */}
      <div className="marquee-half">
        {items.map((src, i) => (
          <div className="marquee-item" key={`a-${i}`}>
            <img src={src} alt="" loading="lazy" />
          </div>
        ))}
      </div>
      <div className="marquee-half">
        {items.map((src, i) => (
          <div className="marquee-item" key={`b-${i}`}>
            <img src={src} alt="" loading="lazy" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MarqueeGallery() {
  // Metti le tue immagini in /public/shots/… e referenziale SENZA /public
  const row1 = [
    "/shots/tavoli.jpg",
    "/shots/areatavoli.jpg",
    "/shots/serata.jpg",
  ];
  const row2 = [
    "/shots/login.jpg",
    "/shots/tavoli2.jpg",
  ];

  return (
    <section className="section marquee">
      

      {/* fascia scorrevole full-bleed */}
      <div className="marquee-viewport">
        <Track items={row1} speed={70} />
        <Track items={row2} reverse speed={70} />
      </div>
    </section>
  );
}
