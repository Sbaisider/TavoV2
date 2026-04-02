import { useEffect } from "react";

let lockDepth = 0;
let storedOverflow = "";

function applyLock() {
  if (lockDepth === 0) {
    storedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  lockDepth += 1;
}

function releaseLock() {
  lockDepth = Math.max(0, lockDepth - 1);
  if (lockDepth === 0) {
    document.body.style.overflow = storedOverflow;
  }
}

/**
 * Ref-counted document scroll lock so nested overlays (es. selezione piantina + modale portal)
 * non si sovrascrivono a vicenda: ogni `active` incrementa; cleanup decrementa; a depth 0 si ripristina l’overflow originale.
 */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    applyLock();
    return () => releaseLock();
  }, [active]);
}
