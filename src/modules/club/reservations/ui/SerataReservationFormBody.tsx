"use client";

import { useEffect, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import styles from "@/modules/club/ui/club.module.css";
import serateDash from "@/modules/club/reservations/ui/SerateList.module.css";
import { buildZoneSelectRows, zoneSelectShouldDisable } from "@/lib/location-zones-ui";
import { countPaxPaidInFlags } from "@/lib/pax-paid";
import { paxPayToggleStyle, type PaxPaymentMethod } from "@/modules/club/reservations/ui/serataReservationFormShared";

export function PaxPaidCheckbox({
  idPrefix,
  index,
  paxPaid,
  setPaxPaid,
  submitting,
}: {
  idPrefix: string;
  index: number;
  paxPaid: boolean[];
  setPaxPaid: Dispatch<SetStateAction<boolean[]>>;
  submitting: boolean;
}) {
  const id = `${idPrefix}-pax-paid-${index}`;
  return (
    <label
      htmlFor={id}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        marginTop: 0,
        cursor: submitting ? "default" : "pointer",
        fontSize: 11,
        color: "var(--muted)",
        fontWeight: 600,
        userSelect: "none",
      }}
    >
      <input
        id={id}
        type="checkbox"
        checked={paxPaid[index] ?? false}
        onChange={(e) => {
          setPaxPaid((prev) => {
            const next = [...prev];
            while (next.length <= index) next.push(false);
            next[index] = e.target.checked;
            return next;
          });
        }}
        disabled={submitting}
        style={{
          width: 15,
          height: 15,
          accentColor: "var(--accent)",
          cursor: submitting ? "not-allowed" : "pointer",
          flexShrink: 0,
        }}
      />
      Pagato
    </label>
  );
}

export type SerataReservationFormTableOption = {
  id: string;
  code: string;
  name: string | null;
  sortOrder?: number;
};

export type SerataReservationFormBodyProps = {
  idPrefix: string;
  tablesSortedForSelect: SerataReservationFormTableOption[];
  venueTableId: string;
  setVenueTableId: (v: string) => void;
  guestName: string;
  setGuestName: (v: string) => void;
  zone: string;
  setZone: (v: string) => void;
  prName: string;
  setPrName: (v: string) => void;
  pax: string;
  onPaxInputChange: (value: string) => void;
  paxNumForForm: number;
  paxPaymentMethods: PaxPaymentMethod[];
  setPaxPaymentMethods: Dispatch<SetStateAction<PaxPaymentMethod[]>>;
  paxPrices: number[];
  setPaxPrices: Dispatch<SetStateAction<number[]>>;
  bulkAllPrice: string;
  setBulkAllPrice: (v: string) => void;
  setAllPaxPayment: (method: PaxPaymentMethod) => void;
  applyBulkPriceToAllPax: () => void;
  paxPaymentCartaCount: number;
  paxPaymentContantiCount: number;
  paxPricesSubtotal: number;
  paxPaid: boolean[];
  setPaxPaid: Dispatch<SetStateAction<boolean[]>>;
  notes: string;
  setNotes: (v: string) => void;
  error: string | null;
  submitting: boolean;
  onSubmit: (e: FormEvent) => void;
  submitLabel: string;
  extraActions?: ReactNode;
  /** Layout a due colonne e griglia campi: solo modale modifica prenotazione. */
  modalLayout?: boolean;
  /** Tavolo fisso (modo live): mostra solo codice, senza select. */
  lockedVenueTableCode?: string;
  /** Etichetta campo ospite (default «Cliente»). */
  clienteFieldLabel?: string;
  /** Sopra la griglia campi nella colonna sinistra (es. stato). */
  leftColumnTop?: ReactNode;
  /** Sotto la griglia importi nel fieldset pagamenti (es. sintesi live). */
  paymentFieldsetFooter?: ReactNode;
  /** Disabilita il pulsante primario (es. crea prenotazione senza permessi). */
  primarySubmitDisabled?: boolean;
  /** Nomi zona configurati per la sede della serata (ordine gestito dal server). */
  locationZoneNames?: string[];
  /** Es. assenza sede sulla serata: la select zona resta disabilitata con messaggio. */
  zoneConfigHint?: string | null;
  /**
   * Con `modalLayout`: se true, la sezione «Pagamento per pax» non è dentro il form;
   * il parent la mostra in un pannello affiancato (`SerataReservationModalPaymentAside`).
   */
  modalPaymentAside?: boolean;
};

export type SerataReservationModalPaymentAsideProps = {
  idPrefix: string;
  paxNumForForm: number;
  paxPaymentMethods: PaxPaymentMethod[];
  setPaxPaymentMethods: Dispatch<SetStateAction<PaxPaymentMethod[]>>;
  paxPrices: number[];
  setPaxPrices: Dispatch<SetStateAction<number[]>>;
  bulkAllPrice: string;
  setBulkAllPrice: (v: string) => void;
  setAllPaxPayment: (method: PaxPaymentMethod) => void;
  applyBulkPriceToAllPax: () => void;
  paxPaymentCartaCount: number;
  paxPaymentContantiCount: number;
  paxPricesSubtotal: number;
  paxPaid: boolean[];
  setPaxPaid: Dispatch<SetStateAction<boolean[]>>;
  paymentFieldsetFooter?: ReactNode;
  submitting: boolean;
  /** Stesso comportamento della colonna destra nel modale unico (altezza / scroll). */
  fieldsetHeightFull?: boolean;
  /**
   * `false` = nessun max-height sulla lista pax (lo scroll è sul contenitore padre, es. aside).
   * stringa = valore CSS esplicito per `max-height`.
   */
  paymentListMaxHeight?: string | false;
};

/** Sezione «Pagamento per pax» in layout modale compatto (colonna o pannello affiancato). */
export function SerataReservationModalPaymentAside({
  idPrefix,
  paxNumForForm,
  paxPaymentMethods,
  setPaxPaymentMethods,
  paxPrices,
  setPaxPrices,
  bulkAllPrice,
  setBulkAllPrice,
  setAllPaxPayment,
  applyBulkPriceToAllPax,
  paxPaymentCartaCount,
  paxPaymentContantiCount,
  paxPricesSubtotal,
  paxPaid,
  setPaxPaid,
  paymentFieldsetFooter,
  submitting,
  fieldsetHeightFull = true,
  paymentListMaxHeight,
}: SerataReservationModalPaymentAsideProps) {
  const tid = (s: string) => `${idPrefix}-${s}`;
  if (paxNumForForm <= 0) return null;
  return (
    <fieldset
      style={{
        border: "1px solid color-mix(in srgb, var(--muted) 35%, transparent)",
        borderRadius: "var(--r-m)",
        padding: "var(--space-3)",
        margin: 0,
        height: fieldsetHeightFull ? "100%" : undefined,
        minHeight: fieldsetHeightFull ? 0 : "min-content",
        flexShrink: fieldsetHeightFull ? 1 : 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <legend className={styles.serataFieldLabel} style={{ padding: "0 var(--space-1)" }}>
        Pagamento per pax
      </legend>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: "var(--space-2) var(--space-4)",
          marginBottom: "var(--space-3)",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <p className={styles.pageDesc} style={{ margin: 0, fontSize: 12 }}>
            {paxPaymentCartaCount} carta · {paxPaymentContantiCount} contanti
          </p>
          <p className={styles.pageDesc} style={{ margin: "4px 0 0", fontSize: 12 }}>
            {countPaxPaidInFlags(paxPaid.slice(0, paxNumForForm))}/{paxNumForForm} pagato
          </p>
        </div>
        <p
          style={{
            margin: 0,
            fontSize: "1.15rem",
            fontWeight: 700,
            letterSpacing: "0.02em",
            whiteSpace: "nowrap",
          }}
        >
          Prezzo totale:{" "}
          {paxPricesSubtotal.toLocaleString("it-IT", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}{" "}
          €
        </p>
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "var(--space-2)",
          marginBottom: "var(--space-2)",
        }}
      >
        <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Metodo per tutti:</span>
        <div style={{ display: "flex", gap: 6, minWidth: 0, flex: "1 1 200px", maxWidth: 280 }}>
          <button
            type="button"
            aria-pressed={paxPaymentContantiCount === paxNumForForm && paxNumForForm > 0}
            style={paxPayToggleStyle(
              "contanti",
              paxPaymentContantiCount === paxNumForForm && paxNumForForm > 0
            )}
            onClick={() => setAllPaxPayment("contanti")}
            disabled={submitting}
          >
            💵 Contanti
          </button>
          <button
            type="button"
            aria-pressed={paxPaymentCartaCount === paxNumForForm && paxNumForForm > 0}
            style={paxPayToggleStyle("carta", paxPaymentCartaCount === paxNumForForm && paxNumForForm > 0)}
            onClick={() => setAllPaxPayment("carta")}
            disabled={submitting}
          >
            💳 Carta
          </button>
        </div>
      </div>
      {/* Toggle bulk "Tutti pagati": click → setta paxPaid=[true]*paxNumForForm; ri-click → tutti false.
          Evita di dover flaggare ogni pax singolarmente quando l'intero tavolo paga in blocco. */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "var(--space-2)",
          marginBottom: "var(--space-2)",
        }}
      >
        <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Pagamento:</span>
        <div style={{ display: "flex", gap: 6, minWidth: 0, flex: "1 1 200px", maxWidth: 280 }}>
          {(() => {
            const allPaid =
              paxNumForForm > 0 &&
              paxPaid.slice(0, paxNumForForm).every(Boolean) &&
              paxPaid.length >= paxNumForForm;
            return (
              <button
                type="button"
                aria-pressed={allPaid}
                style={paxPayToggleStyle("carta", allPaid)}
                onClick={() =>
                  setPaxPaid(() => Array.from({ length: paxNumForForm }, () => !allPaid))
                }
                disabled={submitting || paxNumForForm <= 0}
              >
                {allPaid ? "✓ Tutti pagati" : "Marca tutti come pagati"}
              </button>
            );
          })()}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "var(--space-2)",
          marginBottom: "var(--space-3)",
        }}
      >
        <label htmlFor={tid("unit-price")} style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>
          Prezzo unitario per tutti (€)
        </label>
        <input
          id={tid("unit-price")}
          type="text"
          inputMode="decimal"
          className={styles.fieldInput}
          value={bulkAllPrice}
          onChange={(e) => setBulkAllPrice(e.target.value)}
          placeholder="es. 25,00"
          autoComplete="off"
          style={{ maxWidth: "7.5rem", fontSize: 13, padding: "6px 10px", minHeight: 36 }}
        />
        <span className={serateDash.cellActions}>
          <button
            type="button"
            className={`btn small ${serateDash.actNeutral}`}
            onClick={applyBulkPriceToAllPax}
            disabled={submitting || paxNumForForm <= 0}
          >
            Applica a tutti
          </button>
        </span>
      </div>
      <div
        className={paymentListMaxHeight === false ? undefined : styles.serataModalDarkScroll}
        style={{
          flex: fieldsetHeightFull ? 1 : undefined,
          ...(paymentListMaxHeight === false
            ? {
                minHeight: "min-content",
                flexShrink: 0,
                overflowY: "visible",
                overflowX: "hidden",
              }
            : {
                minHeight: 0,
                maxHeight:
                  paymentListMaxHeight ??
                  (fieldsetHeightFull ? "min(220px, 38vh)" : "min(260px, 42vh)"),
                overflowY: "auto",
                overflowX: "hidden",
              }),
          padding: "var(--space-2)",
          borderRadius: "var(--r-m)",
          background: "color-mix(in srgb, var(--surface) 65%, transparent)",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(8.25rem, 1fr))",
            gap: "var(--space-2)",
            alignItems: "stretch",
          }}
        >
          {Array.from({ length: paxNumForForm }, (_, i) => {
            const method = paxPaymentMethods[i] ?? "contanti";
            return (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "var(--space-2)",
                    minWidth: 0,
                    width: "100%",
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      color: "var(--muted)",
                      fontWeight: 600,
                      letterSpacing: "0.02em",
                    }}
                  >
                    #{i + 1}
                  </span>
                  <PaxPaidCheckbox
                    idPrefix={idPrefix}
                    index={i}
                    paxPaid={paxPaid}
                    setPaxPaid={setPaxPaid}
                    submitting={submitting}
                  />
                </div>
                <div
                  role="group"
                  aria-label={`Pagamento pax ${i + 1}`}
                  style={{ display: "flex", gap: 6, width: "100%" }}
                >
                  <button
                    type="button"
                    id={tid(`pax-pay-c-${i}`)}
                    aria-label={`Pax ${i + 1}: contanti`}
                    title="Contanti"
                    aria-pressed={method === "contanti"}
                    style={paxPayToggleStyle("contanti", method === "contanti", true)}
                    onClick={() => {
                      setPaxPaymentMethods((prev) => {
                        const next = [...prev];
                        while (next.length <= i) next.push("contanti");
                        next[i] = "contanti";
                        return next;
                      });
                    }}
                    disabled={submitting}
                  >
                    💵
                  </button>
                  <button
                    type="button"
                    id={tid(`pax-pay-k-${i}`)}
                    aria-label={`Pax ${i + 1}: carta`}
                    title="Carta"
                    aria-pressed={method === "carta"}
                    style={paxPayToggleStyle("carta", method === "carta", true)}
                    onClick={() => {
                      setPaxPaymentMethods((prev) => {
                        const next = [...prev];
                        while (next.length <= i) next.push("contanti");
                        next[i] = "carta";
                        return next;
                      });
                    }}
                    disabled={submitting}
                  >
                    💳
                  </button>
                </div>
                <input
                  id={tid(`pax-price-${i}`)}
                  type="number"
                  min={0}
                  step={0.01}
                  className={styles.fieldInput}
                  aria-label={`Importo € pax ${i + 1}`}
                  placeholder="€"
                  value={paxPrices[i] ?? 0}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const v = raw === "" ? 0 : parseFloat(raw);
                    setPaxPrices((prev) => {
                      const next = [...prev];
                      while (next.length <= i) next.push(0);
                      next[i] = Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0;
                      return next;
                    });
                  }}
                  style={{
                    fontSize: 12,
                    padding: "6px 8px",
                    minHeight: 34,
                    width: "100%",
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
      {paymentFieldsetFooter ? (
        <div style={{ marginTop: "var(--space-2)" }}>{paymentFieldsetFooter}</div>
      ) : null}
    </fieldset>
  );
}

export function SerataReservationFormBody({
  idPrefix,
  tablesSortedForSelect,
  venueTableId,
  setVenueTableId,
  guestName,
  setGuestName,
  zone,
  setZone,
  prName,
  setPrName,
  pax,
  onPaxInputChange,
  paxNumForForm,
  paxPaymentMethods,
  setPaxPaymentMethods,
  paxPrices,
  setPaxPrices,
  bulkAllPrice,
  setBulkAllPrice,
  setAllPaxPayment,
  applyBulkPriceToAllPax,
  paxPaymentCartaCount,
  paxPaymentContantiCount,
  paxPricesSubtotal,
  paxPaid,
  setPaxPaid,
  notes,
  setNotes,
  error,
  submitting,
  onSubmit,
  submitLabel,
  extraActions,
  modalLayout = false,
  lockedVenueTableCode,
  clienteFieldLabel = "Cliente",
  leftColumnTop,
  paymentFieldsetFooter,
  primarySubmitDisabled = false,
  locationZoneNames = [],
  zoneConfigHint = null,
  modalPaymentAside = false,
}: SerataReservationFormBodyProps) {
  const tid = (s: string) => `${idPrefix}-${s}`;

  const zoneRows = buildZoneSelectRows(locationZoneNames, zone);
  const zoneSelectDisabled =
    zoneConfigHint != null || zoneSelectShouldDisable(locationZoneNames, zone);
  const zoneHelpText =
    zoneConfigHint ??
    (!zoneConfigHint && zoneSelectDisabled
      ? "Nessuna zona configurata per questa sede. Aggiungile da Sedi → seleziona la sede."
      : null);

  /**
   * Stesso schema di `LiveTableEditPanel`: la colonna destra «paganti» (modalLayout) deve seguire `pax`
   * in tempo reale, senza dipendere da logica nel parent del modale.
   */
  useEffect(() => {
    if (!modalLayout) return;
    setPaxPaymentMethods((prev) => {
      const next = prev.slice(0, paxNumForForm);
      while (next.length < paxNumForForm) next.push("contanti");
      return next;
    });
    setPaxPrices((prev) => {
      const next = prev.slice(0, paxNumForForm);
      while (next.length < paxNumForForm) next.push(0);
      return next;
    });
    setPaxPaid((prev) => {
      const next = prev.slice(0, paxNumForForm);
      while (next.length < paxNumForForm) next.push(false);
      return next;
    });
  }, [modalLayout, paxNumForForm]);

  const paymentModalInline =
    modalLayout && !modalPaymentAside && paxNumForForm > 0 ? (
      <SerataReservationModalPaymentAside
        idPrefix={idPrefix}
        paxNumForForm={paxNumForForm}
        paxPaymentMethods={paxPaymentMethods}
        setPaxPaymentMethods={setPaxPaymentMethods}
        paxPrices={paxPrices}
        setPaxPrices={setPaxPrices}
        bulkAllPrice={bulkAllPrice}
        setBulkAllPrice={setBulkAllPrice}
        setAllPaxPayment={setAllPaxPayment}
        applyBulkPriceToAllPax={applyBulkPriceToAllPax}
        paxPaymentCartaCount={paxPaymentCartaCount}
        paxPaymentContantiCount={paxPaymentContantiCount}
        paxPricesSubtotal={paxPricesSubtotal}
        paxPaid={paxPaid}
        setPaxPaid={setPaxPaid}
        paymentFieldsetFooter={paymentFieldsetFooter}
        submitting={submitting}
      />
    ) : null;

  const paymentFieldset =
    !modalLayout && paxNumForForm > 0 ? (
      <fieldset
        style={{
          border: "1px solid color-mix(in srgb, var(--muted) 35%, transparent)",
          borderRadius: "var(--r-m)",
          padding: "var(--space-3)",
          margin: 0,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <legend className={styles.serataFieldLabel} style={{ padding: "0 var(--space-1)" }}>
          Pagamento per pax
        </legend>
        <div style={{ marginBottom: "var(--space-3)" }}>
          <p className={styles.pageDesc} style={{ margin: "0 0 6px", fontSize: 12 }}>
            {paxPaymentCartaCount} carta · {paxPaymentContantiCount} contanti
          </p>
          <p className={styles.pageDesc} style={{ margin: "0 0 8px", fontSize: 12 }}>
            {countPaxPaidInFlags(paxPaid.slice(0, paxNumForForm))}/{paxNumForForm} pagato
          </p>
          <p
            style={{
              margin: 0,
              fontSize: "1.05rem",
              fontWeight: 700,
              letterSpacing: "0.02em",
            }}
          >
            Prezzo totale:{" "}
            {paxPricesSubtotal.toLocaleString("it-IT", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            €
          </p>
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "var(--space-2)",
            marginBottom: "var(--space-2)",
          }}
        >
          <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Metodo per tutti:</span>
          <div style={{ display: "flex", gap: 6, minWidth: 0, flex: "1 1 200px", maxWidth: 280 }}>
            <button
              type="button"
              aria-pressed={paxPaymentContantiCount === paxNumForForm && paxNumForForm > 0}
              style={paxPayToggleStyle(
                "contanti",
                paxPaymentContantiCount === paxNumForForm && paxNumForForm > 0
              )}
              onClick={() => setAllPaxPayment("contanti")}
              disabled={submitting}
            >
              💵 Contanti
            </button>
            <button
              type="button"
              aria-pressed={paxPaymentCartaCount === paxNumForForm && paxNumForForm > 0}
              style={paxPayToggleStyle("carta", paxPaymentCartaCount === paxNumForForm && paxNumForForm > 0)}
              onClick={() => setAllPaxPayment("carta")}
              disabled={submitting}
            >
              💳 Carta
            </button>
          </div>
        </div>
        {/* Toggle bulk "Tutti pagati": stesso pattern del modale aside (vedi sopra in questo file). */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "var(--space-2)",
            marginBottom: "var(--space-2)",
          }}
        >
          <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Pagamento:</span>
          <div style={{ display: "flex", gap: 6, minWidth: 0, flex: "1 1 200px", maxWidth: 280 }}>
            {(() => {
              const allPaid =
                paxNumForForm > 0 &&
                paxPaid.slice(0, paxNumForForm).every(Boolean) &&
                paxPaid.length >= paxNumForForm;
              return (
                <button
                  type="button"
                  aria-pressed={allPaid}
                  style={paxPayToggleStyle("carta", allPaid)}
                  onClick={() =>
                    setPaxPaid(() => Array.from({ length: paxNumForForm }, () => !allPaid))
                  }
                  disabled={submitting || paxNumForForm <= 0}
                >
                  {allPaid ? "✓ Tutti pagati" : "Marca tutti come pagati"}
                </button>
              );
            })()}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "var(--space-2)",
            marginBottom: "var(--space-3)",
          }}
        >
          <label htmlFor={tid("unit-price")} style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>
            Prezzo unitario per tutti (€)
          </label>
          <input
            id={tid("unit-price")}
            type="text"
            inputMode="decimal"
            className={styles.fieldInput}
            value={bulkAllPrice}
            onChange={(e) => setBulkAllPrice(e.target.value)}
            placeholder="es. 25,00"
            autoComplete="off"
            style={{ maxWidth: "7.5rem", fontSize: 13, padding: "6px 10px", minHeight: 36 }}
          />
          <span className={serateDash.cellActions}>
            <button
              type="button"
              className={`btn small ${serateDash.actNeutral}`}
              onClick={applyBulkPriceToAllPax}
              disabled={submitting || paxNumForForm <= 0}
            >
              Applica a tutti
            </button>
          </span>
        </div>
        <div
          style={{
            minHeight: 0,
            maxHeight: "min(260px, 42vh)",
            overflowY: "auto",
            overflowX: "hidden",
            padding: "var(--space-2)",
            borderRadius: "var(--r-m)",
            background: "color-mix(in srgb, var(--surface) 65%, transparent)",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(8.25rem, 1fr))",
              gap: "var(--space-2)",
              alignItems: "stretch",
            }}
          >
            {Array.from({ length: paxNumForForm }, (_, i) => {
              const method = paxPaymentMethods[i] ?? "contanti";
              return (
                <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "var(--space-2)",
                      minWidth: 0,
                      width: "100%",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        color: "var(--muted)",
                        fontWeight: 600,
                        letterSpacing: "0.02em",
                      }}
                    >
                      #{i + 1}
                    </span>
                    <PaxPaidCheckbox
                      idPrefix={idPrefix}
                      index={i}
                      paxPaid={paxPaid}
                      setPaxPaid={setPaxPaid}
                      submitting={submitting}
                    />
                  </div>
                  <div
                    role="group"
                    aria-label={`Pagamento pax ${i + 1}`}
                    style={{ display: "flex", gap: 6, width: "100%" }}
                  >
                    <button
                      type="button"
                      id={tid(`pax-pay-c-${i}`)}
                      aria-label={`Pax ${i + 1}: contanti`}
                      title="Contanti"
                      aria-pressed={method === "contanti"}
                      style={paxPayToggleStyle("contanti", method === "contanti", true)}
                      onClick={() => {
                        setPaxPaymentMethods((prev) => {
                          const next = [...prev];
                          while (next.length <= i) next.push("contanti");
                          next[i] = "contanti";
                          return next;
                        });
                      }}
                      disabled={submitting}
                    >
                      💵
                    </button>
                    <button
                      type="button"
                      id={tid(`pax-pay-k-${i}`)}
                      aria-label={`Pax ${i + 1}: carta`}
                      title="Carta"
                      aria-pressed={method === "carta"}
                      style={paxPayToggleStyle("carta", method === "carta", true)}
                      onClick={() => {
                        setPaxPaymentMethods((prev) => {
                          const next = [...prev];
                          while (next.length <= i) next.push("contanti");
                          next[i] = "carta";
                          return next;
                        });
                      }}
                      disabled={submitting}
                    >
                      💳
                    </button>
                  </div>
                  <input
                    id={tid(`pax-price-${i}`)}
                    type="number"
                    min={0}
                    step={0.01}
                    className={styles.fieldInput}
                    aria-label={`Importo € pax ${i + 1}`}
                    placeholder="€"
                    value={paxPrices[i] ?? 0}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const v = raw === "" ? 0 : parseFloat(raw);
                      setPaxPrices((prev) => {
                        const next = [...prev];
                        while (next.length <= i) next.push(0);
                        next[i] = Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0;
                        return next;
                      });
                    }}
                    style={{
                      fontSize: 12,
                      padding: "6px 8px",
                      minHeight: 34,
                      width: "100%",
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
        {paymentFieldsetFooter ? (
          <div style={{ marginTop: "var(--space-2)" }}>{paymentFieldsetFooter}</div>
        ) : null}
      </fieldset>
    ) : null;

  const mainFieldsGrid = (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: modalLayout ? "repeat(2, minmax(0, 1fr))" : "1fr",
        gap: "var(--space-3)",
        alignContent: "start",
      }}
    >
      {lockedVenueTableCode ? (
        <div className={styles.field}>
          <span className={styles.serataFieldLabel}>Tavolo</span>
          <div
            className={styles.fieldInput}
            style={{
              opacity: 0.92,
              display: "flex",
              alignItems: "center",
              minHeight: 40,
            }}
          >
            {lockedVenueTableCode}
          </div>
        </div>
      ) : (
        <div className={styles.field}>
          <label className={styles.serataFieldLabel} htmlFor={tid("table")}>
            Tavolo
          </label>
          <select
            id={tid("table")}
            className={styles.fieldSelect}
            value={venueTableId}
            onChange={(e) => setVenueTableId(e.target.value)}
            required
          >
            <option value="">Seleziona tavolo</option>
            {tablesSortedForSelect.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code}
                {t.name ? ` — ${t.name}` : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className={styles.field}>
        <label className={styles.serataFieldLabel} htmlFor={tid("guest")}>
          {clienteFieldLabel}
        </label>
        <input
          id={tid("guest")}
          type="text"
          className={styles.fieldInput}
          value={guestName}
          onChange={(e) => setGuestName(e.target.value)}
          placeholder="Nome cliente"
        />
      </div>
      <div className={styles.field}>
        <label className={styles.serataFieldLabel} htmlFor={tid("zone")}>
          Zona
        </label>
        <select
          id={tid("zone")}
          className={styles.fieldSelect}
          value={zone}
          onChange={(e) => setZone(e.target.value)}
          disabled={zoneSelectDisabled}
          aria-describedby={zoneHelpText ? `${tid("zone")}-hint` : undefined}
        >
          <option value="">— Nessuna zona —</option>
          {zoneRows.map((r) => (
            <option key={`${r.value}-${r.label}`} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        {zoneHelpText ? (
          <p
            id={`${tid("zone")}-hint`}
            className={styles.pageDesc}
            style={{ marginTop: "var(--space-1)", fontSize: 12, color: "var(--muted)" }}
          >
            {zoneHelpText}
          </p>
        ) : null}
      </div>
      <div className={styles.field}>
        <label className={styles.serataFieldLabel} htmlFor={tid("pr")}>
          Nome PR
        </label>
        <input
          id={tid("pr")}
          type="text"
          className={styles.fieldInput}
          value={prName}
          onChange={(e) => setPrName(e.target.value)}
          placeholder="Nome PR"
          autoComplete="off"
        />
      </div>
      <div className={styles.field} style={modalLayout ? { gridColumn: "1 / -1" } : undefined}>
        <label className={styles.serataFieldLabel} htmlFor={tid("pax")}>
          Pax
        </label>
        <input
          id={tid("pax")}
          type="number"
          min={0}
          className={styles.fieldInput}
          value={pax}
          onChange={(e) => onPaxInputChange(e.target.value)}
          placeholder="0"
        />
      </div>
    </div>
  );

  return (
    <form
      onSubmit={onSubmit}
      className={styles.formStack}
      style={{
        maxWidth: modalLayout ? "100%" : paxNumForForm > 8 ? "min(36rem, 100%)" : "100%",
        marginTop: 0,
        gap: modalLayout ? "var(--space-4)" : undefined,
      }}
    >
      {modalLayout ? (
        modalPaymentAside ? (
          <>
            {leftColumnTop ? (
              <div style={{ marginBottom: "var(--space-3)" }}>{leftColumnTop}</div>
            ) : null}
            {mainFieldsGrid}
          </>
        ) : (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "var(--space-4)",
              alignItems: "stretch",
            }}
          >
            <div style={{ flex: paxNumForForm > 0 ? "1 1 300px" : "1 1 100%", minWidth: 0 }}>
              {leftColumnTop ? (
                <div style={{ marginBottom: "var(--space-3)" }}>{leftColumnTop}</div>
              ) : null}
              {mainFieldsGrid}
            </div>
            {paxNumForForm > 0 ? (
              <div style={{ flex: "1 1 300px", minWidth: 0, display: "flex", flexDirection: "column" }}>
                {paymentModalInline}
              </div>
            ) : null}
          </div>
        )
      ) : (
        <>
          {mainFieldsGrid}
          {paymentFieldset}
        </>
      )}
      <div className={styles.field}>
        <label className={styles.serataFieldLabel} htmlFor={tid("notes")}>
          Note
        </label>
        <input
          id={tid("notes")}
          type="text"
          className={styles.fieldInput}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Note"
        />
      </div>
      {error && <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>}
      <div>
        <span className={`${serateDash.cellActions} ${serateDash.cellActionsInlineStart}`}>
          <button
            type="submit"
            className={`btn small ${serateDash.actPrimary}`}
            disabled={submitting || primarySubmitDisabled}
          >
            {submitting ? "Salvataggio…" : submitLabel}
          </button>
          {extraActions}
        </span>
      </div>
    </form>
  );
}
