$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$statusPath = Join-Path $projectRoot 'nationwide-sync-status-r2.txt'
$logPath = Join-Path $projectRoot 'nationwide-marker-index-watch.log'

while ($true) {
  if (Test-Path -LiteralPath $statusPath) {
    $status = Get-Content -LiteralPath $statusPath -Raw
    if ($status -match '월별 구간:\s*32,040\s*/\s*32,040' -and $status -match '건수 불일치 구간:\s*0') {
      Add-Content -LiteralPath $logPath -Value "[$(Get-Date -Format o)] All R2 import periods are complete; rebuilding marker index."
      Push-Location $projectRoot
      try {
        npm run build:marker-index *>> $logPath
        if ($LASTEXITCODE -ne 0) { throw "Marker index build exited with code $LASTEXITCODE" }
        Add-Content -LiteralPath $logPath -Value "[$(Get-Date -Format o)] Marker index rebuild completed."
      } catch {
        Add-Content -LiteralPath $logPath -Value "[$(Get-Date -Format o)] Marker index rebuild failed: $_"
        exit 1
      } finally {
        Pop-Location
      }
      exit 0
    }
  }
  Start-Sleep -Seconds 60
}
