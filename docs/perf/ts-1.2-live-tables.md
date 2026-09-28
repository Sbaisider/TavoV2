# TS-1.2 — Benchmark GET /api/club/[clubSlug]/live-tables

Criterio dell'epica: dopo il passaggio delle route a `withTenantRoute`, il p95
locale cresce al massimo di **15 ms** rispetto alla baseline.

Comando (identico per baseline e verifica finale):

```bash
pnpm bench:live-tables
```

Fixture deterministica: DB temporaneo dalle migrazioni, club pilot con moduli
attivi, owner, serata aperta, 30 tavoli live; 300 richieste dopo 30 di warmup,
handler invocato direttamente (vedi `scripts/bench-live-tables.ts`).

| Data | Commit | Fase | p50 | p95 | p99 | media | max |
|---|---|---|---|---|---|---|---|
| 2026-09-28 | pre-codemod (main `1428fe5`) | **Baseline** | 5,684 ms | **11,166 ms** | 16,142 ms | 6,557 ms | 28,772 ms |
| 2026-09-28 | dopo ondata 5 (88/89 route su withTenantRoute) | **Finale** | 5,816 ms | **7,286 ms** (−3,88 vs baseline, budget ≤ 26,166) | 7,890 ms | 5,995 ms | 11,213 ms |
