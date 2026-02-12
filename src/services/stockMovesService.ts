/**
 * Stock moves service: wrap createBatchMove with optional occurredAt, purchaseDocId, linkPurchaseLineIds.
 */
import { createBatchMove as createBatchMoveImpl } from "@/services/moves.service";
import type { BatchMoveInput, BatchMoveResult } from "@/services/moves.service";

export type { BatchMoveInput, BatchMoveResult };

export async function createBatchMove(
  tenantId: string,
  userId: string | null,
  input: BatchMoveInput
): Promise<BatchMoveResult> {
  return createBatchMoveImpl(tenantId, userId, input);
}
