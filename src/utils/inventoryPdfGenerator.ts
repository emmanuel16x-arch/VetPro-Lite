import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DOCTOR_INFO, SIGNATURE_BASE64 } from '../constants/doctorAssets';
import type {
  InventoryExportSortOrder,
  InventoryRecord,
} from '../types/inventory';
import type { ModuleClosureData, SessionInfo } from '../types/vet';
import {
  calculateInventoryStatistics,
  getStageLabel,
  sortInventoryRecords,
} from './inventoryLogic';
import { getProcessedLogos } from './logoProcessor';
import { formatAnimalIdPDF, formatDateDisplay } from './vetLogic';

export interface GeneratedInventoryPdfResult {
  blob: Blob;
  filename: string;
}

function sanitizeFilenamePart(text: string): string {
  return (
    text
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Jornada'
  );
}

export async function generateInventoryReportPdf(
  session: SessionInfo,
  animals: InventoryRecord[],
  closure?: ModuleClosureData,
  sortOrder: InventoryExportSortOrder = 'chip_asc'
): Promise<GeneratedInventoryPdfResult> {
  const stats = calculateInventoryStatistics(animals, session.species);
  const sortedAnimals = sortInventoryRecords(animals, sortOrder);
  const { headerPng, watermarkPng } = await getProcessedLogos();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 215.9mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 279.4mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const watermarkedPages = new Set<number>();

  const drawWatermark = (pageNum: number) => {
    if (watermarkedPages.has(pageNum)) return;
    watermarkedPages.add(pageNum);

    const wmSize = 118;
    const wmX = (pageWidth - wmSize) / 2;
    const wmY = (pageHeight - wmSize) / 2;
    doc.addImage(watermarkPng, 'PNG', wmX, wmY, wmSize, wmSize);
  };

  // =========================================================================
  // ENCABEZADO Y DATOS DEL LOTE
  // =========================================================================
  drawWatermark(1);

  doc.addImage(headerPng, 'PNG', margin, 12, 23, 23);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(17, 24, 21);
  doc.text(DOCTOR_INFO.fullName, margin + 27, 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(45, 58, 52);
  doc.text(DOCTOR_INFO.title, margin + 27, 22.5);

  doc.setFontSize(8.5);
  doc.setTextColor(75, 85, 80);
  doc.text(DOCTOR_INFO.credentials, margin + 27, 27.2);
  doc.text(`Tel / WhatsApp: ${DOCTOR_INFO.phone}`, margin + 27, 31.6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 108, 67);
  doc.text('INFORME DE INVENTARIO DE REBAÑO', pageWidth - margin, 22.5, {
    align: 'right',
  });

  doc.setDrawColor(20, 108, 67);
  doc.setLineWidth(0.5);
  doc.line(margin, 38, pageWidth - margin, 38);

  // Caja de datos del lote
  let cursorY = 42;
  doc.setFillColor(248, 250, 248);
  doc.setDrawColor(218, 224, 218);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, contentWidth, 23, 2, 2, 'FD');

  const speciesLabel = session.species === 'bufalino' ? 'Bufalino' : 'Bovino';
  const col1X = margin + 4;
  const col2X = margin + contentWidth * 0.5;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(65, 78, 72);
  doc.text('FINCA / HATO:', col1X, cursorY + 6);
  doc.text('LOTE / POTRERO:', col1X, cursorY + 12.5);
  doc.text('RESPONSABLE DEL CONTEO:', col1X, cursorY + 19);

  doc.text('ESPECIE:', col2X, cursorY + 6);
  doc.text('FECHA:', col2X, cursorY + 12.5);
  doc.text('TOTAL DE CABEZAS:', col2X, cursorY + 19);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(17, 24, 21);
  doc.text(session.farmName || '—', col1X + 46, cursorY + 6);
  doc.text(session.lotName || 'General', col1X + 46, cursorY + 12.5);
  doc.text(session.ownerName || 'No especificado', col1X + 46, cursorY + 19);

  doc.text(speciesLabel, col2X + 35, cursorY + 6);
  doc.text(formatDateDisplay(session.date), col2X + 35, cursorY + 12.5);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `${stats.total} ${stats.total === 1 ? 'cabeza' : 'cabezas'}`,
    col2X + 35,
    cursorY + 19
  );

  // =========================================================================
  // BLOQUE RESUMEN EJECUTIVO (KPIs + DISTRIBUCIÓN POR CATEGORÍA)
  // =========================================================================
  cursorY += 28;
  const kpiGap = 4;
  const kpiW = (contentWidth - kpiGap * 2) / 3;
  const kpiH = 20;

  // KPI 1: Total de Cabezas
  doc.setFillColor(240, 247, 243);
  doc.setDrawColor(194, 224, 206);
  doc.roundedRect(margin, cursorY, kpiW, kpiH, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(20, 108, 67);
  doc.text('TOTAL DE CABEZAS', margin + 4, cursorY + 6.5);
  doc.setFontSize(15);
  doc.setTextColor(17, 24, 21);
  doc.text(`${stats.total}`, margin + 4, cursorY + 15);

  // KPI 2: Hembras
  const kpi2X = margin + kpiW + kpiGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.roundedRect(kpi2X, cursorY, kpiW, kpiH, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(65, 78, 72);
  doc.text('HEMBRAS', kpi2X + 4, cursorY + 6.5);
  doc.setFontSize(14);
  doc.setTextColor(20, 108, 67);
  doc.text(
    `${stats.femaleCount} (${stats.femalePct.toFixed(1)}%)`,
    kpi2X + 4,
    cursorY + 15
  );

  // KPI 3: Machos
  const kpi3X = margin + (kpiW + kpiGap) * 2;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.roundedRect(kpi3X, cursorY, kpiW, kpiH, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(65, 78, 72);
  doc.text('MACHOS', kpi3X + 4, cursorY + 6.5);
  doc.setFontSize(14);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `${stats.maleCount} (${stats.malePct.toFixed(1)}%)`,
    kpi3X + 4,
    cursorY + 15
  );

  cursorY += kpiH + 6;

  // =========================================================================
  // GRÁFICAS VECTORIALES DIRECTAS EN JSPDF (SEXO Y CATEGORÍAS ETARIAS)
  // =========================================================================
  const chartBoxH = 52;
  const chartGap = 4;
  const chartW = (contentWidth - chartGap) / 2;

  // Gráfica 1: Proporción Hembras vs. Machos
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, chartW, chartBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(20, 108, 67);
  doc.text('GRÁFICA 1 · PROPORCIÓN POR SEXO', margin + 3.5, cursorY + 6);

  const stackX = margin + 3.5;
  const stackY = cursorY + 11.5;
  const stackW = chartW - 7;
  const stackH = 8;

  doc.setFillColor(238, 242, 239);
  doc.roundedRect(stackX, stackY, stackW, stackH, 1.5, 1.5, 'F');
  if (stats.total > 0) {
    const fW = (stats.femalePct / 100) * stackW;
    const mW = stackW - fW;
    if (fW > 0) {
      doc.setFillColor(20, 108, 67);
      doc.rect(stackX, stackY, fW, stackH, 'F');
    }
    if (mW > 0) {
      doc.setFillColor(30, 41, 59);
      doc.rect(stackX + fW, stackY, mW, stackH, 'F');
    }
  }

  // Barras individuales Hembras vs. Machos
  const maxSexCount = Math.max(stats.femaleCount, stats.maleCount, 1);
  const fBarY = cursorY + 25.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(20, 108, 67);
  doc.text(`Hembras: ${stats.femaleCount} (${stats.femalePct.toFixed(1)}%)`, stackX, fBarY);
  doc.setFillColor(240, 244, 241);
  doc.roundedRect(stackX, fBarY + 1.8, stackW, 4.5, 1, 1, 'F');
  if (stats.femaleCount > 0) {
    doc.setFillColor(20, 108, 67);
    doc.roundedRect(
      stackX,
      fBarY + 1.8,
      Math.max(3, (stats.femaleCount / maxSexCount) * stackW),
      4.5,
      1,
      1,
      'F'
    );
  }

  const mBarY = cursorY + 37.5;
  doc.setTextColor(30, 41, 59);
  doc.text(`Machos: ${stats.maleCount} (${stats.malePct.toFixed(1)}%)`, stackX, mBarY);
  doc.setFillColor(240, 244, 241);
  doc.roundedRect(stackX, mBarY + 1.8, stackW, 4.5, 1, 1, 'F');
  if (stats.maleCount > 0) {
    doc.setFillColor(30, 41, 59);
    doc.roundedRect(
      stackX,
      mBarY + 1.8,
      Math.max(3, (stats.maleCount / maxSexCount) * stackW),
      4.5,
      1,
      1,
      'F'
    );
  }

  // Gráfica 2: Distribución por Categoría Etaria
  const c2X = margin + chartW + chartGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.roundedRect(c2X, cursorY, chartW, chartBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(20, 108, 67);
  doc.text('GRÁFICA 2 · DISTRIBUCIÓN POR CATEGORÍA', c2X + 3.5, cursorY + 6);

  const maxCatCount = Math.max(...stats.byCategory.map((c) => c.count), 1);
  const catLabelW = 20;
  const catValueW = 16;
  const catBarX = c2X + 3.5 + catLabelW;
  const catBarMaxW = chartW - 7 - catLabelW - catValueW;
  let catY = cursorY + 11.5;

  for (const cat of stats.byCategory) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(45, 55, 50);
    doc.text(cat.label, c2X + 3.5, catY + 2.6);

    doc.setFillColor(240, 244, 241);
    doc.roundedRect(catBarX, catY, catBarMaxW, 3.2, 0.8, 0.8, 'F');
    if (cat.count > 0) {
      const fillW = Math.max(2.2, (cat.count / maxCatCount) * catBarMaxW);
      if (cat.sex === 'hembra') {
        doc.setFillColor(20, 108, 67);
      } else {
        doc.setFillColor(30, 41, 59);
      }
      doc.roundedRect(catBarX, catY, fillW, 3.2, 0.8, 0.8, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(32, 42, 37);
    doc.text(
      `${cat.count} (${cat.pct.toFixed(0)}%)`,
      c2X + chartW - 3.5,
      catY + 2.6,
      { align: 'right' }
    );
    catY += 4.9;
  }

  cursorY += chartBoxH + 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text('RESUMEN POR CATEGORÍA ETARIA', margin, cursorY);
  cursorY += 2.5;

  const femaleRows = stats.byCategory.filter((c) => c.sex === 'hembra');
  const maleRows = stats.byCategory.filter((c) => c.sex === 'macho');

  type SummaryRowKind = 'group' | 'item' | 'subtotal' | 'total';
  const summaryRows: Array<{ kind: SummaryRowKind; cells: [string, string, string] }> = [
    { kind: 'group', cells: ['HEMBRAS', '', ''] },
    ...femaleRows.map((row) => ({
      kind: 'item' as const,
      cells: [row.label, String(row.count), `${row.pct.toFixed(1)}%`] as [
        string,
        string,
        string,
      ],
    })),
    {
      kind: 'subtotal',
      cells: ['Total Hembras', String(stats.femaleCount), `${stats.femalePct.toFixed(1)}%`],
    },
    { kind: 'group', cells: ['MACHOS', '', ''] },
    ...maleRows.map((row) => ({
      kind: 'item' as const,
      cells: [row.label, String(row.count), `${row.pct.toFixed(1)}%`] as [
        string,
        string,
        string,
      ],
    })),
    {
      kind: 'subtotal',
      cells: ['Total Machos', String(stats.maleCount), `${stats.malePct.toFixed(1)}%`],
    },
    {
      kind: 'total',
      cells: ['TOTAL GENERAL', String(stats.total), stats.total > 0 ? '100.0%' : '0.0%'],
    },
  ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin, top: 14, bottom: 18 },
    head: [['Categoría', 'Cantidad', '%']],
    body: summaryRows.map((r) => r.cells),
    styles: {
      fontSize: 8.5,
      cellPadding: 2,
      textColor: [24, 30, 27],
      lineColor: [224, 229, 224],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [20, 108, 67],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'center', cellWidth: 32, fontStyle: 'bold' },
      2: { halign: 'right', cellWidth: 28 },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const meta = summaryRows[data.row.index];
      if (!meta) return;
      if (meta.kind === 'group') {
        data.cell.styles.fillColor = [243, 245, 242];
        data.cell.styles.textColor = [20, 108, 67];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 8;
      } else if (meta.kind === 'subtotal') {
        data.cell.styles.fillColor = [240, 247, 243];
        data.cell.styles.fontStyle = 'bold';
      } else if (meta.kind === 'total') {
        data.cell.styles.fillColor = [226, 240, 232];
        data.cell.styles.fontStyle = 'bold';
      }
    },
    willDrawPage: (data) => {
      drawWatermark(data.pageNumber);
    },
  });

  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // =========================================================================
  // TABLA DETALLADA DE ANIMALES
  // =========================================================================
  if (cursorY > pageHeight - 40) {
    doc.addPage();
    drawWatermark(doc.getNumberOfPages());
    cursorY = 18;
  }

  const sortLabel =
    sortOrder === 'pass' ? 'Orden de registro' : 'Chip (Ascendente)';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text(
    `LISTADO DETALLADO DE ANIMALES (${sortedAnimals.length}) · ${sortLabel}`,
    margin,
    cursorY
  );
  cursorY += 2.5;

  if (sortedAnimals.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, top: 14, bottom: 20 },
      head: [['N°', 'Chip / Arete', 'Categoría', 'Sexo', 'Observación']],
      body: sortedAnimals.map((animal, idx) => [
        String(idx + 1),
        formatAnimalIdPDF(animal.idType, animal.idValue),
        getStageLabel(session.species, animal.sex, animal.stageIndex),
        animal.sex === 'hembra' ? 'Hembra' : 'Macho',
        animal.note || '—',
      ]),
      styles: {
        fontSize: 8.5,
        cellPadding: 2.2,
        textColor: [24, 30, 27],
        lineColor: [224, 229, 224],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [20, 108, 67],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [247, 250, 248],
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        1: { fontStyle: 'bold', cellWidth: 36 },
        2: { cellWidth: 42 },
        3: { halign: 'center', cellWidth: 22 },
      },
      willDrawPage: (data) => {
        drawWatermark(data.pageNumber);
      },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(105, 112, 108);
    doc.text(
      'No se registraron animales en esta jornada de inventario.',
      margin,
      cursorY + 4
    );
    cursorY += 12;
  }

  // =========================================================================
  // BLOQUE DE CIERRE: TRATAMIENTOS, RECOMENDACIONES Y OBSERVACIONES GENERALES
  // =========================================================================
  const treatments = closure?.treatments ?? [];
  const recommendations = closure?.recommendations ?? [];
  const generalNotes = (closure?.generalNotes ?? '').trim();

  if (treatments.length > 0) {
    if (cursorY > pageHeight - 40) {
      doc.addPage();
      drawWatermark(doc.getNumberOfPages());
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 21);
    doc.text('TRATAMIENTOS APLICADOS', margin, cursorY);
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, top: 14, bottom: 20 },
      head: [['N°', 'Fármaco / Producto', 'Dosis', 'Grupo / Lote Objetivo']],
      body: treatments.map((t, idx) => [
        String(idx + 1),
        t.product,
        `${t.doseCc} cc`,
        t.targetGroup,
      ]),
      styles: {
        fontSize: 8.5,
        cellPadding: 2.2,
        textColor: [24, 30, 27],
        lineColor: [224, 229, 224],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        2: { halign: 'center', cellWidth: 24 },
        3: { cellWidth: 55 },
      },
      willDrawPage: (data) => {
        drawWatermark(data.pageNumber);
      },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }

  if (recommendations.length > 0) {
    if (cursorY > pageHeight - 36) {
      doc.addPage();
      drawWatermark(doc.getNumberOfPages());
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 21);
    doc.text('RECOMENDACIONES TÉCNICAS', margin, cursorY);
    cursorY += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(32, 42, 37);

    for (const rec of recommendations) {
      const wrapped = doc.splitTextToSize(`•  ${rec}`, contentWidth - 4);
      const blockHeight = wrapped.length * 4.5 + 1.5;
      if (cursorY + blockHeight > pageHeight - 38) {
        doc.addPage();
        drawWatermark(doc.getNumberOfPages());
        cursorY = 18;
      }
      doc.text(wrapped, margin + 2, cursorY);
      cursorY += blockHeight;
    }
    cursorY += 6;
  }

  if (generalNotes) {
    if (cursorY > pageHeight - 36) {
      doc.addPage();
      drawWatermark(doc.getNumberOfPages());
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 21);
    doc.text('OBSERVACIONES GENERALES DEL LOTE', margin, cursorY);
    cursorY += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(32, 42, 37);

    const wrappedNotes = doc.splitTextToSize(generalNotes, contentWidth - 4);
    for (const line of wrappedNotes) {
      if (cursorY + 5 > pageHeight - 38) {
        doc.addPage();
        drawWatermark(doc.getNumberOfPages());
        cursorY = 18;
      }
      doc.text(line, margin + 2, cursorY);
      cursorY += 4.6;
    }
    cursorY += 6;
  }

  // Firma al final
  if (cursorY > pageHeight - 44) {
    doc.addPage();
    drawWatermark(doc.getNumberOfPages());
    cursorY = 24;
  } else {
    cursorY = Math.max(cursorY + 6, pageHeight - 48);
  }

  const sigCenterX = pageWidth / 2;
  if (SIGNATURE_BASE64 && SIGNATURE_BASE64.trim().length > 0) {
    doc.addImage(SIGNATURE_BASE64, 'PNG', sigCenterX - 24, cursorY - 16, 48, 15);
  }

  doc.setDrawColor(45, 58, 52);
  doc.setLineWidth(0.4);
  doc.line(sigCenterX - 36, cursorY, sigCenterX + 36, cursorY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(17, 24, 21);
  doc.text(DOCTOR_INFO.fullName, sigCenterX, cursorY + 5.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(65, 78, 72);
  doc.text(DOCTOR_INFO.title, sigCenterX, cursorY + 9.5, { align: 'center' });
  doc.text(DOCTOR_INFO.credentials, sigCenterX, cursorY + 13.8, { align: 'center' });

  // =========================================================================
  // PIE DE PÁGINA EN TODAS LAS PÁGINAS
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawWatermark(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 108, 104);
    doc.text('Generado con VetPro Lite — MV. Emmanuel Rivera', margin, pageHeight - 8);
    doc.text(`Pág. ${p} de ${totalPages}`, pageWidth - margin, pageHeight - 8, {
      align: 'right',
    });
  }

  const dateForFilename = formatDateDisplay(session.date).replace(/\//g, '-');
  const filename = `Inventario_${sanitizeFilenamePart(session.farmName)}_${dateForFilename}.pdf`;
  const blob = doc.output('blob');

  return { blob, filename };
}
