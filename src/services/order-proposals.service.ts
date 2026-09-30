import "server-only";
/**
 * Proposte d'ordine (TS-2.4 punto 4): dopo l'inventario, per ogni prodotto
 * consumo del periodo scelto (settimana, mese, bimestre) meno la giacenza
 * totale → proposta arrotondata al pack, raggruppata per fornitore (dedotto
 * dallo storico bolle). Deterministico, niente AI; nessun invio automatico
 * (G-08): l'utente modifica e conferma fuori dal sistema.
 *
 * Consumo = movimenti ORDER_CONSUMED + rettifiche ADJUSTMENT con reason
 * INVENTARIO/ROTTURA/OMAGGIO (in uscita meno in entrata). Il pilota oggi non
 * usa gli ordini ai tavoli: il consumo reale emerge dalle conte d'inventario,
 * per questo le sole ORDER_CONSUMED sottostimerebbero (≈0). ERRORE_CARICO e
 * ALTRO sono esclusi (correzioni, non consumo).
 */
import { sqliteDb } from "@/db";
import * as warehouseStockRepo from "@/repos/warehouse-stock.repo";
import { roundUpToPack } from "@/services/pick-lists.service";

export const ORDER_PROPOSALS_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
} as const;

export type OrderProposalsErrorCode =
  (typeof ORDER_PROPOSALS_ERROR_CODES)[keyof typeof ORDER_PROPOSALS_ERROR_CODES];

export function getHttpStatusForOrderProposalsErrorCode(_code: OrderProposalsErrorCode): number {
  return 400;
}

export const ORDER_PROPOSAL_HORIZONS = ["week", "month", "bimonth"] as const;
export type OrderProposalHorizon = (typeof ORDER_PROPOSAL_HORIZONS)[number];

export const HORIZON_DAYS: Record<OrderProposalHorizon, number> = {
  week: 7,
  month: 30,
  bimonth: 60,
};

export const HORIZON_LABELS: Record<OrderProposalHorizon, string> = {
  week: "settimana",
  month: "mese",
  bimonth: "bimestre",
};

export type OrderProposalItem = {
  productId: string;
  productName: string;
  volumeLabel: string | null;
  packSize: number | null;
  /** Consumo netto nel periodo (ordini + scostamenti d'inventario). */
  consumedQty: number;
  /** Giacenza fisica totale su tutte le zone. */
  stockTotalQty: number;
  /** Pezzi proposti da ordinare (≥ 0, multiplo del pack). */
  proposedQty: number;
  /** Ultimo prezzo unitario d'acquisto noto dallo storico bolle (centesimi). */
  lastUnitPriceCents: number | null;
};

export type OrderProposalGroup = {
  /** Nome fornitore dallo storico bolle; null = mai indicato in bolla. */
  supplierName: string | null;
  items: OrderProposalItem[];
};

export type OrderProposalReport = {
  horizon: OrderProposalHorizon;
  windowDays: number;
  windowStart: string;
  windowEnd: string;
  groups: OrderProposalGroup[];
  totalProposedQty: number;
};

type Failure = { ok: false; code: OrderProposalsErrorCode; message: string };

/** Proposta d'ordine per l'orizzonte scelto. */
export async function getOrderProposal(
  tenantId: string,
  horizon: OrderProposalHorizon
): Promise<{ ok: true; data: OrderProposalReport } | Failure> {
  if (!ORDER_PROPOSAL_HORIZONS.includes(horizon)) {
    return {
      ok: false,
      code: ORDER_PROPOSALS_ERROR_CODES.BAD_REQUEST,
      message: "horizon deve essere week, month o bimonth",
    };
  }
  const windowDays = HORIZON_DAYS[horizon];
  const windowEnd = new Date();
  const windowStart = new Date(windowEnd.getTime() - windowDays * 24 * 60 * 60 * 1000);
  const startIso = windowStart.toISOString();
  const endIso = windowEnd.toISOString();

  // Consumo netto per prodotto nel periodo.
  const consumedRows = sqliteDb
    .prepare(
      `SELECT product_id,
              SUM(CASE
                    WHEN type = 'ORDER_CONSUMED' THEN quantity
                    WHEN type = 'ADJUSTMENT' AND reason IN ('INVENTARIO','ROTTURA','OMAGGIO') AND from_zone_id IS NOT NULL THEN quantity
                    WHEN type = 'ADJUSTMENT' AND reason IN ('INVENTARIO','ROTTURA','OMAGGIO') AND to_zone_id IS NOT NULL THEN -quantity
                    ELSE 0
                  END) AS consumed
       FROM stock_movements
       WHERE tenant_id = ? AND created_at >= ? AND created_at <= ?
       GROUP BY product_id`
    )
    .all(tenantId, startIso, endIso) as Array<{ product_id: string; consumed: number }>;

  const consumedByProduct = new Map(
    consumedRows.filter((r) => r.consumed > 0).map((r) => [r.product_id, r.consumed])
  );
  if (consumedByProduct.size === 0) {
    return {
      ok: true,
      data: {
        horizon,
        windowDays,
        windowStart: startIso,
        windowEnd: endIso,
        groups: [],
        totalProposedQty: 0,
      },
    };
  }

  // Giacenza totale, dati prodotto, fornitore e ultimo prezzo dallo storico bolle.
  const stockTotals = await warehouseStockRepo.getTotalQuantitiesByTenant(tenantId);

  const productIds = [...consumedByProduct.keys()];
  const placeholders = productIds.map(() => "?").join(",");
  const productRows = sqliteDb
    .prepare(
      `SELECT id, name, volume_label, pack_size, active
       FROM products WHERE tenant_id = ? AND id IN (${placeholders})`
    )
    .all(tenantId, ...productIds) as Array<{
    id: string;
    name: string;
    volume_label: string | null;
    pack_size: number | null;
    active: 0 | 1;
  }>;
  const productById = new Map(productRows.map((p) => [p.id, p]));

  const historyRows = sqliteDb
    .prepare(
      `SELECT sli.product_id AS product_id, sl.supplier_name AS supplier_name,
              sli.unit_price_cents AS unit_price_cents
       FROM stock_load_items sli
       JOIN stock_loads sl ON sl.id = sli.load_id
       WHERE sl.tenant_id = ?
       ORDER BY sl.created_at DESC, sli.created_at DESC`
    )
    .all(tenantId) as Array<{
    product_id: string;
    supplier_name: string | null;
    unit_price_cents: number | null;
  }>;

  const supplierByProduct = new Map<string, string>();
  const priceByProduct = new Map<string, number>();
  for (const row of historyRows) {
    if (row.supplier_name && !supplierByProduct.has(row.product_id)) {
      supplierByProduct.set(row.product_id, row.supplier_name);
    }
    if (row.unit_price_cents !== null && !priceByProduct.has(row.product_id)) {
      priceByProduct.set(row.product_id, row.unit_price_cents);
    }
  }

  const groupsMap = new Map<string | null, OrderProposalItem[]>();
  let totalProposedQty = 0;
  for (const [productId, consumedQty] of consumedByProduct) {
    const product = productById.get(productId);
    if (!product || product.active !== 1) continue;
    const stockTotalQty = stockTotals.get(productId) ?? 0;
    const proposedQty = roundUpToPack(consumedQty - stockTotalQty, product.pack_size);
    totalProposedQty += proposedQty;
    const supplierName = supplierByProduct.get(productId) ?? null;
    const item: OrderProposalItem = {
      productId,
      productName: product.name,
      volumeLabel: product.volume_label,
      packSize: product.pack_size,
      consumedQty,
      stockTotalQty,
      proposedQty,
      lastUnitPriceCents: priceByProduct.get(productId) ?? null,
    };
    const list = groupsMap.get(supplierName) ?? [];
    list.push(item);
    groupsMap.set(supplierName, list);
  }

  const groups: OrderProposalGroup[] = [...groupsMap.entries()]
    .map(([supplierName, items]) => ({
      supplierName,
      items: items.sort((a, b) => a.productName.localeCompare(b.productName, "it")),
    }))
    // Fornitori in ordine alfabetico, «Senza fornitore» (null) in coda.
    .sort((a, b) => {
      if (a.supplierName === null) return 1;
      if (b.supplierName === null) return -1;
      return a.supplierName.localeCompare(b.supplierName, "it");
    });

  return {
    ok: true,
    data: {
      horizon,
      windowDays,
      windowStart: startIso,
      windowEnd: endIso,
      groups,
      totalProposedQty,
    },
  };
}

/** Testo pronto da incollare (WhatsApp/email) per l'ordine di UN fornitore. */
export function buildOrderProposalText(args: {
  clubName: string;
  group: OrderProposalGroup;
  horizon: OrderProposalHorizon;
}): string {
  const lines: string[] = [];
  const supplier = args.group.supplierName ?? "fornitore da definire";
  lines.push(`ORDINE — ${supplier}`);
  lines.push(`${args.clubName} · fabbisogno ${HORIZON_LABELS[args.horizon]}`);
  lines.push("");
  for (const item of args.group.items) {
    if (item.proposedQty <= 0) continue;
    const volume = item.volumeLabel ? ` ${item.volumeLabel}` : "";
    const packs =
      item.packSize && item.packSize > 1
        ? ` (${Math.round(item.proposedQty / item.packSize)} cartoni da ${item.packSize})`
        : "";
    lines.push(`• ${item.proposedQty}× ${item.productName}${volume}${packs}`);
  }
  lines.push("");
  lines.push("— Generato da Tavò —");
  return lines.join("\n");
}
