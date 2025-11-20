import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun
} from 'docx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const reportsDir = path.resolve(__dirname, '..', 'reports');
const outputPath = path.join(reportsDir, 'vulnerability-report.docx');

function loadJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_err) {
    return null;
  }
}

function buildAuditSection(docChildren) {
  const auditPath = path.join(reportsDir, 'npm-audit.json');
  const audit = loadJson(auditPath);

  docChildren.push(
    new Paragraph({ text: 'Análisis npm audit', heading: HeadingLevel.HEADING_2 })
  );

  if (!audit) {
    docChildren.push(
      new Paragraph('No se encontró el archivo reports/npm-audit.json. Ejecuta "npm audit --json > reports/npm-audit.json" antes de generar este documento.')
    );
    return;
  }

  const counts = audit?.metadata?.vulnerabilities ?? {};
  docChildren.push(
    new Paragraph(
      `Se detectaron ${counts.total ?? 0} vulnerabilidades (info: ${counts.info ?? 0}, low: ${counts.low ?? 0}, moderate: ${counts.moderate ?? 0}, high: ${counts.high ?? 0}, critical: ${counts.critical ?? 0}).`
    )
  );

  const vulnerabilities = Object.values(audit.vulnerabilities || {});
  if (!vulnerabilities.length) {
    docChildren.push(new Paragraph('npm audit no reportó vulnerabilidades abiertas.'));
    return;
  }

  docChildren.push(new Paragraph('Resumen de hallazgos más relevantes:'));

  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      new TableCell({ children: [new Paragraph('Paquete')] }),
      new TableCell({ children: [new Paragraph('Severidad')] }),
      new TableCell({ children: [new Paragraph('Descripción')] }),
      new TableCell({ children: [new Paragraph('Corrección')] })
    ]
  });

  const rows = vulnerabilities.slice(0, 10).map((vuln) => {
    const via = Array.isArray(vuln.via) ? vuln.via : [];
    const advisory = via.find((entry) => typeof entry === 'object');
    const title = advisory?.title ?? (typeof via[0] === 'string' ? via[0] : 'Ver detalles en npm audit');
    const fixInfo = vuln.fixAvailable ? 'Actualiza a la versión parcheada indicada en npm audit.' : 'Sin corrección automática disponible.';

    return new TableRow({
      children: [
        new TableCell({ children: [new Paragraph(vuln.name || 'n/a')] }),
        new TableCell({ children: [new Paragraph(vuln.severity || 'n/a')] }),
        new TableCell({ children: [new Paragraph(title)] }),
        new TableCell({ children: [new Paragraph(fixInfo)] })
      ]
    });
  });

  docChildren.push(new Table({ rows: [headerRow, ...rows] }));
}

function buildSemgrepSection(docChildren) {
  const semgrepPath = path.join(reportsDir, 'semgrep.json');
  const semgrep = loadJson(semgrepPath);
  docChildren.push(
    new Paragraph({ text: 'Análisis Semgrep', heading: HeadingLevel.HEADING_2 })
  );

  if (!semgrep) {
    docChildren.push(
      new Paragraph('No se encontró reports/semgrep.json. Asegúrate de ejecutar Semgrep (por ejemplo, con la GitHub Action configurada) y guardar el reporte JSON para documentar reglas que fallen.')
    );
    return;
  }

  const findings = semgrep?.results ?? [];
  docChildren.push(new Paragraph(`Total de hallazgos: ${findings.length}`));

  findings.slice(0, 10).forEach((finding, idx) => {
    docChildren.push(
      new Paragraph({
        children: [
          new TextRun({ text: `#${idx + 1} ${finding.check_id}: `, bold: true }),
          new TextRun(finding.extra?.message ?? 'Sin descripción proporcionada.'),
          new TextRun({ text: ` Archivo: ${finding.path}` })
        ]
      })
    );
  });
}

function buildSonarSection(docChildren) {
  docChildren.push(
    new Paragraph({ text: 'Análisis SonarQube', heading: HeadingLevel.HEADING_2 })
  );
  docChildren.push(
    new Paragraph('El escaneo SonarQube se ejecuta en GitHub Actions (job "sonarqube-scan") utilizando el archivo sonar-project.properties. Consulta la pestaña de Security del repositorio para métricas completas (Bugs, Vulnerabilidades, Code Smells, Coverage). Agrega aquí cualquier hallazgo crítico detectado por el servidor SonarQube.')
  );
}

async function main() {
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
  }

  const sectionChildren = [
    new Paragraph({ text: 'Reporte de Vulnerabilidades', heading: HeadingLevel.TITLE }),
    new Paragraph({
      children: [
        new TextRun({ text: `Fecha de generación: ${new Date().toISOString()}` })
      ]
    })
  ];

  const doc = new Document({ sections: [{ children: sectionChildren }] });

  const children = sectionChildren;
  children.push(
    new Paragraph('Este documento resume los hallazgos de las herramientas de seguridad automatizadas (npm audit, Semgrep y SonarQube). Actualiza cada sección con notas manuales cuando se revisen los reportes en detalle.')
  );

  buildAuditSection(children);
  buildSemgrepSection(children);
  buildSonarSection(children);

  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(outputPath, buffer);
  console.log(`Reporte generado: ${outputPath}`);
}

main().catch((err) => {
  console.error('Error generando el reporte de vulnerabilidades', err);
  process.exit(1);
});
