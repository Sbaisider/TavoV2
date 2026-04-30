# Cleanup binario B (floorplan_layouts) — Step 12C deprecato
# Lancia da PowerShell nella root TavoV2:  .\cleanup-binario-b.ps1
# Per cancellare senza chiedere conferma:  .\cleanup-binario-b.ps1 -Force

param([switch]$Force)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

$files = @(
    "src\app\app\admin\floorplans\page.tsx",
    "src\app\app\admin\floorplans\FloorplansListClient.tsx",
    "src\app\app\admin\floorplans\[layoutId]\edit\page.tsx",
    "src\app\app\admin\floorplans\[layoutId]\edit\FloorplanLayoutEditorClient.tsx",
    "src\app\api\admin\floorplans\route.ts",
    "src\app\api\admin\floorplans\[layoutId]\route.ts",
    "src\app\api\admin\floorplans\[layoutId]\publish\route.ts",
    "src\app\api\admin\floorplans\[layoutId]\clone\route.ts",
    "src\app\api\club\[clubSlug]\floorplan\route.ts",
    "src\services\floorplan-layouts.service.ts",
    "src\repos\floorplan-layouts.repo.ts",
    "src\repos\floorplan-layout-tables.repo.ts",
    "src\lib\floorplan-layout-schema.ts"
)

$dirsToCleanup = @(
    "src\app\app\admin\floorplans\[layoutId]\edit",
    "src\app\app\admin\floorplans\[layoutId]",
    "src\app\app\admin\floorplans",
    "src\app\api\admin\floorplans\[layoutId]\publish",
    "src\app\api\admin\floorplans\[layoutId]\clone",
    "src\app\api\admin\floorplans\[layoutId]",
    "src\app\api\club\[clubSlug]\floorplan"
)

Write-Host "== Binario B - file da cancellare ==" -ForegroundColor Cyan
$existing = @()
foreach ($f in $files) {
    $full = Join-Path $root $f
    if (Test-Path -LiteralPath $full) {
        Write-Host "  [EXIST] $f" -ForegroundColor Yellow
        $existing += $full
    } else {
        Write-Host "  [MISS ] $f" -ForegroundColor DarkGray
    }
}

if ($existing.Count -eq 0) {
    Write-Host ""
    Write-Host "Nessun file da cancellare. Probabilmente gia' fatto." -ForegroundColor Green
    exit 0
}

Write-Host ""
Write-Host "Trovati $($existing.Count) file su $($files.Count)." -ForegroundColor Cyan

if (-not $Force) {
    $ans = Read-Host "Procedo con la cancellazione? (yes/no)"
    if ($ans -ne "yes") {
        Write-Host "Annullato. Nessun file modificato." -ForegroundColor Red
        exit 1
    }
}

Write-Host ""
Write-Host "== Cancellazione file ==" -ForegroundColor Cyan
foreach ($full in $existing) {
    Remove-Item -LiteralPath $full -Force
    Write-Host "  [DEL ] $($full.Substring($root.Length + 1))" -ForegroundColor Green
}

Write-Host ""
Write-Host "== Pulizia cartelle vuote ==" -ForegroundColor Cyan
foreach ($d in $dirsToCleanup) {
    $full = Join-Path $root $d
    if (Test-Path -LiteralPath $full) {
        $children = Get-ChildItem -LiteralPath $full -Force -Recurse -ErrorAction SilentlyContinue
        if (-not $children) {
            Remove-Item -LiteralPath $full -Force -Recurse
            Write-Host "  [RMDIR] $d" -ForegroundColor Green
        } else {
            Write-Host "  [SKIP ] $d (non vuota)" -ForegroundColor DarkGray
        }
    }
}

Write-Host ""
Write-Host "Fatto. Adesso torna in chat e dimmi 'ok' per proseguire con migration + tsc + roadmap." -ForegroundColor Cyan
