"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { Table, PaymentEntry, PaymentMethod } from "./types";
import { PAYMENT_METHODS, totalPaidAmount, paidCount } from "./types";

type TableEditorModalProps = {
  table: Table;
  onSave: (patch: Partial<Table>) => void;
  onClose: () => void;
  onDelete: () => void;
};

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Contanti",
  card: "Carta",
  other: "Altro",
};

export default function TableEditorModal({
  table,
  onSave,
  onClose,
  onDelete,
}: TableEditorModalProps) {
  const [name, setName] = useState(table.name);
  const [capacity, setCapacity] = useState(table.capacity);
  const [payments, setPayments] = useState<PaymentEntry[]>(
    table.payments.length > 0
      ? [...table.payments]
      : Array.from({ length: Math.max(1, table.capacity) }, (_, i) => ({
          personLabel: `Persona ${i + 1}`,
          amount: 0,
          method: "cash" as PaymentMethod,
          paid: false,
        }))
  );

  const totalPaid = totalPaidAmount(payments);
  const paid = paidCount(payments);

  useEffect(() => {
    const next = Math.max(paid, capacity);
    if (payments.length < next) {
      setPayments((prev) => [
        ...prev,
        ...Array.from({ length: next - prev.length }, (_, i) => ({
          personLabel: `Persona ${prev.length + i + 1}`,
          amount: 0,
          method: "cash" as PaymentMethod,
          paid: false,
        })),
      ]);
    } else if (payments.length > next && next > 0) {
      setPayments((prev) => prev.slice(0, next));
    }
  }, [capacity, paid, payments.length]);

  const handleSave = useCallback(() => {
    onSave({
      name: name.trim() || table.name,
      capacity: Math.max(0, capacity),
      payments: payments.slice(0, capacity),
    });
    onClose();
  }, [name, capacity, payments, table.name, onSave, onClose]);

  const updatePayment = useCallback((index: number, patch: Partial<PaymentEntry>) => {
    setPayments((prev) =>
      prev.map((p, i) => (i === index ? { ...p, ...patch } : p))
    );
  }, []);

  return (
    <>
      <div
        className="modal-backdrop"
        style={{ zIndex: 45 }}
        aria-hidden
        onClick={onClose}
      />
      <div
        className="glass modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Modifica tavolo"
        style={{
          position: "fixed",
          zIndex: 50,
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          minWidth: 360,
          maxWidth: "92vw",
          maxHeight: "85vh",
          overflow: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="stack-sm">
          <h3 className="h4" style={{ margin: 0 }}>
            Modifica tavolo
          </h3>

          <div className="field">
            <label className="label">Nome</label>
            <input
              type="text"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tavolo 1"
            />
          </div>

          <div className="field">
            <label className="label">Posti (pax)</label>
            <input
              type="number"
              min={0}
              className="input"
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value) || 0)}
            />
          </div>

          <div style={{ marginTop: 8 }}>
            <p className="label" style={{ marginBottom: 6 }}>
              Pagamenti — {paid}/{capacity} pagati · Totale €{totalPaid.toFixed(2)}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {payments.slice(0, Math.max(capacity, 1)).map((p, i) => (
                <div
                  key={i}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 80px 100px auto",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <input
                    type="text"
                    className="input"
                    value={p.personLabel}
                    onChange={(e) => updatePayment(i, { personLabel: e.target.value })}
                    placeholder="Etichetta"
                    style={{ fontSize: 13 }}
                  />
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    className="input"
                    value={p.amount || ""}
                    onChange={(e) =>
                      updatePayment(i, { amount: Number(e.target.value) || 0 })
                    }
                    placeholder="€"
                    style={{ fontSize: 13 }}
                  />
                  <select
                    className="input"
                    value={p.method}
                    onChange={(e) =>
                      updatePayment(i, {
                        method: e.target.value as PaymentMethod,
                      })
                    }
                    style={{ fontSize: 13 }}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                  <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={p.paid}
                      onChange={(e) =>
                        updatePayment(i, { paid: e.target.checked })
                      }
                    />
                    <span className="small">Pagato</span>
                  </label>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              marginTop: 16,
            }}
          >
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-danger" onClick={onDelete} aria-label="Elimina">
                Elimina
              </button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                Chiudi
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSave}>
                Salva
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
