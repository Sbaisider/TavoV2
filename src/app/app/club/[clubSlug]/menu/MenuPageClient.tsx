"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import type { Menu, Product } from "@/db/schema";
import { showClubToast } from "@/lib/club-toast";

type MenuItemRow = {
  id: string;
  menuId: string;
  productId: string;
  priceCents: number;
  isVisible: boolean;
  productName: string;
  productCategory: string;
  productImageUrl: string | null;
  productVolumeLabel: string | null;
  productActive: boolean;
};

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialMenus: Menu[];
  initialActiveMenuId: string | null;
};

/**
 * Pagina Menù — UI Ondata 2C (2026-06-02).
 *
 * Modello B multi-menù:
 *  - Dropdown menù in cima per scegliere quale stai editando.
 *  - Lista voci del menù selezionato con prezzo override + toggle visibile + rimuovi.
 *  - Bottoni: + Nuovo menù / Attiva / Disattiva / Archivia.
 *  - + Aggiungi voce: picker prodotto + prezzo.
 *  - Solo 1 menù attivo per tenant: indicato da badge amber in cima.
 */
export function MenuPageClient({ clubSlug, canEdit, initialMenus, initialActiveMenuId }: Props) {
  const router = useRouter();
  const [menus, setMenus] = useState<Menu[]>(initialMenus);
  const [selectedMenuId, setSelectedMenuId] = useState<string | null>(
    initialActiveMenuId ?? (initialMenus[0]?.id ?? null)
  );
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [busy, setBusy] = useState(false);

  const selectedMenu = useMemo(
    () => menus.find((m) => m.id === selectedMenuId) ?? null,
    [menus, selectedMenuId]
  );
  const activeMenu = useMemo(() => menus.find((m) => m.isActive) ?? null, [menus]);

  const refreshMenus = useCallback(async () => {
    const res = await fetch(`/api/club/${clubSlug}/menus`, { credentials: "include", cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok && Array.isArray(json.data)) {
      setMenus(json.data as Menu[]);
    }
  }, [clubSlug]);

  const refreshItems = useCallback(async () => {
    if (!selectedMenuId) {
      setItems([]);
      return;
    }
    setLoadingItems(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/menus/${selectedMenuId}/items`, {
        credentials: "include",
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data)) {
        setItems(json.data as MenuItemRow[]);
      } else {
        setItems([]);
      }
    } finally {
      setLoadingItems(false);
    }
  }, [clubSlug, selectedMenuId]);

  useEffect(() => {
    void refreshItems();
  }, [refreshItems]);

  async function handleActivate() {
    if (!selectedMenuId || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/menus/${selectedMenuId}/activate`, {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        showClubToast(json?.error?.message ?? "Attivazione fallita", { variant: "warning" });
        return;
      }
      await refreshMenus();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeactivate() {
    if (!selectedMenuId || busy) return;
    // ME3: disattivare il menù attivo blocca la creazione di nuovi ordini in cassa
    // finché non se ne attiva un altro. Conferma esplicita per evitare lo stop
    // accidentale durante una serata in corso.
    if (
      !window.confirm(
        "Disattivare il menù? Finché non ne attivi un altro, la cassa NON potrà creare nuovi ordini. Gli ordini già aperti non sono toccati."
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/menus/${selectedMenuId}/activate`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        showClubToast(json?.error?.message ?? "Disattivazione fallita", { variant: "warning" });
        return;
      }
      await refreshMenus();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    if (!selectedMenuId || busy) return;
    if (!confirm("Archiviare questo menù? Non sarà più visibile (ma resta a DB).")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/menus/${selectedMenuId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        showClubToast(json?.error?.message ?? "Archive fallito", { variant: "warning" });
        return;
      }
      await refreshMenus();
      // se il selezionato è l'archiviato, sposta selezione al primo altro non archiviato
      setMenus((prev) => {
        const rest = prev.filter((m) => m.id !== selectedMenuId);
        setSelectedMenuId(rest[0]?.id ?? null);
        return rest;
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handlePatchItemPrice(item: MenuItemRow, priceEur: string) {
    const cleaned = priceEur.trim().replace(",", ".");
    if (cleaned === "") return;
    const n = Number.parseFloat(cleaned);
    if (!Number.isFinite(n) || n < 0) {
      showClubToast("Prezzo non valido", { variant: "warning" });
      return;
    }
    const cents = Math.round(n * 100);
    const res = await fetch(
      `/api/club/${clubSlug}/menus/${item.menuId}/items/${item.id}`,
      {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceCents: cents }),
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      showClubToast(json?.error?.message ?? "Aggiornamento prezzo fallito", { variant: "warning" });
      void refreshItems();
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, priceCents: cents } : x)));
  }

  async function handleToggleVisibility(item: MenuItemRow) {
    const next = !item.isVisible;
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isVisible: next } : x)));
    const res = await fetch(
      `/api/club/${clubSlug}/menus/${item.menuId}/items/${item.id}`,
      {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isVisible: next }),
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isVisible: !next } : x)));
      showClubToast(json?.error?.message ?? "Toggle fallito", { variant: "warning" });
    }
  }

  async function handleRemoveItem(item: MenuItemRow) {
    if (!confirm(`Rimuovere "${item.productName}" da questo menù?`)) return;
    const res = await fetch(
      `/api/club/${clubSlug}/menus/${item.menuId}/items/${item.id}`,
      { method: "DELETE", credentials: "include" }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      showClubToast(json?.error?.message ?? "Rimozione fallita", { variant: "warning" });
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== item.id));
  }

  // Raggruppa items per categoria
  const groups = useMemo(() => {
    const map = new Map<string, MenuItemRow[]>();
    for (const it of items) {
      if (!map.has(it.productCategory)) map.set(it.productCategory, []);
      map.get(it.productCategory)!.push(it);
    }
    const cats = [...map.keys()].sort((a, b) => a.localeCompare(b, "it"));
    return cats.map((category) => ({ category, items: map.get(category)! }));
  }, [items]);

  // ME-B: sposta una voce su/giù dentro la sua categoria e persiste il nuovo
  // ordine dell'intero menù (sort_order denso) via /items/reorder. Ottimistico
  // con rollback se la chiamata fallisce.
  async function handleMoveItem(category: string, index: number, dir: -1 | 1) {
    if (reordering || !selectedMenuId) return;
    const grp = groups.find((g) => g.category === category);
    if (!grp) return;
    const target = index + dir;
    if (target < 0 || target >= grp.items.length) return;

    const newGroups = groups.map((g) => {
      if (g.category !== category) return g;
      const next = g.items.slice();
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...g, items: next };
    });
    const newFlat = newGroups.flatMap((g) => g.items);
    const prev = items;
    setItems(newFlat);
    setReordering(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/menus/${selectedMenuId}/items/reorder`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds: newFlat.map((i) => i.id) }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setItems(prev);
        showClubToast(json?.error?.message ?? "Riordino fallito", { variant: "warning" });
        return;
      }
      if (Array.isArray(json.data)) setItems(json.data as MenuItemRow[]);
    } catch {
      setItems(prev);
      showClubToast("Riordino fallito", { variant: "warning" });
    } finally {
      setReordering(false);
    }
  }

  const canReorder = canEdit && !!selectedMenu && !selectedMenu.archivedAt;

  if (menus.length === 0) {
    return (
      <>
        <div
          style={{
            padding: "var(--space-6)",
            textAlign: "center",
            color: "var(--muted)",
            border: "1px dashed var(--line)",
            borderRadius: 10,
          }}
        >
          <p style={{ margin: 0, marginBottom: 12 }}>
            Nessun menù ancora. Creane uno per iniziare.
          </p>
          {canEdit ? (
            <button type="button" onClick={() => setCreateOpen(true)} style={primaryBtnStyle}>
              + Nuovo menù
            </button>
          ) : null}
        </div>
        {createOpen ? (
          <CreateMenuModal
            clubSlug={clubSlug}
            onClose={() => setCreateOpen(false)}
            onCreated={async (m) => {
              await refreshMenus();
              setSelectedMenuId(m.id);
              setCreateOpen(false);
            }}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      {/* Toolbar */}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 5,
          padding: "var(--space-2) 0 var(--space-3)",
          background: "var(--bg)",
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
          marginBottom: "var(--space-3)",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <label style={{ fontSize: 12.5, color: "var(--muted)" }}>Menù:</label>
        <select
          value={selectedMenuId ?? ""}
          onChange={(e) => setSelectedMenuId(e.target.value || null)}
          style={inputStyle(220)}
        >
          {menus.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.isActive ? " · ATTIVO" : ""}
            </option>
          ))}
        </select>
        {selectedMenu?.isActive ? (
          <span
            style={{
              padding: "4px 10px",
              fontSize: 11,
              fontWeight: 600,
              color: "#f5b921",
              background: "rgba(245, 185, 33, 0.10)",
              border: "1px solid rgba(245, 185, 33, 0.35)",
              borderRadius: 999,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Attivo
          </span>
        ) : null}
        {canEdit ? (
          <div style={{ display: "inline-flex", gap: 6, marginLeft: "auto" }}>
            <button type="button" onClick={() => setCreateOpen(true)} style={ghostBtnStyle}>
              + Nuovo menù
            </button>
            {selectedMenu && !selectedMenu.isActive ? (
              <button type="button" onClick={handleActivate} disabled={busy} style={primaryBtnStyle}>
                Attiva
              </button>
            ) : null}
            {selectedMenu?.isActive ? (
              <button type="button" onClick={handleDeactivate} disabled={busy} style={ghostBtnStyle}>
                Disattiva
              </button>
            ) : null}
            {selectedMenu && !selectedMenu.isActive ? (
              <button type="button" onClick={handleArchive} disabled={busy} style={dangerBtnStyle}>
                Archivia
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {!activeMenu ? (
        <div
          style={{
            padding: "10px 14px",
            marginBottom: "var(--space-3)",
            color: "#f87171",
            background: "color-mix(in srgb, #f87171 10%, transparent)",
            border: "1px solid color-mix(in srgb, #f87171 40%, var(--line))",
            borderRadius: 8,
            fontSize: 12.5,
          }}
        >
          Nessun menù attivo. Il composer ordini non potrà creare nuovi ordini finché non
          attivi un menù.
        </div>
      ) : null}

      {/* Lista voci */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-3)" }}>
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>
          Voci di &quot;{selectedMenu?.name}&quot;
          <span style={{ color: "var(--muted)", fontWeight: 400, marginLeft: 8 }}>· {items.length}</span>
        </h2>
        {canEdit && selectedMenu && !selectedMenu.archivedAt ? (
          <div style={{ display: "inline-flex", gap: 6 }}>
            {items.length > 0 ? (
              <button type="button" onClick={() => setBatchOpen(true)} style={ghostBtnStyle}>
                Modifica prezzi in blocco
              </button>
            ) : null}
            <button type="button" onClick={() => setAddOpen(true)} style={primaryBtnStyle}>
              + Aggiungi prodotto
            </button>
          </div>
        ) : null}
      </div>

      {loadingItems ? (
        <div style={{ padding: "var(--space-4)", color: "var(--muted)" }}>Carico…</div>
      ) : items.length === 0 ? (
        <div
          style={{
            padding: "var(--space-6)",
            textAlign: "center",
            color: "var(--muted)",
            border: "1px dashed var(--line)",
            borderRadius: 10,
          }}
        >
          Nessuna voce in questo menù. Usa &quot;+ Aggiungi prodotto&quot; per inserirne.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
          {groups.map(({ category, items: catItems }) => (
            <section key={category}>
              <h3 style={{ margin: "0 0 var(--space-2)", fontSize: 12, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                {category} <span style={{ color: "var(--muted)", opacity: 0.6, fontWeight: 400 }}>· {catItems.length}</span>
              </h3>
              <div style={{ border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: "var(--bg-elev)" }}>
                      {canReorder ? <th style={{ ...thStyle, width: 54 }} aria-label="Ordine" /> : null}
                      <th style={thStyle} aria-label="Foto" />
                      <th style={thStyle}>Nome</th>
                      <th style={{ ...thStyle, width: 100 }}>Litraggio</th>
                      <th style={{ ...thStyle, width: 140, textAlign: "right" }}>Prezzo (€)</th>
                      <th style={{ ...thStyle, width: 110, textAlign: "center" }}>Visibile</th>
                      <th style={{ ...thStyle, width: 90, textAlign: "right" }} />
                    </tr>
                  </thead>
                  <tbody>
                    {catItems.map((it, idx) => (
                      <ItemRow
                        key={it.id}
                        item={it}
                        canEdit={canEdit}
                        canReorder={canReorder}
                        isFirst={idx === 0}
                        isLast={idx === catItems.length - 1}
                        reordering={reordering}
                        onMoveUp={() => void handleMoveItem(category, idx, -1)}
                        onMoveDown={() => void handleMoveItem(category, idx, 1)}
                        onPatchPrice={handlePatchItemPrice}
                        onToggleVisibility={handleToggleVisibility}
                        onRemove={handleRemoveItem}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      {createOpen ? (
        <CreateMenuModal
          clubSlug={clubSlug}
          onClose={() => setCreateOpen(false)}
          onCreated={async (m) => {
            await refreshMenus();
            setSelectedMenuId(m.id);
            setCreateOpen(false);
          }}
        />
      ) : null}

      {addOpen && selectedMenuId ? (
        <AddItemModal
          clubSlug={clubSlug}
          menuId={selectedMenuId}
          onClose={() => setAddOpen(false)}
          onAdded={async () => {
            await refreshItems();
            setAddOpen(false);
          }}
        />
      ) : null}

      {batchOpen && selectedMenuId ? (
        <BatchPriceModal
          clubSlug={clubSlug}
          menuId={selectedMenuId}
          menuName={selectedMenu?.name ?? ""}
          items={items}
          onClose={() => setBatchOpen(false)}
          onSaved={(data) => {
            setItems(data);
            setBatchOpen(false);
            showClubToast("Prezzi aggiornati");
          }}
        />
      ) : null}
    </>
  );
}

/* ============== Riga voce ============== */

function ItemRow({
  item,
  canEdit,
  canReorder,
  isFirst,
  isLast,
  reordering,
  onMoveUp,
  onMoveDown,
  onPatchPrice,
  onToggleVisibility,
  onRemove,
}: {
  item: MenuItemRow;
  canEdit: boolean;
  canReorder: boolean;
  isFirst: boolean;
  isLast: boolean;
  reordering: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onPatchPrice: (item: MenuItemRow, priceEur: string) => Promise<void>;
  onToggleVisibility: (item: MenuItemRow) => Promise<void>;
  onRemove: (item: MenuItemRow) => Promise<void>;
}) {
  const [priceEur, setPriceEur] = useState((item.priceCents / 100).toFixed(2).replace(".", ","));
  useEffect(() => {
    setPriceEur((item.priceCents / 100).toFixed(2).replace(".", ","));
  }, [item.priceCents]);
  return (
    <tr style={{ borderTop: "1px solid var(--line)" }}>
      {canReorder ? (
        <td style={{ ...tdStyle, width: 54 }}>
          <div style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
            <button
              type="button"
              onClick={onMoveUp}
              disabled={reordering || isFirst}
              style={reorderBtnStyle}
              aria-label={`Sposta su ${item.productName}`}
              title="Sposta su"
            >
              ▲
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={reordering || isLast}
              style={reorderBtnStyle}
              aria-label={`Sposta giù ${item.productName}`}
              title="Sposta giù"
            >
              ▼
            </button>
          </div>
        </td>
      ) : null}
      <td style={{ ...tdStyle, width: 56 }}>
        {item.productImageUrl ? (
          <img
            src={item.productImageUrl}
            alt=""
            width={36}
            height={36}
            style={{ width: 36, height: 36, borderRadius: 6, objectFit: "cover", display: "block" }}
          />
        ) : (
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 6,
              background: "var(--bg-elev)",
              color: "var(--muted)",
              display: "grid",
              placeItems: "center",
              fontSize: 10,
            }}
            aria-hidden
          >
            —
          </div>
        )}
      </td>
      <td style={tdStyle}>
        <div style={{ fontWeight: 500, color: "var(--text)" }}>{item.productName}</div>
      </td>
      <td style={{ ...tdStyle, color: "var(--muted)" }}>{item.productVolumeLabel ?? "—"}</td>
      <td style={{ ...tdStyle, textAlign: "right" }}>
        <input
          type="text"
          inputMode="decimal"
          value={priceEur}
          disabled={!canEdit}
          onChange={(e) => setPriceEur(e.target.value)}
          onBlur={() => {
            const current = (item.priceCents / 100).toFixed(2).replace(".", ",");
            if (priceEur !== current) void onPatchPrice(item, priceEur);
          }}
          style={{
            width: 100,
            height: 30,
            padding: "0 10px",
            textAlign: "right",
            fontFamily: "inherit",
            fontVariantNumeric: "tabular-nums",
            fontSize: 13,
            color: "var(--text)",
            background: "var(--bg)",
            border: "1px solid var(--line)",
            borderRadius: 6,
          }}
        />
      </td>
      <td style={{ ...tdStyle, textAlign: "center" }}>
        <SwitchToggle
          checked={item.isVisible}
          disabled={!canEdit}
          onChange={() => void onToggleVisibility(item)}
        />
      </td>
      <td style={{ ...tdStyle, textAlign: "right" }}>
        {canEdit ? (
          <button
            type="button"
            onClick={() => void onRemove(item)}
            style={removeBtnStyle}
            aria-label={`Rimuovi ${item.productName}`}
          >
            Rimuovi
          </button>
        ) : null}
      </td>
    </tr>
  );
}

/* ============== Crea menù modale ============== */

function CreateMenuModal({
  clubSlug,
  onClose,
  onCreated,
}: {
  clubSlug: string;
  onClose: () => void;
  onCreated: (m: Menu) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/menus`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Creazione fallita");
        return;
      }
      onCreated(json.data as Menu);
    } finally {
      setSubmitting(false);
    }
  }

  if (!mounted || typeof window === "undefined") return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      style={modalBackdropStyle}
    >
      <form onSubmit={(e) => void handleSubmit(e)} style={modalFormStyle}>
        <header style={modalHeaderStyle}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Nuovo menù</h3>
          <button type="button" onClick={onClose} disabled={submitting} style={closeBtnStyle} aria-label="Chiudi">
            ×
          </button>
        </header>
        <div style={{ display: "grid", gap: "var(--space-3)", marginBottom: "var(--space-3)" }}>
          <div>
            <label style={labelStyle}>Nome</label>
            <input
              autoFocus
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="es. Serata Normale, Serata Ospite"
              style={inputStyle()}
            />
          </div>
          <div>
            <label style={labelStyle}>Descrizione (facoltativa)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="Quando si usa questo menù"
              style={{ ...inputStyle(), resize: "vertical", minHeight: 60 }}
            />
          </div>
        </div>
        {error ? (
          <p
            style={{
              margin: "0 0 var(--space-3)",
              padding: "8px 12px",
              color: "#f87171",
              background: "color-mix(in srgb, #f87171 10%, transparent)",
              border: "1px solid color-mix(in srgb, #f87171 40%, var(--line))",
              borderRadius: 8,
              fontSize: 13,
            }}
          >
            {error}
          </p>
        ) : null}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" onClick={onClose} disabled={submitting} style={ghostBtnStyle}>
            Annulla
          </button>
          <button type="submit" disabled={submitting} style={primaryBtnStyle}>
            {submitting ? "Creo…" : "Crea"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

/* ============== Aggiungi voce modale ============== */

function AddItemModal({
  clubSlug,
  menuId,
  onClose,
  onAdded,
}: {
  clubSlug: string;
  menuId: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [available, setAvailable] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [productId, setProductId] = useState("");
  const [priceEur, setPriceEur] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let aborted = false;
    setLoading(true);
    (async () => {
      // Lista prodotti del catalogo NON già nel menù: usiamo l'endpoint products
      // poi filtriamo client-side rispetto ai presenti. Backend ha già listProductsNotInMenu
      // ma non l'ho ancora esposto via API: faccio una soluzione semplice client-side
      // usando GET /menus/[id]/items + GET /products.
      const [prodRes, itemsRes] = await Promise.all([
        fetch(`/api/club/${clubSlug}/products`, { credentials: "include", cache: "no-store" }),
        fetch(`/api/club/${clubSlug}/menus/${menuId}/items`, { credentials: "include", cache: "no-store" }),
      ]);
      const prodJson = await prodRes.json().catch(() => null);
      const itemsJson = await itemsRes.json().catch(() => null);
      if (aborted) return;
      const all: Product[] = (prodJson?.data ?? []) as Product[];
      const existingProductIds = new Set<string>(
        ((itemsJson?.data ?? []) as Array<{ productId: string }>).map((x) => x.productId)
      );
      setAvailable(all.filter((p) => p.active && !existingProductIds.has(p.id)));
      setLoading(false);
    })();
    return () => {
      aborted = true;
    };
  }, [clubSlug, menuId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return available;
    return available.filter((p) => p.name.toLowerCase().includes(q));
  }, [available, search]);

  // Quando l'utente seleziona un prodotto, pre-popoliamo il prezzo da default_price_cents se > 0.
  useEffect(() => {
    if (!productId) return;
    const p = available.find((x) => x.id === productId);
    if (p && p.defaultPriceCents > 0 && priceEur === "") {
      setPriceEur((p.defaultPriceCents / 100).toFixed(2).replace(".", ","));
    }
  }, [productId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!productId) {
      setError("Scegli un prodotto");
      return;
    }
    const cleaned = priceEur.trim().replace(",", ".");
    const n = Number.parseFloat(cleaned);
    if (cleaned === "" || !Number.isFinite(n) || n < 0) {
      setError("Prezzo non valido. Usa il formato 12,50");
      return;
    }
    const cents = Math.round(n * 100);

    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/menus/${menuId}/items`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, priceCents: cents }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Aggiunta fallita");
        return;
      }
      onAdded();
    } finally {
      setSubmitting(false);
    }
  }

  if (!mounted || typeof window === "undefined") return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      style={modalBackdropStyle}
    >
      <form onSubmit={(e) => void handleSubmit(e)} style={modalFormStyle}>
        <header style={modalHeaderStyle}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Aggiungi prodotto al menù</h3>
          <button type="button" onClick={onClose} disabled={submitting} style={closeBtnStyle} aria-label="Chiudi">
            ×
          </button>
        </header>

        <div style={{ display: "grid", gap: "var(--space-3)", marginBottom: "var(--space-3)" }}>
          <div>
            <label style={labelStyle}>Cerca prodotto</label>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cerca per nome…"
              style={inputStyle()}
            />
          </div>
          <div>
            <label style={labelStyle}>Prodotto</label>
            {loading ? (
              <div style={{ color: "var(--muted)", fontSize: 12 }}>Carico catalogo…</div>
            ) : filtered.length === 0 ? (
              <div style={{ color: "var(--muted)", fontSize: 12 }}>
                Nessun prodotto disponibile (sono tutti già nel menù o nessun prodotto attivo).
              </div>
            ) : (
              <select
                required
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                style={inputStyle()}
              >
                <option value="">— Scegli un prodotto —</option>
                {filtered.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.volumeLabel ? ` (${p.volumeLabel})` : ""}
                    {" · "}
                    {p.category}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label style={labelStyle}>Prezzo (€)</label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={priceEur}
              onChange={(e) => setPriceEur(e.target.value)}
              placeholder="es. 12,50"
              style={inputStyle()}
            />
          </div>
        </div>

        {error ? (
          <p
            style={{
              margin: "0 0 var(--space-3)",
              padding: "8px 12px",
              color: "#f87171",
              background: "color-mix(in srgb, #f87171 10%, transparent)",
              border: "1px solid color-mix(in srgb, #f87171 40%, var(--line))",
              borderRadius: 8,
              fontSize: 13,
            }}
          >
            {error}
          </p>
        ) : null}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" onClick={onClose} disabled={submitting} style={ghostBtnStyle}>
            Annulla
          </button>
          <button type="submit" disabled={submitting || loading} style={primaryBtnStyle}>
            {submitting ? "Aggiungo…" : "Aggiungi"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

/* ============== Modifica prezzi in blocco (ME-A) ============== */

type BatchOp = "inc_pct" | "dec_pct" | "inc_eur" | "dec_eur" | "set";

function parseEuroToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (cleaned === "") return null;
  const n = Number.parseFloat(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

function formatCentsToEuro(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function BatchPriceModal({
  clubSlug,
  menuId,
  menuName,
  items,
  onClose,
  onSaved,
}: {
  clubSlug: string;
  menuId: string;
  menuName: string;
  items: MenuItemRow[];
  onClose: () => void;
  onSaved: (data: MenuItemRow[]) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [prices, setPrices] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const it of items) init[it.id] = formatCentsToEuro(it.priceCents);
    return init;
  });
  const [op, setOp] = useState<BatchOp>("inc_pct");
  const [adjVal, setAdjVal] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Raggruppa per categoria, come la lista principale.
  const groups = useMemo(() => {
    const map = new Map<string, MenuItemRow[]>();
    for (const it of items) {
      if (!map.has(it.productCategory)) map.set(it.productCategory, []);
      map.get(it.productCategory)!.push(it);
    }
    const cats = [...map.keys()].sort((a, b) => a.localeCompare(b, "it"));
    return cats.map((category) => ({ category, items: map.get(category)! }));
  }, [items]);

  const changedCount = useMemo(() => {
    let n = 0;
    for (const it of items) {
      const cents = parseEuroToCents(prices[it.id] ?? "");
      if (cents !== null && cents !== it.priceCents) n += 1;
    }
    return n;
  }, [items, prices]);

  function applyToAll() {
    setError(null);
    const v = Number.parseFloat(adjVal.trim().replace(",", "."));
    if (!Number.isFinite(v) || v < 0) {
      setError("Inserisci un valore valido per la modifica rapida");
      return;
    }
    setPrices((prev) => {
      const next = { ...prev };
      for (const it of items) {
        const cur = parseEuroToCents(prev[it.id] ?? "") ?? it.priceCents;
        let out = cur;
        switch (op) {
          case "inc_pct":
            out = Math.round(cur * (1 + v / 100));
            break;
          case "dec_pct":
            out = Math.round(cur * (1 - v / 100));
            break;
          case "inc_eur":
            out = cur + Math.round(v * 100);
            break;
          case "dec_eur":
            out = cur - Math.round(v * 100);
            break;
          case "set":
            out = Math.round(v * 100);
            break;
        }
        next[it.id] = formatCentsToEuro(Math.max(0, out));
      }
      return next;
    });
  }

  function resetAll() {
    setError(null);
    const init: Record<string, string> = {};
    for (const it of items) init[it.id] = formatCentsToEuro(it.priceCents);
    setPrices(init);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const updates: Array<{ itemId: string; priceCents: number }> = [];
    for (const it of items) {
      const cents = parseEuroToCents(prices[it.id] ?? "");
      if (cents === null) {
        setError(`Prezzo non valido per "${it.productName}". Usa il formato 12,50`);
        return;
      }
      if (cents !== it.priceCents) updates.push({ itemId: it.id, priceCents: cents });
    }
    if (updates.length === 0) {
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/menus/${menuId}/items/batch-price`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Aggiornamento prezzi fallito");
        return;
      }
      onSaved((json.data ?? []) as MenuItemRow[]);
    } finally {
      setSubmitting(false);
    }
  }

  if (!mounted || typeof window === "undefined") return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      style={modalBackdropStyle}
    >
      <form onSubmit={(e) => void handleSubmit(e)} style={{ ...modalFormStyle, width: "min(640px, 100%)" }}>
        <header style={modalHeaderStyle}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
            Modifica prezzi in blocco
            <span style={{ color: "var(--muted)", fontWeight: 400, marginLeft: 8 }}>· {menuName}</span>
          </h3>
          <button type="button" onClick={onClose} disabled={submitting} style={closeBtnStyle} aria-label="Chiudi">
            ×
          </button>
        </header>

        {/* Modifica rapida */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            alignItems: "flex-end",
            padding: "var(--space-3)",
            marginBottom: "var(--space-3)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            background: "var(--bg)",
          }}
        >
          <div>
            <label style={labelStyle}>Operazione</label>
            <select value={op} onChange={(e) => setOp(e.target.value as BatchOp)} style={inputStyle(180)}>
              <option value="inc_pct">Aumenta di %</option>
              <option value="dec_pct">Riduci di %</option>
              <option value="inc_eur">Aumenta di €</option>
              <option value="dec_eur">Riduci di €</option>
              <option value="set">Imposta a €</option>
            </select>
          </div>
          <div>
            <label style={labelStyle}>Valore</label>
            <input
              type="text"
              inputMode="decimal"
              value={adjVal}
              onChange={(e) => setAdjVal(e.target.value)}
              placeholder={op === "inc_pct" || op === "dec_pct" ? "es. 10" : "es. 2,00"}
              style={inputStyle(120)}
            />
          </div>
          <button type="button" onClick={applyToAll} style={ghostBtnStyle}>
            Applica a tutte
          </button>
          <button type="button" onClick={resetAll} style={{ ...ghostBtnStyle, marginLeft: "auto" }}>
            Ripristina
          </button>
        </div>

        {/* Lista prezzi */}
        <div style={{ maxHeight: "48vh", overflow: "auto", marginBottom: "var(--space-3)", display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          {groups.map(({ category, items: catItems }) => (
            <section key={category}>
              <h4 style={{ margin: "0 0 var(--space-2)", fontSize: 11.5, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                {category}
              </h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {catItems.map((it) => {
                  const cents = parseEuroToCents(prices[it.id] ?? "");
                  const changed = cents !== null && cents !== it.priceCents;
                  const invalid = cents === null;
                  return (
                    <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ flex: 1, fontSize: 13, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {it.productName}
                        {it.productVolumeLabel ? (
                          <span style={{ color: "var(--muted)", marginLeft: 6 }}>{it.productVolumeLabel}</span>
                        ) : null}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={prices[it.id] ?? ""}
                        onChange={(e) => setPrices((prev) => ({ ...prev, [it.id]: e.target.value }))}
                        style={{
                          width: 96,
                          height: 30,
                          padding: "0 10px",
                          textAlign: "right",
                          fontFamily: "inherit",
                          fontVariantNumeric: "tabular-nums",
                          fontSize: 13,
                          color: "var(--text)",
                          background: "var(--bg)",
                          border: "1px solid",
                          borderColor: invalid
                            ? "color-mix(in srgb, #f87171 60%, var(--line))"
                            : changed
                              ? "rgba(245, 185, 33, 0.6)"
                              : "var(--line)",
                          borderRadius: 6,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {error ? (
          <p
            style={{
              margin: "0 0 var(--space-3)",
              padding: "8px 12px",
              color: "#f87171",
              background: "color-mix(in srgb, #f87171 10%, transparent)",
              border: "1px solid color-mix(in srgb, #f87171 40%, var(--line))",
              borderRadius: 8,
              fontSize: 13,
            }}
          >
            {error}
          </p>
        ) : null}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            {changedCount > 0
              ? `${changedCount} ${changedCount === 1 ? "prezzo" : "prezzi"} da aggiornare`
              : "Nessuna modifica"}
          </span>
          <div style={{ display: "inline-flex", gap: 8 }}>
            <button type="button" onClick={onClose} disabled={submitting} style={ghostBtnStyle}>
              Annulla
            </button>
            <button type="submit" disabled={submitting || changedCount === 0} style={primaryBtnStyle}>
              {submitting ? "Salvo…" : "Salva prezzi"}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}

/* ============== Switch toggle ============== */

function SwitchToggle({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      disabled={disabled}
      style={{
        position: "relative",
        width: 38,
        height: 22,
        borderRadius: 999,
        border: "1px solid",
        borderColor: checked ? "rgba(245, 185, 33, 0.6)" : "var(--line)",
        background: checked
          ? "rgba(245, 185, 33, 0.25)"
          : "color-mix(in srgb, var(--bg) 80%, transparent)",
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "background 0.15s, border-color 0.15s",
        padding: 0,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 2,
          left: checked ? 18 : 2,
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: checked ? "#f5b921" : "var(--muted)",
          transition: "left 0.15s, background 0.15s",
        }}
      />
    </button>
  );
}

/* ============== Styles ============== */

const thStyle: React.CSSProperties = {
  padding: "10px 14px",
  textAlign: "left",
  color: "var(--muted)",
  fontWeight: 500,
  fontSize: 11.5,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
};

const tdStyle: React.CSSProperties = {
  padding: "10px 14px",
  color: "var(--text)",
  verticalAlign: "middle",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: 11.5,
  color: "var(--muted)",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  fontWeight: 500,
  marginBottom: 6,
};

function inputStyle(width?: number): React.CSSProperties {
  return {
    width: width != null ? width : "100%",
    height: 34,
    padding: "0 10px",
    fontFamily: "inherit",
    fontSize: 13,
    color: "var(--text)",
    background: "var(--bg)",
    border: "1px solid var(--line)",
    borderRadius: 8,
    boxSizing: "border-box",
  };
}

const ghostBtnStyle: React.CSSProperties = {
  height: 34,
  padding: "0 14px",
  fontFamily: "inherit",
  fontSize: 12.5,
  fontWeight: 500,
  color: "var(--text)",
  background: "transparent",
  border: "1px solid var(--line)",
  borderRadius: 8,
  cursor: "pointer",
};

const primaryBtnStyle: React.CSSProperties = {
  height: 34,
  padding: "0 14px",
  fontFamily: "inherit",
  fontSize: 12.5,
  fontWeight: 600,
  lineHeight: 1,
  color: "#f5b921",
  background: "rgba(245, 185, 33, 0.10)",
  border: "1px solid rgba(245, 185, 33, 0.35)",
  borderRadius: 8,
  cursor: "pointer",
};

const dangerBtnStyle: React.CSSProperties = {
  height: 34,
  padding: "0 14px",
  fontFamily: "inherit",
  fontSize: 12.5,
  fontWeight: 500,
  color: "#f87171",
  background: "color-mix(in srgb, #f87171 10%, transparent)",
  border: "1px solid color-mix(in srgb, #f87171 40%, var(--line))",
  borderRadius: 8,
  cursor: "pointer",
};

const removeBtnStyle: React.CSSProperties = {
  height: 28,
  padding: "0 10px",
  fontFamily: "inherit",
  fontSize: 12,
  color: "#f87171",
  background: "transparent",
  border: "1px solid color-mix(in srgb, #f87171 40%, var(--line))",
  borderRadius: 6,
  cursor: "pointer",
};

const reorderBtnStyle: React.CSSProperties = {
  width: 24,
  height: 17,
  padding: 0,
  fontFamily: "inherit",
  fontSize: 9,
  lineHeight: 1,
  color: "var(--muted)",
  background: "transparent",
  border: "1px solid var(--line)",
  borderRadius: 4,
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
};

const closeBtnStyle: React.CSSProperties = {
  width: 30,
  height: 30,
  padding: 0,
  fontFamily: "inherit",
  fontSize: 20,
  lineHeight: 1,
  color: "var(--muted)",
  background: "transparent",
  border: "1px solid var(--line)",
  borderRadius: 6,
  cursor: "pointer",
};

const modalBackdropStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(0,0,0,0.55)",
  backdropFilter: "blur(4px)",
  display: "grid",
  placeItems: "center",
  zIndex: 80,
  padding: 16,
};

const modalFormStyle: React.CSSProperties = {
  width: "min(540px, 100%)",
  maxHeight: "calc(100vh - 32px)",
  overflow: "auto",
  background: "var(--bg-elev)",
  border: "1px solid var(--line)",
  borderRadius: 12,
  padding: "var(--space-5)",
  color: "var(--text)",
};

const modalHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  marginBottom: "var(--space-4)",
};
