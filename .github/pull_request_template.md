<!-- Titolo: tipo(ambito): descrizione (TS-n.m) — l'ID dell'epica è obbligatorio. -->

## Cosa fa

<!-- Sintesi della modifica e task della roadmap coperti (docs/TAVO_SYSTEM_ROADMAP.md). -->

## Esito dei comandi

- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test:integration`
- [ ] `pnpm build`
- [ ] `pnpm test:e2e` (a chiusura di epica)
- [ ] `pnpm db:migrate` + `pnpm db:verify` (solo se la PR contiene migrazioni)

## Definition of Done (§9 della roadmap — spuntare i punti applicabili, motivare i N/A)

- [ ] Schema e migrazione additiva; `pnpm db:generate` non produce file inattesi (job drift verde)
- [ ] Tabelle nuove con `tenant_id` (se dato di tenant) e campi standard; indici con `tenant_id` come prima colonna (P-01)
- [ ] Logica nei service; route e pagine sottili, nessun accesso al DB fuori da repo/service
- [ ] Envelope API standard `{ ok, data | error, requestId }`; concorrenza ottimistica e idempotenza dove servono
- [ ] Permessi verificati lato server; modulo inattivo = 403, tenant sospeso = 423 (da TS-1.1)
- [ ] Ogni nuova route tenant è nella matrice di sicurezza nella stessa PR (401 anonimo, 403 altro tenant, 403 modulo inattivo, 423 sospeso, 404 risorsa altrui) (da TS-1.2)
- [ ] AI solo tramite gateway, task registrato con sensibilità, test con FakeAiProvider (da TS-2.1)
- [ ] UI con stati di caricamento, vuoto ed errore
- [ ] Test dei casi felici + casi limite (cross-tenant, `stale`, conflitto); nessun test disattivato o indebolito
- [ ] Audit delle azioni rilevanti
- [ ] Log con `requestId` e `tenantId`; nessun messaggio interno di librerie o provider esposto al client
- [ ] Documentazione aggiornata (roadmap, ADR, README dove serve)
- [ ] Nessun segreto in codice, test, log o messaggi

## Note

<!-- Divergenze dalla roadmap (motivate), decisioni da registrare, follow-up. -->
