import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { getTenantAiSettingsView } from "@/modules/core/ai/tenant-ai-settings.service";
import { AiSettingsClient } from "./AiSettingsClient";

/**
 * TS-2.2 — Impostazioni → AI del club: stato della feature di piano, consenso
 * all'invio delle bolle al provider esterno (G-07), budget e spesa del mese.
 * Il PATCH del consenso è owner-only (lo impone la route API).
 */
export default async function ImpostazioniAiPage({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const view = await getTenantAiSettingsView(tenant.id);

  return (
    <AiSettingsClient
      clubSlug={clubSlug}
      initial={view}
      canEdit={ctx.membership.role === "owner"}
    />
  );
}
