/**
 * Suono breve tipo notifica (Web Audio API, nessun file esterno).
 * Non viene riprodotto se `prefers-reduced-motion: reduce` (coerente con toast ridotti).
 */
export async function playClubNotificationSound(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const AC =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    if (ctx.state === "suspended") await ctx.resume();

    const t0 = ctx.currentTime;
    const scheduleTone = (freq: number, start: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peakGain, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    };

    scheduleTone(880, t0, 0.09, 0.07);
    scheduleTone(1174.66, t0 + 0.08, 0.11, 0.055);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 400);
  } catch {
    /* autoplay o contesto non disponibile */
  }
}
