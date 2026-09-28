"use client";

import { useCallback, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import {
  ASSIGNABLE_CLUB_ROLES,
  roleLabelIt,
  canManageTargetRole,
} from "@/lib/session";

type MemberRow = {
  userId: string;
  role: string;
  scopeType: string;
  scopeLocationIdsJson?: string | null;
  createdAt: string;
  email: string;
  displayName: string;
};

type InviteRow = {
  id: string;
  email: string;
  role: string;
  scopeType?: string;
  scopeLocationIdsJson?: string | null;
  expiresAt: number;
  createdAt: number;
};

type LocationOption = { id: string; name: string };

type Props = {
  clubSlug: string;
  actorRole: string;
  actorUserId: string;
  initialMembers: MemberRow[];
  initialInvites: InviteRow[];
  locations: LocationOption[];
};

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

/** Checkbox list to pick scoped locations (shared by invite form + member scope editor). */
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

const cellStyle = { padding: "var(--space-3) var(--space-4)" } as const;

const selectStyle = {
  background: "var(--bg-elev)",
  color: "var(--text)",
  border: "1px solid var(--line)",
  borderRadius: "var(--r-s)",
  padding: "var(--space-1) var(--space-2)",
  fontSize: 13,
} as const;

function readError(json: { error?: string | { message?: string } } | null): string {
  const err = json?.error;
  if (typeof err === "object" && err?.message) return err.message;
  if (typeof err === "string") return err;
  return "Errore";
}

export function TeamClient({
  clubSlug,
  actorRole,
  actorUserId,
  initialMembers,
  initialInvites,
  locations,
}: Props) {
  const [members, setMembers] = useState<MemberRow[]>(initialMembers);
  const [invites, setInvites] = useState<InviteRow[]>(initialInvites);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("staff");
  const [inviteScopeType, setInviteScopeType] = useState<"ALL" | "LIMITED">("ALL");
  const [inviteScopeIds, setInviteScopeIds] = useState<string[]>([]);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  // Per-member scope editor (SC4): which member's scope row is open + its draft state.
  const [scopeEditUserId, setScopeEditUserId] = useState<string | null>(null);
  const [scopeEditType, setScopeEditType] = useState<"ALL" | "LIMITED">("ALL");
  const [scopeEditIds, setScopeEditIds] = useState<string[]>([]);

  const locationNameById = new Map(locations.map((l) => [l.id, l.name]));

  function scopeSummary(scopeType: string, json: string | null | undefined): string {
    if (scopeType !== "LIMITED") return "Tutte le sedi";
    const names = parseScopeIds(json).map((id) => locationNameById.get(id) ?? id);
    return names.length ? names.join(", ") : "Accesso limitato";
  }

  const base = `/api/club/${encodeURIComponent(clubSlug)}`;

  // Ruoli che l'attore corrente può assegnare (esclude owner/admin se non è owner).
  const assignableRoles = ASSIGNABLE_CLUB_ROLES.filter((r) =>
    canManageTargetRole(actorRole, r)
  );

  const reload = useCallback(async () => {
    const res = await fetch(`${base}/members`, { credentials: "include", cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok && json.data) {
      setMembers(json.data.members as MemberRow[]);
      setInvites(json.data.pendingInvites as InviteRow[]);
    }
  }, [base]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    setInviteNotice(null);
    setInviteLoading(true);
    try {
      const res = await fetch(`${base}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: inviteRole,
          scopeType: inviteScopeType,
          scopeLocationIds: inviteScopeType === "LIMITED" ? inviteScopeIds : [],
        }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        setInviteEmail("");
        setInviteRole("staff");
        setInviteScopeType("ALL");
        setInviteScopeIds([]);
        setShowInviteForm(false);
        setInviteNotice(
          json.data?.emailSent
            ? "Invito inviato via email."
            : "Invito creato (email non configurata: copia il link dagli inviti pendenti se serve)."
        );
        await reload();
        return;
      }
      setActionError(readError(json));
    } finally {
      setInviteLoading(false);
    }
  }

  async function handleRoleChange(member: MemberRow, newRole: string) {
    if (newRole === member.role) return;
    setActionError(null);
    setBusyKey(`role:${member.userId}`);
    try {
      const res = await fetch(`${base}/members/${encodeURIComponent(member.userId)}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        await reload();
        return;
      }
      setActionError(readError(json));
    } finally {
      setBusyKey(null);
    }
  }

  function openScopeEditor(member: MemberRow) {
    setActionError(null);
    setScopeEditUserId(member.userId);
    setScopeEditType(member.scopeType === "LIMITED" ? "LIMITED" : "ALL");
    setScopeEditIds(parseScopeIds(member.scopeLocationIdsJson));
  }

  async function handleScopeSave(member: MemberRow) {
    setActionError(null);
    setBusyKey(`scope:${member.userId}`);
    try {
      const res = await fetch(`${base}/members/${encodeURIComponent(member.userId)}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: member.role,
          scopeType: scopeEditType,
          scopeLocationIds: scopeEditType === "LIMITED" ? scopeEditIds : [],
        }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        setScopeEditUserId(null);
        await reload();
        return;
      }
      setActionError(readError(json));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRevokeMember(member: MemberRow) {
    if (
      !window.confirm(
        `Revocare l'accesso a ${member.displayName || member.email}? Potrai reinvitarlo in seguito.`
      )
    )
      return;
    setActionError(null);
    setBusyKey(`revoke:${member.userId}`);
    try {
      const res = await fetch(`${base}/members/${encodeURIComponent(member.userId)}/revoke`, {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        await reload();
        return;
      }
      setActionError(readError(json));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRevokeInvite(invite: InviteRow) {
    setActionError(null);
    setBusyKey(`invite:${invite.id}`);
    try {
      const res = await fetch(`${base}/invites/${encodeURIComponent(invite.id)}/revoke`, {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        await reload();
        return;
      }
      setActionError(readError(json));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className={styles.sectionStack}>
      {actionError ? (
        <p style={{ color: "#f8b4b4", fontSize: 14, margin: 0 }}>{actionError}</p>
      ) : null}

      {/* Membri attivi */}
      <section>
        <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
          Membri ({members.length})
        </h2>
        <div style={{ border: "1px solid var(--line)", borderRadius: "var(--r-m)", overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ background: "var(--bg-elev)", textAlign: "left" }}>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Nome</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Email</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Ruolo</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Sede</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}></th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const canManage = canManageTargetRole(actorRole, m.role);
                const isSelf = m.userId === actorUserId;
                // Opzioni del select: i ruoli assegnabili + (sempre) il ruolo attuale.
                const roleOptions = Array.from(new Set([m.role, ...assignableRoles]));
                return (
                  <tr key={m.userId} style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={cellStyle}>
                      {m.displayName || "—"}
                      {isSelf ? <span style={{ color: "var(--muted)" }}> (tu)</span> : null}
                    </td>
                    <td style={{ ...cellStyle, color: "var(--muted)" }}>{m.email}</td>
                    <td style={cellStyle}>
                      {canManage ? (
                        <select
                          value={m.role}
                          aria-label={`Ruolo di ${m.email}`}
                          style={selectStyle}
                          disabled={busyKey === `role:${m.userId}`}
                          onChange={(e) => void handleRoleChange(m, e.target.value)}
                        >
                          {roleOptions.map((r) => (
                            <option key={r} value={r}>
                              {roleLabelIt(r)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        roleLabelIt(m.role)
                      )}
                    </td>
                    <td style={{ ...cellStyle, color: "var(--muted)" }}>
                      <span>{scopeSummary(m.scopeType, m.scopeLocationIdsJson)}</span>
                      {canManage ? (
                        <button
                          type="button"
                          className={styles.btnGhost}
                          onClick={() =>
                            scopeEditUserId === m.userId ? setScopeEditUserId(null) : openScopeEditor(m)
                          }
                          style={{ padding: "2px 8px", fontSize: 12, marginLeft: "var(--space-2)" }}
                        >
                          {scopeEditUserId === m.userId ? "Chiudi" : "Modifica"}
                        </button>
                      ) : null}
                    </td>
                    <td style={{ ...cellStyle, textAlign: "right" }}>
                      {canManage ? (
                        <button
                          type="button"
                          className={styles.btnGhost}
                          disabled={busyKey === `revoke:${m.userId}`}
                          onClick={() => void handleRevokeMember(m)}
                          style={{ padding: "6px 12px", fontSize: 12.5 }}
                        >
                          Revoca
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {/* SC4: inline scope editor row */}
              {(() => {
                const editing = members.find((m) => m.userId === scopeEditUserId);
                if (!editing || !canManageTargetRole(actorRole, editing.role)) return null;
                return (
                  <tr key="scope-editor" style={{ borderTop: "1px solid var(--line)", background: "var(--bg-elev)" }}>
                    <td style={cellStyle} colSpan={4}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", maxWidth: "28rem" }}>
                        <strong style={{ fontSize: 13 }}>
                          Accesso sedi · {editing.displayName || editing.email}
                        </strong>
                        <select
                          value={scopeEditType}
                          aria-label="Tipo di accesso"
                          style={selectStyle}
                          onChange={(e) => setScopeEditType(e.target.value === "LIMITED" ? "LIMITED" : "ALL")}
                        >
                          <option value="ALL">Tutte le sedi</option>
                          <option value="LIMITED">Solo sedi selezionate</option>
                        </select>
                        {scopeEditType === "LIMITED" ? (
                          <LocationPicker
                            locations={locations}
                            selected={scopeEditIds}
                            idPrefix={`edit-${editing.userId}`}
                            onToggle={(id) =>
                              setScopeEditIds((prev) =>
                                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                              )
                            }
                          />
                        ) : null}
                        <div style={{ display: "flex", gap: "var(--space-2)" }}>
                          <button
                            type="button"
                            className={styles.pageCta}
                            disabled={busyKey === `scope:${editing.userId}`}
                            onClick={() => void handleScopeSave(editing)}
                            style={{ padding: "6px 14px", fontSize: 13 }}
                          >
                            {busyKey === `scope:${editing.userId}` ? "Salvataggio…" : "Salva accesso"}
                          </button>
                          <button
                            type="button"
                            className={styles.btnGhost}
                            onClick={() => setScopeEditUserId(null)}
                            style={{ padding: "6px 14px", fontSize: 13 }}
                          >
                            Annulla
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </div>
      </section>

      {/* Inviti pendenti */}
      <section style={{ marginTop: "var(--space-6)" }}>
        <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
          Inviti pendenti ({invites.length})
        </h2>
        {invites.length === 0 ? (
          <p className={styles.pageDesc}>Nessun invito in attesa.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, maxWidth: "40rem" }}>
            {invites.map((inv) => (
              <li
                key={inv.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "var(--space-3)",
                  padding: "var(--space-2) var(--space-3)",
                  background: "var(--surface)",
                  borderRadius: "var(--r-m)",
                  marginBottom: "var(--space-2)",
                  fontSize: 14,
                  flexWrap: "wrap",
                }}
              >
                <span>
                  {inv.email} · <span style={{ color: "var(--muted)" }}>{roleLabelIt(inv.role)}</span>
                  {inv.scopeType === "LIMITED" ? (
                    <span style={{ color: "var(--muted)" }}>
                      {" "}· {scopeSummary("LIMITED", inv.scopeLocationIdsJson)}
                    </span>
                  ) : null}
                  <span style={{ color: "var(--muted)" }}>
                    {" "}
                    · scade il {new Date(inv.expiresAt).toLocaleDateString("it-IT")}
                  </span>
                </span>
                <button
                  type="button"
                  className={styles.btnGhost}
                  disabled={busyKey === `invite:${inv.id}`}
                  onClick={() => void handleRevokeInvite(inv)}
                  style={{ padding: "6px 12px", fontSize: 12.5 }}
                >
                  Revoca invito
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Nuovo invito */}
      <section style={{ marginTop: "var(--space-6)" }}>
        {inviteNotice ? (
          <p style={{ color: "var(--accent)", fontSize: 14, marginBottom: "var(--space-3)" }}>
            {inviteNotice}
          </p>
        ) : null}
        {!showInviteForm ? (
          <button
            type="button"
            className={styles.pageCta}
            onClick={() => {
              setShowInviteForm(true);
              setInviteNotice(null);
            }}
          >
            <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>
              ＋
            </span>
            <span>Invita un membro</span>
          </button>
        ) : (
          <form
            onSubmit={handleInvite}
            className={styles.formStack}
            style={{ maxWidth: "28rem" }}
          >
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="invite-email">
                Email
              </label>
              <input
                id="invite-email"
                type="email"
                className={styles.fieldInput}
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="persona@email.it"
                required
                autoFocus
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="invite-role">
                Ruolo
              </label>
              <select
                id="invite-role"
                className={styles.fieldSelect}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {roleLabelIt(r)}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="invite-scope">
                Accesso sedi
              </label>
              <select
                id="invite-scope"
                className={styles.fieldSelect}
                value={inviteScopeType}
                onChange={(e) => setInviteScopeType(e.target.value === "LIMITED" ? "LIMITED" : "ALL")}
              >
                <option value="ALL">Tutte le sedi</option>
                <option value="LIMITED">Solo sedi selezionate</option>
              </select>
            </div>
            {inviteScopeType === "LIMITED" ? (
              <div className={styles.field}>
                <LocationPicker
                  locations={locations}
                  selected={inviteScopeIds}
                  idPrefix="invite"
                  onToggle={(id) =>
                    setInviteScopeIds((prev) =>
                      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                    )
                  }
                />
              </div>
            ) : null}
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <button type="submit" className={styles.pageCta} disabled={inviteLoading}>
                {inviteLoading ? "Invio…" : "Invia invito"}
              </button>
              <button
                type="button"
                className={styles.btnGhost}
                onClick={() => {
                  setShowInviteForm(false);
                  setActionError(null);
                }}
              >
                Annulla
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
