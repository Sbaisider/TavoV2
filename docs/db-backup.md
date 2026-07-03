# Backup del database (HC4)

Il database di Tavò è un file **SQLite locale** (`better-sqlite3`). Il backup è uno
snapshot online WAL-safe del file, prodotto da `scripts/backup-db.ts` tramite l'API
`.backup()` di better-sqlite3: è consistente anche con scritture in corso e **non**
richiede di fermare l'app.

## Esecuzione manuale

```bash
npm run db:backup
```

Scrive `sqlite-<timestamp>.db` in `BACKUP_DIR` (default: `<dir del db>/backups`, cioè
`data/backups`) e pota i backup oltre la soglia di retention.

| Env           | Default                | Significato                                  |
| ------------- | ---------------------- | -------------------------------------------- |
| `DATABASE_URL`| `data/sqlite.db`       | Sorgente. `file:` prefix o path relativo/abs.|
| `BACKUP_DIR`  | `<dir del db>/backups` | Destinazione degli snapshot + `backup.log`.  |
| `BACKUP_KEEP` | `14`                   | Quanti snapshot conservare (i più recenti).  |

## Scheduling — Windows (Task Scheduler)

Host self-hosted con DB locale: lo scheduling vive sulla stessa macchina. GitHub Actions
**non** è adatto (non può raggiungere il file SQLite locale).

`scripts/backup-db.ps1` è il wrapper schedulabile: imposta la working dir sulla root del
repo, carica `DATABASE_URL`/`BACKUP_DIR`/`BACKUP_KEEP` da `.env` (Task Scheduler non eredita
l'ambiente della shell di sviluppo), esegue `npm run db:backup`, scrive `backup.log` e
propaga l'exit code (così un fallimento appare come "Last Run Result" ≠ 0).

Registra un task giornaliero (PowerShell come amministratore, **adatta il path del repo**):

```powershell
$repo    = 'C:\src\TavoV2'
$action  = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$repo\scripts\backup-db.ps1`""
$trigger = New-ScheduledTaskTrigger -Daily -At 4am
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun `
  -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'TavoDbBackup' -Action $action -Trigger $trigger `
  -Settings $settings -Description 'Backup giornaliero DB SQLite Tavò'
```

Verifica / esecuzione manuale del task:

```powershell
Get-ScheduledTask -TaskName 'TavoDbBackup' | Get-ScheduledTaskInfo   # ultimo esito
Start-ScheduledTask -TaskName 'TavoDbBackup'                          # run on-demand
```

> Nota: registra il task con un utente che abbia Node/npm sul `PATH` e i permessi sul
> file DB. Per girare anche senza login interattivo usa `-User`/`-Password` (o un service
> account) in `Register-ScheduledTask`.

## Scheduling — Linux/macOS (cron)

Se l'app viene ospitata su un host \*nix, usa cron al posto di Task Scheduler:

```cron
# backup giornaliero alle 04:00 — adatta il path del repo
0 4 * * * cd /opt/tavo && /usr/bin/npm run db:backup >> data/backups/backup.log 2>&1
```

## Ripristino

1. Ferma l'app (nessuna scrittura concorrente).
2. Sostituisci il DB con lo snapshot scelto:
   ```bash
   cp data/backups/sqlite-2026-06-14T04-00-00-000Z.db data/sqlite.db
   ```
   Rimuovi eventuali `data/sqlite.db-wal` / `-shm` residui prima di riavviare.
3. Riavvia e verifica con `npm run db:verify`.

## Off-site (consigliato in produzione)

Gli snapshot restano sul disco locale. Per resistere a un guasto disco, sincronizza
`BACKUP_DIR` su storage esterno (rclone/rsync verso S3, un NAS, ecc.) come secondo step
schedulato. La retention `BACKUP_KEEP` resta valida solo per la copia locale.
