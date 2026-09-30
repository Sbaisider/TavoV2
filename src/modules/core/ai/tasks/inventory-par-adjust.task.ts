/**
 * TS-2.4 punto 6 — Task `inventory.par_adjust`: propone nuovi standard di
 * zona dai consumi reali. L'AI suggerisce, una persona decide (G-08):
 * requiresHumanApproval, applicazione solo su conferma esplicita con audit
 * e ai_request_id.
 */
// zod/v4: richiesto da zodOutputFormat dell'SDK (structured outputs).
import { z } from "zod/v4";
import { registerAiTask } from "../task-registry";

export const PAR_ADJUST_TASK_KEY = "inventory.par_adjust";

const ParAdjustProposalSchema = z.object({
  productId: z.string().min(1),
  productName: z.string().min(1).max(200),
  currentStandardQty: z.number().int().min(0),
  suggestedStandardQty: z.number().int().min(0).max(100000),
  /** Una riga di motivazione in italiano, leggibile dal gestore. */
  reason: z.string().min(1).max(240),
});

export const ParAdjustResultSchema = z.object({
  proposals: z.array(ParAdjustProposalSchema).max(200),
  /** Sintesi in 1-2 frasi del ragionamento complessivo. */
  summary: z.string().min(1).max(400),
});

export type ParAdjustProposal = z.infer<typeof ParAdjustProposalSchema>;
export type ParAdjustResult = z.infer<typeof ParAdjustResultSchema>;

const SYSTEM_PROMPT = `Sei il responsabile magazzino di un locale notturno italiano. Ricevi un JSON con:
- "zoneName": la zona bar da rifornire;
- "periodDays": l'ampiezza del periodo osservato;
- "products": per ogni prodotto lo standard attuale ("currentStandardQty"), il pack ("packSize", null = pezzi singoli), la giacenza attuale della zona e i consumi osservati ("totalConsumed" nel periodo, "daysWithConsumption", "maxDailyConsumption").

Proponi il nuovo standard di inizio serata per ogni prodotto, con queste regole:
1. Lo standard deve coprire con margine la serata più intensa osservata (indicativamente maxDailyConsumption più il 20-30%), senza immobilizzare bottiglie inutili.
2. Se "packSize" è valorizzato, arrotonda lo standard proposto per ECCESSO a un multiplo del pack.
3. Proponi SOLO prodotti presenti nell'input, con lo stesso "productId" e "productName": mai inventare prodotti.
4. Se i dati di un prodotto sono scarsi o lo standard attuale è già adeguato, riproponi lo standard attuale e dillo nel campo "reason".
5. "reason" è UNA riga in italiano semplice, per un gestore non tecnico (es. "Nelle ultime 4 serate ne sono usciti fino a 9 a sera: 6 sono pochi").
6. In "summary" spiega in 1-2 frasi il quadro complessivo.

Rispondi SOLO nel formato strutturato richiesto.`;

registerAiTask({
  key: PAR_ADJUST_TASK_KEY,
  module: "club",
  promptVersion: 1,
  systemPrompt: SYSTEM_PROMPT,
  defaultSensitivity: "confidential",
  input: { kind: "text", maxTextBytes: 200_000 },
  maxOutputTokens: 4000,
  timeoutMs: 45_000,
  modelChain: ["text.standard"],
  requiresHumanApproval: true,
});
