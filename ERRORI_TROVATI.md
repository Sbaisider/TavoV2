# Errori Trovati nel Progetto

> **Questo file è il punto di riferimento centrale per tutti gli errori trovati nel progetto.**
> **Aggiorna questo file quando trovi nuovi errori o quando risolvi quelli esistenti.**

---

## 🔴 Errori Critici

### Nessun errore critico trovato al momento

---

## ⚠️ TODO / Da Completare

### 1. Stripe Webhook - Aggiornamento Ticket Types
**File:** `src/app/api/stripe/webhook/route.ts`
**Linee:** 99, 128
**Problema:** 
- TODO: Se necessario, aggiorna ticket_types (sold += quantity, reserved -= quantity)
- TODO: Se necessario, aggiorna ticket_types (reserved -= quantity)

**Stato:** Da implementare quando si integra Stripe per vendita biglietti online

---

### 2. Notifiche Email Admin
**File:** `src/app/api/admin/tenants/approve/route.ts`
**Linea:** 110
**Problema:** 
- TODO: qui puoi richiamare sendMail per notificare il locale

**Stato:** Da implementare sistema di notifiche email

**File:** `src/app/api/admin/tenants/reject/route.ts`
**Linea:** 84
**Problema:** 
- TODO: qui puoi richiamare sendMail per notificare il rifiuto

**Stato:** Da implementare sistema di notifiche email

---

## 🐛 Bug Potenziali

### Nessun bug potenziale identificato al momento

---

## 📝 Note di Sviluppo

### Debug Logs (Dev-Only)
I seguenti file contengono `console.debug` che vengono eseguiti solo in development:
- `src/app/console/app/events/[id]/page.tsx` - Log quando viene caricato un evento
- `src/app/console/app/checkout/page.tsx` - Log quando vengono caricati eventi per checkout
- `src/app/api/console/events/route.ts` - Log quando vengono recuperati eventi

**Nota:** Questi sono intenzionali e non sono errori.

---

## 🔍 Verifiche da Fare

### 1. Validazione UUID
**File:** 
- `src/app/api/public/tenants/[tenantKey]/events/route.ts`
- `src/app/api/public/events/[eventId]/route.ts`
- `src/app/api/public/tenants/[tenantKey]/route.ts`

**Nota:** Tutti questi file hanno funzioni `isUuid()` che verificano il formato UUID. Verificare che siano coerenti.

---

## 📋 Checklist Pre-Produzione

- [ ] Implementare aggiornamento ticket_types in Stripe webhook
- [ ] Implementare sistema di notifiche email per approvazione/rifiuto tenant
- [ ] Rimuovere tutti i `console.debug` prima del deploy in produzione (o lasciarli solo se wrapped in `if (process.env.NODE_ENV === "development")`)
- [ ] Verificare che tutti gli endpoint API gestiscano correttamente gli errori
- [ ] Verificare che tutte le validazioni Zod siano complete
- [ ] Testare tutti i flussi di autenticazione e autorizzazione

---

## 📅 Ultimo Aggiornamento

**Data:** 2025-01-27
**Versione:** 1.0

---

## 📌 Come Usare Questo File

1. **Quando trovi un errore:** Aggiungilo nella sezione appropriata (Critici, TODO, Bug, etc.)
2. **Quando risolvi un errore:** Spostalo nella sezione "Risolti" o rimuovilo se non più rilevante
3. **Quando aggiungi nuove funzionalità:** Verifica se ci sono TODO correlati da completare
4. **Prima di ogni deploy:** Controlla la checklist pre-produzione

---

## ✅ Errori Risolti

### 1. TypeScript Error - Admin Events Route
**File:** `src/app/api/admin/events/route.ts`
**Linea:** 50
**Errore:** Property 'title' is missing
**Soluzione:** Aggiunto `title: name` nel values() per compatibilità con schema Drizzle
**Data Risoluzione:** 2025-01-27
