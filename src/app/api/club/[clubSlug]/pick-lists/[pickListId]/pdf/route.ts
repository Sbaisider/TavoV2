import { NextResponse } from "next/server";
import { jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { buildTextPdf, type PdfTextLine } from "@/lib/reports/pdf-builder";
import { buildBrandedReportLines } from "@/lib/reports/branded-pdf";
import { sanitizeFilename } from "@/lib/reports/csv-builder";
import * as pickListsService from "@/services/pick-lists.service";
import { getHttpStatusForPickListsErrorCode } from "@/services/pick-lists.service";

export const runtime = "nodejs";

const STATUS_LABELS: Record<string, string> = {
  pending: "Da portare",
  done: "Fatto",
  skipped: "Saltato",
};

/**
 * GET /api/club/[clubSlug]/pick-lists/[pickListId]/pdf
 * Distinta di prelievo in PDF brandizzato Tavò (TS-2.4 punto 5), da stampare
 * o girare al magazziniere. Lettura per qualsiasi membership.
 */
export const GET = withTenantRoute<{ clubSlug: string; pickListId: string }>(
  {},
  async (_request, ctx) => {
    const result = await pickListsService.getPickList(ctx.tenant.id, ctx.params.pickListId);
    if (!result.ok) {
      const status = getHttpStatusForPickListsErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status,
      });
    }
    const { list, zoneName, items } = result.data;

    const rows: PdfTextLine[] = [];
    for (const item of items) {
      const volume = item.productVolumeLabel ? ` ${item.productVolumeLabel}` : "";
      const packs =
        item.productPackSize && item.productPackSize > 1
          ? ` (${Math.ceil(item.requestedQty / item.productPackSize)} cartoni da ${item.productPackSize})`
          : "";
      rows.push({
        text: `[${item.status === "pending" ? "  " : "X"}] ${item.requestedQty}× ${item.productName}${volume}${packs} — ${STATUS_LABELS[item.status] ?? item.status}`,
        size: 11,
        gap: 2,
      });
    }
    if (rows.length === 0) rows.push({ text: "Nessuna riga.", size: 10 });

    const dateLabel = new Date(list.createdAt).toLocaleDateString("it-IT", {
      timeZone: "Europe/Rome",
    });
    const lines = buildBrandedReportLines({
      clubName: ctx.tenant.name,
      title: `Distinta di prelievo — ${zoneName}`,
      subtitle: `Creata il ${dateLabel} · magazzino centrale → ${zoneName}`,
      sections: [{ rows }],
    });

    const pdf = buildTextPdf(lines);
    const body = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
    const filename = sanitizeFilename(`distinta_${ctx.tenant.slug}_${zoneName}.pdf`);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(pdf.byteLength),
        "x-request-id": ctx.requestId,
      },
    });
  }
);
