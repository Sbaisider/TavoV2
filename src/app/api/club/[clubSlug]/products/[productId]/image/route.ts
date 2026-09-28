import { NextResponse } from "next/server";
import { mkdir, writeFile, unlink } from "fs/promises";
import { join } from "path";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as productsRepo from "@/repos/products.repo";
import * as productsService from "@/services/products.service";
import { getHttpStatusForProductErrorCode } from "@/services/products.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;
const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const UPLOADS_DIR_REL = "public/uploads/products";
const PUBLIC_PATH_PREFIX = "/uploads/products";

type RouteParams = { clubSlug: string; productId: string };

/**
 * POST /api/club/[clubSlug]/products/[productId]/image
 * Upload multipart con campo `file`. Validazioni: MIME ∈ {jpeg, png, webp}, size ≤ 2MB.
 * Salva su filesystem locale `public/uploads/products/<uuid>.<ext>` e aggiorna
 * `products.image_url`. Rimuove (best-effort) la foto precedente se presente.
 *
 * Solo owner / admin / manager.
 */
export const POST = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono caricare immagini",
  },
  async (request, ctx) => {
    const { productId } = ctx.params;

    const existing = await productsRepo.getByIdAndTenant(productId, ctx.tenant.id);
    if (!existing) {
      return NextResponse.json(
        jsonErrorStructured("PRODUCT_NOT_FOUND", "Prodotto non trovato", ctx.requestId),
        { status: 404 }
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Form-data non valido", ctx.requestId), { status: 400 });
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Campo 'file' mancante o non valido", ctx.requestId),
        { status: 400 }
      );
    }
    if (!ALLOWED_MIME.has(file.type)) {
      return NextResponse.json(
        jsonErrorStructured(
          "BAD_REQUEST",
          "Formato immagine non supportato (consentiti: JPEG, PNG, WebP)",
          ctx.requestId
        ),
        { status: 400 }
      );
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return NextResponse.json(
        jsonErrorStructured(
          "BAD_REQUEST",
          `Immagine troppo grande (max ${MAX_IMAGE_SIZE_BYTES / 1024 / 1024} MB)`,
          ctx.requestId
        ),
        { status: 400 }
      );
    }

    const ext = MIME_TO_EXT[file.type];
    const filename = `${crypto.randomUUID()}.${ext}`;
    const uploadsAbs = join(process.cwd(), UPLOADS_DIR_REL);

    try {
      await mkdir(uploadsAbs, { recursive: true });
      const buffer = Buffer.from(await file.arrayBuffer());
      await writeFile(join(uploadsAbs, filename), buffer);
    } catch (err) {
      console.error("[products/image] write failed:", err);
      return NextResponse.json(
        jsonErrorStructured("INTERNAL", "Salvataggio immagine fallito", ctx.requestId),
        { status: 500 }
      );
    }

    const publicUrl = `${PUBLIC_PATH_PREFIX}/${filename}`;

    // Best-effort: rimuove il file precedente (se presente). Errori ignorati.
    if (existing.imageUrl?.startsWith(PUBLIC_PATH_PREFIX)) {
      const oldFilename = existing.imageUrl.split("/").pop();
      if (oldFilename && oldFilename !== filename) {
        try {
          await unlink(join(uploadsAbs, oldFilename));
        } catch {
          /* il file potrebbe non esistere più — ignoro */
        }
      }
    }

    const result = await productsService.setProductImage(ctx.tenant.id, productId, publicUrl);
    if (!result.ok) {
      const status = getHttpStatusForProductErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);

/**
 * DELETE /api/club/[clubSlug]/products/[productId]/image
 * Rimuove l'immagine: cancella il file dal filesystem (best-effort) e setta
 * `products.image_url = NULL`. Idempotente.
 */
export const DELETE = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono rimuovere immagini",
  },
  async (request, ctx) => {
    const { productId } = ctx.params;

    const existing = await productsRepo.getByIdAndTenant(productId, ctx.tenant.id);
    if (!existing) {
      return NextResponse.json(
        jsonErrorStructured("PRODUCT_NOT_FOUND", "Prodotto non trovato", ctx.requestId),
        { status: 404 }
      );
    }

    if (existing.imageUrl?.startsWith(PUBLIC_PATH_PREFIX)) {
      const oldFilename = existing.imageUrl.split("/").pop();
      if (oldFilename) {
        try {
          await unlink(join(process.cwd(), UPLOADS_DIR_REL, oldFilename));
        } catch {
          /* il file potrebbe non esistere più — ignoro */
        }
      }
    }

    const result = await productsService.setProductImage(ctx.tenant.id, productId, null);
    if (!result.ok) {
      const status = getHttpStatusForProductErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
