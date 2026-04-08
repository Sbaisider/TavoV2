import { useEffect } from "react";

const CLUB_MAIN_ID = "club-app-main";

let lockDepth = 0;
let storedBodyOverflow = "";
let storedHtmlOverflow = "";
let storedMainOverflow = "";
let mainEl: HTMLElement | null = null;

function applyLock() {
  if (lockDepth === 0) {
    storedBodyOverflow = document.body.style.overflow;
    storedHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    mainEl = document.getElementById(CLUB_MAIN_ID);
    if (mainEl) {
      storedMainOverflow = mainEl.style.overflow;
      mainEl.style.overflow = "hidden";
    }
  }
  lockDepth += 1;
}

function releaseLock() {
  lockDepth = Math.max(0, lockDepth - 1);
  if (lockDepth === 0) {
    document.body.style.overflow = storedBodyOverflow;
    document.documentElement.style.overflow = storedHtmlOverflow;
    if (mainEl) {
      mainEl.style.overflow = storedMainOverflow;
      mainEl = null;
    }
  }
}

/**
 * Ref-counted scroll lock per overlay (modali portal in area club).
 * Blocca scroll su `html`, `body` e sul contenitore `#club-app-main` (`.main` con overflow in layout club),
 * così la rotella non sposta l’elenco sotto al modale. Depth condiviso: annidamenti sicuri.
 */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    applyLock();
    return () => releaseLock();
  }, [active]);
}
