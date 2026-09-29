import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { FINANCE_READ_ROLES } from "@/lib/session";
import { buildTextPdf, type PdfTextLine } from "@/lib/reports/pdf-builder";
import { buildBrandedReportLines, type BrandedSection } from "@/lib/reports/branded-pdf";
import { sanitizeFilename } from "@/lib/reports/csv-builder";
import * as orderProposalsService from "@/services/order-proposals.service";
import {
  HORIZON_LABELS,
  ORDER_PROPOSAL_HORIZONS,
  getHttpStatusForOrderProposalsErrorCode,
  type OrderProposalHorizon,
} from "@/services/order-proposals.service";

export const runtime = "nodejs";

/**
 * GET /api/club/[clubSlug]/order-proposals?horizon=week|month|bimonth
 * Proposta d'ordine per fornitore dai consumi del periodo (TS-2.4 punto 4).
 * `format=pdf` restituisce il PDF brandizzato; per default JSON con anche il
 * testo pronto da incollare per ogni fornitore. Ruoli finanza (prezzi).
 */
export const GET = withTenantRoute<{ clubSlug: string }>(
  {
    roles: FINANCE_READ_ROLES,
    roleMessage: "Accesso al club negato",
  },
  async (request, ctx) => {
    const params = new URL(request.url).searchParams;
    const horizonParam = params.get("horizon") ?? "week";
    if (!ORDER_PROPOSAL_HORIZONS.includes(horizonParam as OrderProposalHorizon)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "horizon deve essere week, month o bimonth", ctx.requestId),
        { status: 400 }
      );
    }
    const horizon = horizonParam as OrderProposalHorizon;

    const result = await orderProposalsService.getOrderProposal(ctx.tenant.id, horizon);
    if (!result.ok) {
      const status = getHttpStatusForOrderProposalsErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status,
      });
    }
    const report = result.data;

    if (params.get("format") === "pdf") {
      const sections: BrandedSection[] = report.groups.map((group) => {
        const rows: PdfTextLine[] = group.items
          .filter((i) => i.proposedQty > 0)
          .map((item) => {
            const volume = item.volumeLabel ? ` ${item.volumeLabel}` : "";
            const packs =
              item.packSize && item.packSize > 1
                ? ` (${Math.round(item.proposedQty / item.packSize)} cartoni da ${item.packSize})`
                : "";
            return {
              text: `${item.proposedQty}× ${item.productName}${volume}${packs} — consumo ${item.consumedQty}, in casa ${item.stockTotalQty}`,
              size: 11,
              gap: 2,
            };
          });
        if (rows.length === 0) rows.push({ text: "Fabbisogno coperto dalla giacenza.", size: 10 });
        return { heading: group.supplierName ?? "Senza fornitore", rows };
      });
      if (sections.length === 0) {
        sections.push({
          rows: [{ text: "Nessun consumo registrato nel periodo.", size: 10 }],
        });
      }
      const lines = buildBrandedReportLines({
        clubName: ctx.tenant.name,
        title: `Proposta d'ordine — ${HORIZON_LABELS[horizon]}`,
        subtitle: `Consumi dal ${new Date(report.windowStart).toLocaleDateString("it-IT", { timeZone: "Europe/Rome" })} a oggi, meno la giacenza attuale`,
        sections,
      });
      const pdf = buildTextPdf(lines);
      const body = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
      const filename = sanitizeFilename(`ordine_${ctx.tenant.slug}_${HORIZON_LABELS[horizon]}.pdf`);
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

    // JSON: report + testo pronto da incollare per ogni fornitore.
    const groupsWithText = report.groups.map((group) => ({
      ...group,
      messageText: orderProposalsService.buildOrderProposalText({
        clubName: ctx.tenant.name,
        group,
        horizon,
      }),
    }));
    return NextResponse.json(
      jsonSuccess({ ...report, groups: groupsWithText }, ctx.requestId)
    );
  }
);
