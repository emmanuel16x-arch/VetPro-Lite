import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ModuleClosureData, SessionInfo } from '../types/vet';
import type { WeightExportSortOrder, WeightRecord } from '../types/weight';
import { getProcessedLogos } from './logoProcessor';
import {
  drawPdfMainHeader,
  drawPdfSignatureBlock,
  drawPdfWatermarkOnPage,
  finalizePdfPagesChrome,
  sanitizePdfFilenamePart,
} from './pdfTheme';
import { formatDateDisplay } from './vetLogic';
import {
  calculateWeightExtremes,
  calculateWeightStatistics,
  formatWeightRecordIdPDF,
  sortWeightRecords,
} from './weightLogic';

export interface GeneratedWeightPdfResult {
  blob: Blob;
  filename: string;
}

export async function generateWeightReportPdf(
  session: SessionInfo,
  records: WeightRecord[],
  closure?: ModuleClosureData,
  sortOrder: WeightExportSortOrder = 'pass'
): Promise<GeneratedWeightPdfResult> {
  const stats = calculateWeightStatistics(records);
  const extremes = calculateWeightExtremes(records, 5);
  const sortedRecords = sortWeightRecords(records, sortOrder);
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
    drawPdfWatermarkOnPage(doc, {
      pageNum,
      watermarkPng,
      watermarkedPages,
      pageWidth,
      pageHeight,
    });
  };

  // =========================================================================
  // ENCABEZADO Y DATOS DE LA JORNADA
  // =========================================================================
  drawWatermark(1);
  drawPdfMainHeader(doc, {
    headerPng,
    reportTitle: 'INFORME DE PESAJE CORPORAL',
    margin,
    pageWidth,
  });

  // Caja de datos del lote
  let cursorY = 42;
  doc.setFillColor(248, 250, 248);
  doc.setDrawColor(218, 224, 218);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, contentWidth, 23, 2, 2, 'FD');

  const speciesLabel = session.species === 'bufalino' ? 'Bufalino' : 'Bovino';
  const col1X = margin + 4;
  const col2X = margin + contentWidth * 0.52;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(65, 78, 72);
  doc.text('FINCA / HATO:', col1X, cursorY + 6);
  doc.text('LOTE / POTRERO:', col1X, cursorY + 12.5);
  doc.text('PROPIETARIO / ENC.:', col1X, cursorY + 19);

  doc.text('ESPECIE:', col2X, cursorY + 6);
  doc.text('FECHA:', col2X, cursorY + 12.5);
  doc.text('ORDEN DE LISTADO:', col2X, cursorY + 19);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(17, 24, 21);
  doc.text(session.farmName || '—', col1X + 38, cursorY + 6);
  doc.text(session.lotName || 'General', col1X + 38, cursorY + 12.5);
  doc.text(session.ownerName || 'No especificado', col1X + 38, cursorY + 19);

  doc.text(speciesLabel, col2X + 35, cursorY + 6);
  doc.text(formatDateDisplay(session.date), col2X + 35, cursorY + 12.5);
  doc.text(
    sortOrder === 'weight_desc'
      ? 'Mayor a menor peso'
      : sortOrder === 'chip_asc'
        ? 'Chip (Ascendente)'
        : 'Orden de pasada',
    col2X + 35,
    cursorY + 19
  );

  // =========================================================================
  // BLOQUE DE KPIs (5 INDICADORES EN 2 FILAS COMPACTAS)
  // =========================================================================
  cursorY += 28;
  const kpiGap = 3.5;
  const topW = (contentWidth - kpiGap * 2) / 3;
  const kpiH = 19;

  const drawKpiCard = (
    x: number,
    y: number,
    w: number,
    title: string,
    value: string,
    highlight = false
  ) => {
    doc.setFillColor(highlight ? 240 : 255, highlight ? 247 : 255, highlight ? 243 : 255);
    doc.setDrawColor(highlight ? 194 : 218, highlight ? 224 : 224, highlight ? 206 : 218);
    doc.roundedRect(x, y, w, kpiH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(highlight ? 20 : 65, highlight ? 108 : 78, highlight ? 67 : 72);
    doc.text(title, x + 3.5, y + 6);

    doc.setFontSize(13.5);
    doc.setTextColor(17, 24, 21);
    doc.text(value, x + 3.5, y + 14.5);
  };

  drawKpiCard(margin, cursorY, topW, 'CABEZAS PESADAS', `${stats.totalCabezas}`, true);
  drawKpiCard(
    margin + topW + kpiGap,
    cursorY,
    topW,
    'PESO TOTAL',
    `${stats.pesoTotalKg.toFixed(1)} kg`
  );
  drawKpiCard(
    margin + (topW + kpiGap) * 2,
    cursorY,
    topW,
    'PESO PROMEDIO',
    `${stats.pesoPromedioKg.toFixed(1)} kg`,
    true
  );

  cursorY += kpiH + 3.5;
  const halfW = (contentWidth - kpiGap) / 2;
  drawKpiCard(
    margin,
    cursorY,
    halfW,
    'PESO MÍNIMO',
    stats.totalCabezas > 0 ? `${stats.pesoMinKg.toFixed(1)} kg` : '—'
  );
  drawKpiCard(
    margin + halfW + kpiGap,
    cursorY,
    halfW,
    'PESO MÁXIMO',
    stats.totalCabezas > 0 ? `${stats.pesoMaxKg.toFixed(1)} kg` : '—'
  );

  cursorY += kpiH + 6;

  // =========================================================================
  // GRÁFICAS VECTORIALES DIRECTAS EN JSPDF (SEXO Y RANGOS DE PESO)
  // =========================================================================
  const chartBoxH = 44;
  const chartGap = 4;
  const chartW = (contentWidth - chartGap) / 2;

  // Gráfica 1: Promedio y Participación por Sexo
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, chartW, chartBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(20, 108, 67);
  doc.text('GRÁFICA 1 · PESO PROMEDIO POR SEXO', margin + 3.5, cursorY + 6);

  const hembraSummary = stats.resumenPorSexo.find((r) => r.sex === 'Hembra');
  const machoSummary = stats.resumenPorSexo.find((r) => r.sex === 'Macho');
  const maxAvgSexKg = Math.max(
    hembraSummary?.avgKg ?? 0,
    machoSummary?.avgKg ?? 0,
    1
  );
  const c1BarX = margin + 3.5;
  const c1BarMaxW = chartW - 7;

  const hY = cursorY + 12.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(20, 108, 67);
  doc.text(
    `Hembras (${hembraSummary?.count ?? 0}): Prom ${hembraSummary && hembraSummary.count > 0 ? `${hembraSummary.avgKg.toFixed(1)} kg` : '—'}`,
    c1BarX,
    hY
  );
  doc.setFillColor(240, 244, 241);
  doc.roundedRect(c1BarX, hY + 1.8, c1BarMaxW, 5.5, 1.1, 1.1, 'F');
  if (hembraSummary && hembraSummary.avgKg > 0) {
    doc.setFillColor(20, 108, 67);
    doc.roundedRect(
      c1BarX,
      hY + 1.8,
      Math.max(4, (hembraSummary.avgKg / maxAvgSexKg) * c1BarMaxW),
      5.5,
      1.1,
      1.1,
      'F'
    );
  }

  const mY = cursorY + 26;
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Machos (${machoSummary?.count ?? 0}): Prom ${machoSummary && machoSummary.count > 0 ? `${machoSummary.avgKg.toFixed(1)} kg` : '—'}`,
    c1BarX,
    mY
  );
  doc.setFillColor(240, 244, 241);
  doc.roundedRect(c1BarX, mY + 1.8, c1BarMaxW, 5.5, 1.1, 1.1, 'F');
  if (machoSummary && machoSummary.avgKg > 0) {
    doc.setFillColor(30, 41, 59);
    doc.roundedRect(
      c1BarX,
      mY + 1.8,
      Math.max(4, (machoSummary.avgKg / maxAvgSexKg) * c1BarMaxW),
      5.5,
      1.1,
      1.1,
      'F'
    );
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(85, 95, 90);
  doc.text(
    `Volumen: H ${(hembraSummary?.totalKg ?? 0).toFixed(0)} kg · M ${(machoSummary?.totalKg ?? 0).toFixed(0)} kg`,
    c1BarX,
    cursorY + chartBoxH - 3.8
  );

  // Gráfica 2: Distribución por Rangos de Peso
  const c2X = margin + chartW + chartGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.roundedRect(c2X, cursorY, chartW, chartBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(20, 108, 67);
  doc.text('GRÁFICA 2 · RANGOS DE PESO', c2X + 3.5, cursorY + 6);

  const maxRangeCount = Math.max(
    ...stats.distribucionPorRangos.map((b) => b.count),
    1
  );
  const rangeLabelW = 21;
  const rangeValueW = 16;
  const rangeBarX = c2X + 3.5 + rangeLabelW;
  const rangeBarMaxW = chartW - 7 - rangeLabelW - rangeValueW;
  let rangeY = cursorY + 12.5;
  const rangeColors: Array<[number, number, number]> = [
    [217, 119, 6],
    [15, 118, 110],
    [20, 108, 67],
    [30, 41, 59],
  ];

  stats.distribucionPorRangos.forEach((bucket, idx) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(45, 55, 50);
    doc.text(bucket.label, c2X + 3.5, rangeY + 3.2);

    doc.setFillColor(240, 244, 241);
    doc.roundedRect(rangeBarX, rangeY, rangeBarMaxW, 4.5, 1, 1, 'F');
    if (bucket.count > 0) {
      const [r, g, b] = rangeColors[idx] ?? [20, 108, 67];
      doc.setFillColor(r, g, b);
      doc.roundedRect(
        rangeBarX,
        rangeY,
        Math.max(2.5, (bucket.count / maxRangeCount) * rangeBarMaxW),
        4.5,
        1,
        1,
        'F'
      );
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(32, 42, 37);
    doc.text(
      `${bucket.count} (${bucket.pct.toFixed(0)}%)`,
      c2X + chartW - 3.5,
      rangeY + 3.2,
      { align: 'right' }
    );
    rangeY += 7.4;
  });

  cursorY += chartBoxH + 6;

  // =========================================================================
  // TABLA COMPARATIVA POR SEXO
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text('COMPARATIVA POR SEXO', margin, cursorY);
  cursorY += 2.5;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin, top: 14, bottom: 20 },
    head: [['Sexo', 'Cantidad', '%', 'Peso Total (kg)', 'Peso Promedio (kg)']],
    body: [
      ...stats.resumenPorSexo.map((row) => [
        row.sex,
        String(row.count),
        `${row.pct.toFixed(1)}%`,
        `${row.totalKg.toFixed(1)} kg`,
        row.count > 0 ? `${row.avgKg.toFixed(1)} kg` : '—',
      ]),
      [
        'TOTAL GENERAL',
        String(stats.totalCabezas),
        stats.totalCabezas > 0 ? '100.0%' : '0.0%',
        `${stats.pesoTotalKg.toFixed(1)} kg`,
        stats.totalCabezas > 0 ? `${stats.pesoPromedioKg.toFixed(1)} kg` : '—',
      ],
    ],
    styles: {
      fontSize: 8.5,
      cellPadding: 2.1,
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
      1: { halign: 'center', cellWidth: 26 },
      2: { halign: 'right', cellWidth: 22 },
      3: { halign: 'right', cellWidth: 38 },
      4: { halign: 'right', cellWidth: 40 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === stats.resumenPorSexo.length) {
        data.cell.styles.fillColor = [240, 247, 243];
        data.cell.styles.fontStyle = 'bold';
      }
    },
    willDrawPage: (data) => {
      drawWatermark(data.pageNumber);
    },
  });

  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  // =========================================================================
  // TABLA DE DISTRIBUCIÓN POR RANGOS DE PESO
  // =========================================================================
  if (cursorY > pageHeight - 48) {
    doc.addPage();
    drawWatermark(doc.getNumberOfPages());
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text('DISTRIBUCIÓN POR RANGOS DE PESO', margin, cursorY);
  cursorY += 2.5;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin, top: 14, bottom: 20 },
    head: [['Rango de Peso', 'Cantidad', '% del Lote']],
    body: stats.distribucionPorRangos.map((bucket) => [
      bucket.label,
      String(bucket.count),
      `${bucket.pct.toFixed(1)}%`,
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: 2.1,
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
      0: { fontStyle: 'bold' },
      1: { halign: 'center', cellWidth: 34 },
      2: { halign: 'right', cellWidth: 34 },
    },
    willDrawPage: (data) => {
      drawWatermark(data.pageNumber);
    },
  });

  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // =========================================================================
  // CABEZA Y COLA DE LOTE (TOP 5 PESADOS / MÁS LIVIANOS)
  // =========================================================================
  if (records.length > 0) {
    const extremesBoxH = 42;
    if (cursorY + extremesBoxH + 8 > pageHeight - 20) {
      doc.addPage();
      drawWatermark(doc.getNumberOfPages());
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(20, 108, 67);
    doc.text('CABEZA Y COLA DE LOTE (EXTREMOS DE PESO)', margin, cursorY);
    cursorY += 2.5;

    const exGap = 4;
    const exW = (contentWidth - exGap) / 2;

    // Cabeza de Lote (Top 5 pesados)
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(194, 224, 206);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, cursorY, exW, extremesBoxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(20, 108, 67);
    doc.text('CABEZA DE LOTE · MAYOR PESO', margin + 3.5, cursorY + 5.8);
    doc.setDrawColor(225, 238, 230);
    doc.line(margin + 3.5, cursorY + 8, margin + exW - 3.5, cursorY + 8);

    extremes.topHeavy.forEach((rec, idx) => {
      const ry = cursorY + 13.5 + idx * 5.8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(24, 30, 27);
      doc.text(`${idx + 1}. ${formatWeightRecordIdPDF(rec)}`, margin + 3.5, ry);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(85, 95, 90);
      doc.text(rec.sex, margin + exW * 0.56, ry);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(20, 108, 67);
      doc.text(`${rec.weightKg.toFixed(1)} kg`, margin + exW - 3.5, ry, {
        align: 'right',
      });
    });

    // Cola de Lote (Más livianos)
    const ex2X = margin + exW + exGap;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(246, 210, 185);
    doc.roundedRect(ex2X, cursorY, exW, extremesBoxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(180, 83, 9);
    doc.text('COLA DE LOTE · MENOR PESO', ex2X + 3.5, cursorY + 5.8);
    doc.setDrawColor(248, 229, 215);
    doc.line(ex2X + 3.5, cursorY + 8, ex2X + exW - 3.5, cursorY + 8);

    if (extremes.bottomLight.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.6);
      doc.setTextColor(110, 118, 113);
      doc.text('Todos los registros aparecen en cabeza de lote.', ex2X + 3.5, cursorY + 15);
    } else {
      extremes.bottomLight.forEach((rec, idx) => {
        const ry = cursorY + 13.5 + idx * 5.8;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(24, 30, 27);
        doc.text(`${idx + 1}. ${formatWeightRecordIdPDF(rec)}`, ex2X + 3.5, ry);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(85, 95, 90);
        doc.text(rec.sex, ex2X + exW * 0.56, ry);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(180, 83, 9);
        doc.text(`${rec.weightKg.toFixed(1)} kg`, ex2X + exW - 3.5, ry, {
          align: 'right',
        });
      });
    }

    cursorY += extremesBoxH + 7;
  }

  // =========================================================================
  // TABLA DETALLADA DE ANIMALES PESADOS
  // =========================================================================
  if (cursorY > pageHeight - 40) {
    doc.addPage();
    drawWatermark(doc.getNumberOfPages());
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text(`LISTADO DETALLADO DE ANIMALES (${sortedRecords.length})`, margin, cursorY);
  cursorY += 2.5;

  if (sortedRecords.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, top: 14, bottom: 20 },
      head: [['N°', 'Chip / Arete', 'Sexo', 'Peso (kg)', 'Observación']],
      body: sortedRecords.map((rec, idx) => [
        String(idx + 1),
        formatWeightRecordIdPDF(rec),
        rec.sex,
        `${rec.weightKg.toFixed(1)} kg`,
        rec.notes?.trim() ? rec.notes.trim() : '—',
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
        2: { halign: 'center', cellWidth: 24 },
        3: { halign: 'right', cellWidth: 26, fontStyle: 'bold' },
      },
      willDrawPage: (data) => {
        drawWatermark(data.pageNumber);
      },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(105, 112, 108);
    doc.text('No se registraron pesajes en esta jornada.', margin, cursorY + 4);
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

  // Firma al final y chrome uniforme en todas las páginas
  await drawPdfSignatureBlock(doc, {
    cursorY,
    pageWidth,
    pageHeight,
    onAddPageWatermark: drawWatermark,
  });

  finalizePdfPagesChrome(doc, {
    session,
    watermarkPng,
    watermarkedPages,
    margin,
    pageWidth,
    pageHeight,
  });

  const dateForFilename = formatDateDisplay(session.date).replace(/\//g, '-');
  const filename = `Pesaje_Corporal_${sanitizePdfFilenamePart(session.farmName)}_${dateForFilename}.pdf`;
  const blob = doc.output('blob');

  return { blob, filename };
}
