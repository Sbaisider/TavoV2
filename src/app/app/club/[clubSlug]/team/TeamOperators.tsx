"use client";

import { useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import { ASSIGNABLE_CLUB_ROLES, roleLabelIt, canManageTargetRole } from "@/lib/session";

type OperatorRow = {
  userId: string;
  displayName: string;
  role: string;
  scopeType?: string;
  scopeLocationIdsJson?: string | null;
};

type LocationOption = { id: string; name: string };

type Props = {
  clubSlug: string;
  actorRole: string;
  initialOperators: OperatorRow[];
  locations: LocationOption[];
};

function readError(json: { error?: string | { message?: string } } | null): string {
  const err = json?.error;
  if (typeof err === "object" && err?.message) return err.message;
  if (typeof err === "string") return err;
  return "Errore";
}

/** Parse a stored scope_location_ids_json into a string[] (defensive). */
function parseScopeIds(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Checkbox list to pick scoped locations (mirrors the invito membri picker). */
function LocationPicker({
  locations,
  selected,
  onToggle,
  idPrefix,
}: {
  locations: LocationOption[];
  selected: string[];
  onToggle: (id: string) => void;
  idPrefix: string;
}) {
  if (locations.length === 0) {
    return (
      <p style={{ color: "var(--muted)", fontSize: 13, margin: 0 }}>
        Nessuna sede configurata. Crea prima una sede per poter limitare l&apos;accesso.
      </p>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
      {locations.map((loc) => {
        const id = `${idPrefix}-loc-${loc.id}`;
        return (
          <label key={loc.id} htmlFor={id} style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", fontSize: 13 }}>
            <input
              id={id}
              type="checkbox"
              checked={selected.includes(loc.id)}
              onChange={() => onToggle(loc.id)}
            />
            {loc.name}
          </label>
        );
      })}
    </div>
  );
}

export function TeamOperators({ clubSlug, actorRole, initialOperators, locations }: Props) {
  const [operators, setOperators] = useState<OperatorRow[]>(initialOperators);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("cassa");
  const [pin, setPin] = useState("");
  const [scopeType, setScopeType] = useState<"ALL" | "LIMITED">("ALL");
  const [scopeIds, setScopeIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const [resetForUser, setResetForUser] = useState<string | null>(null);
  const [resetPin, setResetPin] = useState("");

  const base = `/api/club/${encodeURIComponent(clubSlug)}/operators`;
  const assignableRoles = ASSIGNABLE_CLUB_ROLES.filter((r) => canManageTargetRole(actorRole, r));

  const locationNameById = new Map(locations.map((l) => [l.id, l.name]));

  function scopeSummary(opScopeType: string | undefined, json: string | null | undefined): string {
    if (opScopeType !== "LIMITED") return "Tutte le sedi";
    const names = parseScopeIds(json).map((id) => locationNameById.get(id) ?? id);
    return names.length ? names.join(", ") : "Accesso limitato";
  }

  function resetForm() {
    setName("");
    setPin("");
    setRole("cassa");
    setScopeType("ALL");
    setScopeIds([]);
    setShowForm(false);
  }

  async function reload() {
    const res = await fetch(base, { credentials: "include", cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok) setOperators(json.data.operators as OperatorRow[]);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          role,
          pin: pin.trim(),
          scopeType,
          scopeLocationIds: scopeType === "LIMITED" ? scopeIds : [],
        }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        resetForm();
        await reload();
        return;
      }
      setError(readError(json));
    } finally {
      setCreating(false);
    }
  }

  async function handleResetPin(e: React.FormEvent, userId: string) {
    e.preventDefault();
    setError(null);
    setBusyKey(`pin:${userId}`);
    try {
      const res = await fetch(`${base}/${encodeURIComponent(userId)}/pin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: resetPin.trim() }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        setResetForUser(null);
        setResetPin("");
        return;
      }
      setError(readError(json));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRevoke(op: OperatorRow) {
    if (!window.confirm(`Disattivare l'operatore ${op.displayName}?`)) return;
    setError(null);
    setBusyKey(`revoke:${op.userId}`);
    try {
      const res = await fetch(`${base}/${encodeURIComponent(op.userId)}/revoke`, {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        await reload();
        return;
      }
      setError(readError(json));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section style={{ marginTop: "var(--space-8)" }}>
      <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-2)" }}>
        Operatori PIN ({operators.length})
      </h2>
      <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
        Profili senza email per lo staff su tablet condivisi. Accedono dal dispositivo con un PIN.
      </p>
      {error ? <p style={{ color: "#f8b4b4", fontSize: 14, margin: "0 0 var(--space-3)" }}>{error}</p> : null}

      {operators.length === 0 ? (
        <p className={styles.pageDesc}>Nessun operatore PIN.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0, maxWidth: "40rem" }}>
          {operators.map((op) => (
            <li
              key={op.userId}
              style={{
                padding: "var(--space-2) var(--space-3)",
                background: "var(--surface)",
                borderRadius: "var(--r-m)",
                marginBottom: "var(--space-2)",
                fontSize: 14,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "var(--space-3)",
                  flexWrap: "wrap",
                }}
              >
                <span>
                  {op.displayName} · <span style={{ color: "var(--muted)" }}>{roleLabelIt(op.role)}</span>
                  {" "}· <span style={{ color: "var(--muted)" }}>{scopeSummary(op.scopeType, op.scopeLocationIdsJson)}</span>
                </span>
                {canManageTargetRole(actorRole, op.role) ? (
                  <div style={{ display: "flex", gap: "var(--space-2)" }}>
                    <button
                      type="button"
                      className={styles.btnGhost}
                      onClick={() => {
                        setError(null);
                        setResetForUser(resetForUser === op.userId ? null : op.userId);
                        setResetPin("");
                      }}
                      style={{ padding: "6px 12px", fontSize: 12.5 }}
                    >
                      Reset PIN
                    </button>
                    <button
                      type="button"
                      className={styles.btnGhost}
                      disabled={busyKey === `revoke:${op.userId}`}
                      onClick={() => void handleRevoke(op)}
                      style={{ padding: "6px 12px", fontSize: 12.5 }}
                    >
                      Disattiva
                    </button>
                  </div>
                ) : null}
              </div>
              {resetForUser === op.userId ? (
                <form
                  onSubmit={(e) => handleResetPin(e, op.userId)}
                  style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{4,6}"
                    className={styles.fieldInput}
                    value={resetPin}
                    onChange={(e) => setResetPin(e.target.value)}
                    placeholder="Nuovo PIN (4-6 cifre)"
                    maxLength={6}
                    required
                    autoFocus
                  />
                  <button
                    type="submit"
                    className={styles.pageCta}
                    disabled={busyKey === `pin:${op.userId}`}
                    style={{ padding: "6px 12px", fontSize: 12.5 }}
                  >
                    Salva
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {!showForm ? (
        <button
          type="button"
          className={styles.pageCta}
          style={{ marginTop: "var(--space-3)" }}
          onClick={() => {
            setError(null);
            setShowForm(true);
          }}
        >
          <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>＋</span>
          <span>Nuovo operatore</span>
        </button>
      ) : (
        <form onSubmit={handleCreate} className={styles.formStack} style={{ marginTop: "var(--space-3)", maxWidth: "28rem" }}>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="op-name">Nome</label>
            <input id="op-name" type="text" className={styles.fieldInput} value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Marco (cassa)" required minLength={2} autoFocus />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="op-role">Ruolo</label>
            <select id="op-role" className={styles.fieldSelect} value={role} onChange={(e) => setRole(e.target.value)}>
              {assignableRoles.map((r) => (
                <option key={r} value={r}>{roleLabelIt(r)}</option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="op-pin">PIN (4-6 cifre)</label>
            <input id="op-pin" type="text" inputMode="numeric" pattern="\d{4,6}" className={styles.fieldInput} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="es. 1234" maxLength={6} required />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="op-scope">Accesso sedi</label>
            <select
              id="op-scope"
              className={styles.fieldSelect}
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value === "LIMITED" ? "LIMITED" : "ALL")}
            >
              <option value="ALL">Tutte le sedi</option>
              <option value="LIMITED">Solo sedi selezionate</option>
            </select>
          </div>
          {scopeType === "LIMITED" ? (
            <div className={styles.field}>
              <LocationPicker
                locations={locations}
                selected={scopeIds}
                idPrefix="op"
                onToggle={(id) =>
                  setScopeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
                }
              />
            </div>
          ) : null}
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <button type="submit" className={styles.pageCta} disabled={creating}>
              {creating ? "Creazione…" : "Crea operatore"}
            </button>
            <button type="button" className={styles.btnGhost} onClick={() => { resetForm(); setError(null); }}>
              Annulla
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
