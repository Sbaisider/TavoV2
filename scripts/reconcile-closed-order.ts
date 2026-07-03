/**
 * Riconciliazione ordini rimasti "in lavorazione" su serate GIÀ CHIUSE.
 *
 * Caso d'uso: hai chiuso una serata dimenticando di segnare un ordine come
 * "Terminato". Dall'app non è più possibile (markOrderDone esige serata aperta e
 * una serata chiusa non si riapre), così l'ordine resta INVIATO/LETTO per sempre:
 * non entra nell'incasso e lo stock riservato non viene mai consumato.
 *
 * Questo script termina quell'ordine passando dalla via di riconciliazione
 * `reconcileTerminateClosedOrder`, che replica esattamente gli effetti della
 * terminazione normale (scarico stock + movimento ORDER_CONSUMED + stato TERMINATO
 * + audit dedicato), ma è consentita solo su serate chiuse.
 *
 * Uso:
 *   pnpm reconcile:order                         # elenca gli ordini appesi (nessuna modifica)
 *   pnpm reconcile:order --order=<orderId>       # DRY-RUN: mostra cosa farebbe su quell'ordine
 *   pnpm reconcile:order --order=<orderId> --confirm   # APPLICA: termina l'ordine
 *
 * ⚠️  Fai prima un backup:  pnpm db:backup
 * ⚠️  Usa SOLO per ordini che sono stati DAVVERO serviti. Se un ordine non è stato
 *     servito, non va terminato (andrebbe annullato — chiedi supporto).
 */
import { sqliteDb } from "@/db";
import { reconcileTerminateClosedOrder } from "@/services/event-orders.service";

type PendingRow = {
  orderId: string;
  tenantId: string;
  eventId: string;
  status: string;
  totalCents: number;
  createdBy: string;
  eventName: string;
};

type ItemRow = { name: string | null; quantity: number };

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function euro(cents: number): string {
  return `${(cents / 100).toFixed(2)} €`;
}

function listPending(): PendingRow[] {
  return sqliteDb
    .prepare(
      `SELECT o.id            AS orderId,
              o.tenant_id      AS tenantId,
              o.event_id       AS eventId,
              o.status         AS status,
              o.total_cents    AS totalCents,
              o.created_by_user_id AS createdBy,
              e.name           AS eventName
         FROM event_orders o
         JOIN events e ON e.id = o.event_id
        WHERE o.status IN ('INVIATO', 'LETTO')
          AND e.status = 'closed'
        ORDER BY e.date_start DESC, o.created_at ASC`
    )
    .all() as PendingRow[];
}

function listItems(orderId: string): ItemRow[] {
  return sqliteDb
    .prepare(
      `SELECT name_snapshot AS name, quantity
         FROM event_order_items
        WHERE order_id = ?
        ORDER BY created_at ASC`
    )
    .all(orderId) as ItemRow[];
}

async function main(): Promise<void> {
  const orderId = argValue("order");
  const confirm = hasFlag("confirm");
  const pending = listPending();

  // Nessun --order: elenca soltanto.
  if (!orderId) {
    if (pending.length === 0) {
      console.log("✅ Nessun ordine 'in lavorazione' su serate chiuse. Niente da riconciliare.");
      return;
    }
    console.log(`Ordini "in lavorazione" su serate chiuse (${pending.length}):\n`);
    for (const r of pending) {
      console.log(`  • ordine ${r.orderId}`);
      console.log(`    serata "${r.eventName}" · stato ${r.status} · totale ${euro(r.totalCents)}`);
    }
    console.log(`\nPer vedere il dettaglio di uno (dry-run):`);
    console.log(`  pnpm reconcile:order --order=<orderId>`);
    console.log(`Per terminarlo davvero:`);
    console.log(`  pnpm reconcile:order --order=<orderId> --confirm`);
    return;
  }

  const target = pending.find((r) => r.orderId === orderId);
  if (!target) {
    console.error(
      `❌ Ordine ${orderId} non trovato tra gli ordini INVIATO/LETTO di serate chiuse.\n` +
        `   (Se la serata è ancora aperta, terminalo normalmente dall'app.)`
    );
    process.exitCode = 1;
    return;
  }

  const items = listItems(orderId);
  console.log(`Ordine ${orderId}`);
  console.log(`  serata "${target.eventName}" · stato ${target.status} · totale ${euro(target.totalCents)}`);
  console.log(`  righe che verranno scaricate a stock (consumo reale):`);
  if (items.length === 0) {
    console.log(`    (nessuna riga)`);
  } else {
    for (const it of items) {
      console.log(`    - ${it.name ?? "Prodotto"} × ${it.quantity}`);
    }
  }

  if (!confirm) {
    console.log(`\nDRY-RUN — nessuna modifica applicata.`);
    console.log(`Aggiungi --confirm per terminare l'ordine (scarico stock + stato TERMINATO).`);
    return;
  }

  const res = await reconcileTerminateClosedOrder({
    tenantId: target.tenantId,
    orderId,
    actorUserId: target.createdBy,
  });

  if (res.ok) {
    console.log(`\n✅ Ordine terminato (versione ${res.newVersion}).`);
    console.log(`   Ora rientra nell'incasso e lo stock è stato scalato.`);
  } else {
    console.error(`\n❌ Riconciliazione fallita: ${res.code} — ${res.message}`);
    process.exitCode = 1;
  }
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
