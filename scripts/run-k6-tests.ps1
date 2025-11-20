# Script para ejecutar pruebas k6 y documentar resultados
# Asegúrate de tener k6 instalado: choco install k6

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  Pruebas de Carga k6 - DevOps Web App" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host ""

# Verificar que k6 está instalado
if (-not (Get-Command k6 -ErrorAction SilentlyContinue)) {
    Write-Host "ERROR: k6 no está instalado" -ForegroundColor Red
    Write-Host "Instala con: choco install k6" -ForegroundColor Yellow
    Write-Host "O descarga de: https://k6.io/docs/get-started/installation/" -ForegroundColor Yellow
    exit 1
}

# Verificar que la app está corriendo
Write-Host "[1/4] Verificando que la aplicación está en ejecución..." -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3000/health" -UseBasicParsing -TimeoutSec 5
    if ($response.StatusCode -eq 200) {
        Write-Host "✓ Aplicación respondiendo en http://localhost:3000" -ForegroundColor Green
    }
} catch {
    Write-Host "✗ La aplicación NO está corriendo en http://localhost:3000" -ForegroundColor Red
    Write-Host "  Ejecuta primero: docker-compose up -d" -ForegroundColor Yellow
    exit 1
}

Write-Host ""
Write-Host "[2/4] Configurando variables de entorno..." -ForegroundColor Yellow
$env:BASE_URL = "http://localhost:3000"
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASS = "Admin1234!"
Write-Host "✓ Variables configuradas" -ForegroundColor Green

Write-Host ""
Write-Host "[3/4] Ejecutando pruebas de carga k6..." -ForegroundColor Yellow
Write-Host "-----------------------------------------------" -ForegroundColor Gray

# Ejecutar k6 y guardar salida
$outputFile = "docs\k6-results-$(Get-Date -Format 'yyyy-MM-dd-HHmmss').txt"
k6 run scripts/k6/login-and-list.js | Tee-Object -FilePath $outputFile

Write-Host ""
Write-Host "-----------------------------------------------" -ForegroundColor Gray
Write-Host "✓ Prueba completada" -ForegroundColor Green

Write-Host ""
Write-Host "[4/4] Resultados guardados en: $outputFile" -ForegroundColor Yellow
Write-Host ""

# Extraer métricas clave (si la prueba fue exitosa)
if ($LASTEXITCODE -eq 0) {
    Write-Host "==================================================" -ForegroundColor Cyan
    Write-Host "  Resumen de Métricas Clave" -ForegroundColor Cyan
    Write-Host "==================================================" -ForegroundColor Cyan
    
    $content = Get-Content $outputFile -Raw
    
    # Extraer http_req_duration p95
    if ($content -match "http_req_duration.*?p\(95\)=(\d+\.?\d*)") {
        $p95 = $matches[1]
        Write-Host "✓ Latencia P95: $p95 ms" -ForegroundColor Green
        
        if ([double]$p95 -lt 2000) {
            Write-Host "  ✓ Cumple requisito (< 2000ms)" -ForegroundColor Green
        } else {
            Write-Host "  ✗ NO cumple requisito (> 2000ms)" -ForegroundColor Red
        }
    }
    
    # Extraer requests per second
    if ($content -match "http_reqs.*?(\d+\.?\d*)/s") {
        $rps = $matches[1]
        Write-Host "✓ Requests/seg: $rps req/s" -ForegroundColor Green
    }
    
    # Extraer checks
    if ($content -match "checks.*?(\d+\.?\d*)%") {
        $checksPct = $matches[1]
        Write-Host "✓ Checks pasados: $checksPct%" -ForegroundColor Green
    }
    
    Write-Host ""
    Write-Host "Para agregar al reporte, busca la sección 10 (Pruebas)" -ForegroundColor Yellow
    Write-Host "y copia las métricas de: $outputFile" -ForegroundColor Yellow
} else {
    Write-Host ""
    Write-Host "✗ La prueba falló. Revisa los logs en: $outputFile" -ForegroundColor Red
    Write-Host ""
    Write-Host "Posibles causas:" -ForegroundColor Yellow
    Write-Host "  - Credenciales incorrectas (admin@example.com / Admin1234!)" -ForegroundColor Gray
    Write-Host "  - Base de datos no inicializada (ejecuta seedAdmin)" -ForegroundColor Gray
    Write-Host "  - App no está corriendo en puerto 3000" -ForegroundColor Gray
}

Write-Host ""
Write-Host "==================================================" -ForegroundColor Cyan
