import type { Instrumentation } from "next";

/**
 * Cattura globale degli errori server (H6, gap #3).
 *
 * `onRequestError` è l'hook ufficiale Next 15: viene invocato per ogni eccezione
 * non gestita nei route handler / RSC, senza dover wrappare ~100 file. Inoltra al
 * sink errori centralizzato (console + data/errors.log + Sentry se configurato).
 *
 * NB: NON cambia la risposta HTTP (resta il 500 di default di Next). Le route che
 * vogliono anche un body JSON { ok:false } usano withApiErrorHandling (src/lib/api-handler.ts).
 *
 * Solo runtime Node: error-reporter usa `fs`, assente su edge.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  // L'import DEVE stare dentro un `if (... === "nodejs")` positivo: il compiler edge
  // sostituisce NEXT_RUNTIME con "edge", il ramo si ripiega a `false` e webpack elimina
  // il chunk error-reporter (che usa `fs`/`path`). Con un early-return negativo invece
  // webpack raccoglie comunque la dipendenza import() e il build edge fallisce su `fs`.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { reportError } = await import("@/lib/error-reporter");
    await reportError(err, {
      route: request.path,
      method: request.method,
      extra: {
        routerKind: context.routerKind,
        routePath: context.routePath,
        renderSource: context.renderSource,
      },
    });
  }
};
