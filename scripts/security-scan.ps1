# Script de ayuda para generar reportes de seguridad localmente (Windows PowerShell)
param()

Write-Host "Generando reports de seguridad..."
if (-not (Test-Path -Path "reports")) { New-Item -ItemType Directory -Path "reports" | Out-Null }

Write-Host "Ejecutando npm audit..."
npm audit --json > reports/npm-audit.json 2>$null

Write-Host "Ejecutando semgrep (si está instalado)..."
if (Get-Command semgrep -ErrorAction SilentlyContinue) {
  semgrep --config=auto --json --output=reports/semgrep.json src/ 2>$null
} else {
  Write-Host "semgrep no está instalado. Instalarlo con: pip install semgrep" -ForegroundColor Yellow
}

Write-Host "Listo. Archivos guardados en ./reports/"
Write-Host "Para agregar capturas de Grafana, coloca imágenes en ./docs/grafana/"
