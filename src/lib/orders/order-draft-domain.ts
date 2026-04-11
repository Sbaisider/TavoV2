/**
 * Messaggio unico lato prodotto quando la creazione bozza ordine è bloccata perché la serata non è in stato `open`.
 * Allineato al dominio (`event_orders` / POST draft) e alle UI Cambusa + Serate.
 */
export const ORDER_REQUIRES_OPEN_SERATA_MESSAGE =
  "Non è possibile creare un ordine perché la serata non è aperta.";
