# Seguridad y evidencia

Este repositorio incluye prácticas y herramientas recomendadas para generar evidencia de seguridad automática y manual.

1) Análisis de dependencias
- Ejecutar `npm audit --json > reports/npm-audit.json` para obtener un reporte de vulnerabilidades de dependencias.

2) Análisis estático (SAST)
- Recomendado: `semgrep` (https://semgrep.dev). Ejecutar:
  - `semgrep --config=auto --json --output=reports/semgrep.json src/`

3) CodeQL / SonarQube
- Usar CodeQL (GitHub Actions) o SonarQube para análisis profundo. En CI se ejecuta CodeQL como workflow.
- SonarQube corre en el job `sonarqube-scan` del workflow `security-scan.yml`. Configura los secretos `SONAR_TOKEN` y `SONAR_HOST_URL` para apuntar al servidor correspondiente (por ejemplo, https://sonarqube.example.com) y actualiza `sonar-project.properties` si cambias el projectKey.

4) Gestión de hallazgos
- Proceso sugerido:
  1. Ejecutar escaneos automáticamente en PRs y pushes.
  2. Subir artefactos (reports JSON) y notificar al equipo.
  3. Crear issues con prioridad según severidad (manual o automatizado con acciones adicionales).

5) Evidencia visual
- Capturas de Grafana: tomar capturas de los dashboards que muestren métricas relevantes (p. ej. disponibilidad, tráfico, errores). Guardar en `docs/grafana/`.
- Alternativa: usar la API de render de Grafana para exportar PNG (requiere API key y endpoint de render).

6) Gestión de secretos
- Las variables sensibles (DB_PASSWORD, JWT_SECRET, etc.) deben estar en variables de entorno o secrets del CI/CD. No subir `.env` con valores reales.

7) Autenticación y autorización
- JWT firmado con `process.env.JWT_SECRET` y expiración (ver `src/middlewares/auth.js`).
- Middlewares de autorización en `src/middlewares/auth.js` y uso en rutas (`src/routes/*`).

8) Evidencia mínima a incluir en auditoría
- `reports/npm-audit.json`
- `reports/semgrep.json`
- `reports/vulnerability-report.docx` (generado con `npm run report:vulns`)
- Capturas/PDF de dashboards en `docs/grafana/`
- Archivo `SECURITY.md` (este archivo)

-- Fin --
