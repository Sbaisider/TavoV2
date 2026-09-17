# HC4 — wrapper schedulabile per `npm run db:backup`.
#
# Pensato per Windows Task Scheduler (host self-hosted con DB SQLite locale): imposta
# la working dir sulla root del repo, carica le variabili rilevanti da .env se presenti
# (Task Scheduler NON eredita l'ambiente della shell di sviluppo), esegue il backup e
# scrive un log con timestamp. L'exit code propaga il fallimento allo Scheduler così
# l'esecuzione risulta "Last Run Result != 0" in caso di errore.
#
# Uso manuale:   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup-db.ps1
# Registrazione: vedi docs/db-backup.md
#
# Env opzionali (ereditati o letti da .env): DATABASE_URL, BACKUP_DIR, BACKUP_KEEP.

$ErrorActionPreference = 'Stop'

# Root del repo = cartella padre di scripts/.
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

# Carica da .env solo le chiavi che servono al backup, senza sovrascrivere
# quelle già presenti nell'ambiente (Task Scheduler può passarle esplicitamente).
$EnvFile = Join-Path $RepoRoot '.env'
if (Test-Path $EnvFile) {
  foreach ($line in Get-Content $EnvFile) {
    $trimmed = $line.Trim()
    if ($trimmed -eq '' -or $trimmed.StartsWith('#')) { continue }
    $eq = $trimmed.IndexOf('=')
    if ($eq -lt 1) { continue }
    $key = $trimmed.Substring(0, $eq).Trim()
    if ($key -notin @('DATABASE_URL', 'BACKUP_DIR', 'BACKUP_KEEP')) { continue }
    if (Test-Path "env:$key") { continue }  # già impostata → rispetta l'override
    $val = $trimmed.Substring($eq + 1).Trim().Trim('"').Trim("'")
    Set-Item -Path "env:$key" -Value $val
  }
}

# Dir e file di log (sotto BACKUP_DIR se impostata, altrimenti <repo>\data\backups).
$LogDir = if ($env:BACKUP_DIR) {
  if ([System.IO.Path]::IsPathRooted($env:BACKUP_DIR)) { $env:BACKUP_DIR } else { Join-Path $RepoRoot $env:BACKUP_DIR }
} else {
  Join-Path $RepoRoot 'data\backups'
}
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = Join-Path $LogDir 'backup.log'

$stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
Add-Content -Path $LogFile -Value "[$stamp] avvio backup..."

# Esegui il backup. pnpm.cmd perché su Windows `pnpm` è uno script .cmd.
# La stdout/stderr finiscono nel log; $LASTEXITCODE è quello di npm/tsx.
& pnpm.cmd run db:backup *>> $LogFile
$code = $LASTEXITCODE

$stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
if ($code -eq 0) {
  Add-Content -Path $LogFile -Value "[$stamp] backup OK"
} else {
  Add-Content -Path $LogFile -Value "[$stamp] backup FALLITO (exit $code)"
}
exit $code
