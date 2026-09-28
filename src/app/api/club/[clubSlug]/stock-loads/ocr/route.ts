import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as productsService from "@/services/products.service";
import * as bollaOcrService from "@/services/bolla-ocr.service";
import { matchBollaLines } from "@/services/bolla-product-match.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/stock-loads/ocr
 *
 * Estrae righe da una bolla DDT usando Claude Vision e ne calcola il fuzzy
 * match contro il catalogo del tenant. Risposta usata dalla UI "Nuovo carico"
 * per pre-compilare il modale.
 *
 * Input:
 *   - multipart/form-data con campo "file" (image/jpeg | image/png | image/webp | image/gif).
 *   - Per i PDF: il caller (client) rasterizza fino a 5 pagine impilate in un
 *     PNG unico (vedi ocrClient.ts). Niente dipendenze native server-side.
 *
 * Output (success):
 *   {
 *     ok: true,
 *     data: {
 *       extracted: BollaPreview,                // dati estratti (con suggestedCategory per riga)
 *       matches: LineMatchResult[],             // per ogni rawName: suggested + alternatives + shouldAutoSelect
 *       aiRequestId: string                     // riga di ai_requests, da rimandare al POST stock-loads
 *     }
 *   }
 *
 * RBAC: owner / admin / manager (stesso set di "Nuovo carico" classico).
 * TS-1.1 (G-02): l'OCR delle bolle è una feature di piano (club.ocr_bolle).
 * TS-2.2: l'estrazione passa dall'AI Gateway (consenso, budget, log) e la
 * route ha il rate limit AI per tenant.
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono caricare bolle",
    feature: "club.ocr_bolle",
    rateLimit: { scope: "ai-ocr", limit: 20, windowMs: 60_000 },
  },
  async (request, ctx) => {
    // 1. Parse multipart/form-data
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "multipart/form-data non valido", ctx.requestId),
        { status: 400 }
      );
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Campo 'file' mancante o non valido", ctx.requestId),
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // 2. Estrazione via AI Gateway
    const ocrResult = await bollaOcrService.extractBollaFromImage({
      buffer,
      mimeType: file.type,
      tenantId: ctx.tenant.id,
      userId: ctx.userId,
      requestId: ctx.requestId,
    });

    if (!ocrResult.ok) {
      const status = bollaOcrService.getHttpStatusForBollaOcrErrorCode(ocrResult.code);
      return NextResponse.json(
        jsonErrorStructured(ocrResult.code, ocrResult.message, ctx.requestId),
        { status }
      );
    }

    // 3. Fuzzy match contro catalogo del tenant (solo prodotti attivi: gli archiviati
    // non vanno suggeriti su un nuovo carico).
    const products = await productsService.listProducts(ctx.tenant.id, { activeOnly: true });
    const rawNames = ocrResult.data.lines.map((l) => l.rawName);
    const matches = matchBollaLines(rawNames, products);

    return NextResponse.json(
      jsonSuccess(
        {
          extracted: ocrResult.data,
          matches,
          aiRequestId: ocrResult.aiRequestId,
        },
        ctx.requestId
      )
    );
  }
);
