import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireFeature } from "@/modules/core/entitlements/entitlements.service";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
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
 *   - Per i PDF: il caller (client) deve prima renderizzare la prima pagina a PNG.
 *     Strategia adottata per evitare dipendenze native server-side (poppler, ecc).
 *
 * Output (success):
 *   {
 *     ok: true,
 *     data: {
 *       extracted: BollaPreview,                // dati estratti
 *       matches: LineMatchResult[]              // per ogni rawName: suggested + alternatives + shouldAutoSelect
 *     }
 *   }
 *
 * RBAC: owner / admin / manager (stesso set di "Nuovo carico" classico).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo owner, admin o manager possono caricare bolle",
        requestId
      ),
      { status: 403 }
    );
  }

  // TS-1.1 (G-02): l'OCR delle bolle è una feature di piano (club.ocr_bolle).
  const feature = await requireFeature(tenant.id, "club.ocr_bolle");
  if (!feature.ok) {
    return NextResponse.json(
      jsonErrorStructured(feature.code, "L'OCR delle bolle non è incluso nel piano", requestId),
      { status: feature.httpStatus }
    );
  }

  // 1. Parse multipart/form-data
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "multipart/form-data non valido", requestId),
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Campo 'file' mancante o non valido", requestId),
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // 2. OCR Claude Vision
  const ocrResult = await bollaOcrService.extractBollaFromImage({
    buffer,
    mimeType: file.type,
  });

  if (!ocrResult.ok) {
    const status = bollaOcrService.getHttpStatusForBollaOcrErrorCode(ocrResult.code);
    return NextResponse.json(
      jsonErrorStructured(ocrResult.code, ocrResult.message, requestId),
      { status }
    );
  }

  // 3. Fuzzy match contro catalogo del tenant (solo prodotti attivi: gli archiviati
  // non vanno suggeriti su un nuovo carico).
  const products = await productsService.listProducts(tenant.id, { activeOnly: true });
  const rawNames = ocrResult.data.lines.map((l) => l.rawName);
  const matches = matchBollaLines(rawNames, products);

  return NextResponse.json(
    jsonSuccess(
      {
        extracted: ocrResult.data,
        matches,
      },
      requestId
    )
  );
}
