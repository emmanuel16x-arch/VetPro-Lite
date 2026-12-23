import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DOCTOR_INFO, SIGNATURE_BASE64 } from '../constants/doctorAssets';
import type { VetSessionState } from '../types/vet';
import { renderBarChartToDataUrl, renderPieChartToDataUrl } from './chartRenderer';
import { getProcessedLogos } from './logoProcessor';
import {
  LOW_CC_THRESHOLD,
  calculateSessionStatistics,
  formatAnimalIdPDF,
  formatDateDisplay,
  GESTATION_DAYS,
  sortAnimalsAscendingForReport,
} from './vetLogic';

export interface GeneratedPdfResult {
  blob: Blob;
  filename: string;
}

function sanitizeFilenamePart(text: string): string {
  return text
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Jornada';
}

export async function generateVeterinaryReportPdf(
  state: VetSessionState
): Promise<GeneratedPdfResult> {
  const { session, animals, treatments, recommendations } = state;
  const stats = calculateSessionStatistics(animals, session.species);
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

  const drawPageWatermarkAndChrome = (pageNum: number) => {
    if (watermarkedPages.has(pageNum)) return;
    watermarkedPages.add(pageNum);

    const wmSize = 118;
    const wmX = (pageWidth - wmSize) / 2;
    const wmY = (pageHeight - wmSize) / 2;
    doc.addImage(watermarkPng, 'PNG', wmX, wmY, wmSize, wmSize);

    // Guiño discreto en esquina superior derecha de cada página adicional
    if (pageNum > 1) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(120, 125, 122);
      doc.text(DOCTOR_INFO.systemStamp, pageWidth - margin, 10, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(
        `${session.farmName} · ${formatDateDisplay(session.date)} · Pág. ${pageNum}`,
        margin,
        10
      );
    }
  };

  // =========================================================================
  // PÁGINA 1 — RESUMEN EJECUTIVO Y GRÁFICAS (Para el propietario)
  // =========================================================================
  drawPageWatermarkAndChrome(1);

  // 1. Membrete Editorial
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

  // Sello discreto en esquina superior derecha
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(115, 125, 120);
  doc.text(DOCTOR_INFO.systemStamp, pageWidth - margin, 15, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(20, 108, 67);
  doc.text('INFORME DE DIAGNÓSTICO REPRODUCTIVO', pageWidth - margin, 22.5, {
    align: 'right',
  });

  // Línea separadora bajo membrete
  doc.setDrawColor(20, 108, 67);
  doc.setLineWidth(0.5);
  doc.line(margin, 38, pageWidth - margin, 38);

  // 2. Caja de Datos de la Jornada
  let cursorY = 42;
  doc.setFillColor(248, 250, 248);
  doc.setDrawColor(218, 224, 218);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, contentWidth, 23, 2, 2, 'FD');

  const speciesLabel =
    session.species === 'bufalino'
      ? `Bufalino (${GESTATION_DAYS.bufalino} días)`
      : `Bovino (${GESTATION_DAYS.bovino} días)`;

  const col1X = margin + 4;
  const col2X = margin + contentWidth * 0.52;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(65, 78, 72);
  doc.text('FINCA / HATO:', col1X, cursorY + 6);
  doc.text('PROPIETARIO / ENC.:', col1X, cursorY + 12.5);
  doc.text('LOTE / POTRERO:', col1X, cursorY + 19);

  doc.text('ESPECIE:', col2X, cursorY + 6);
  doc.text('FECHA DE JORNADA:', col2X, cursorY + 12.5);
  doc.text('TOTAL EVALUADO:', col2X, cursorY + 19);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(17, 24, 21);
  doc.text(session.farmName || '—', col1X + 34, cursorY + 6);
  doc.text(session.ownerName || 'No especificado', col1X + 34, cursorY + 12.5);
  doc.text(session.lotName || 'General', col1X + 34, cursorY + 19);

  doc.text(speciesLabel, col2X + 35, cursorY + 6);
  doc.text(formatDateDisplay(session.date), col2X + 35, cursorY + 12.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`${stats.total} ${stats.total === 1 ? 'animal' : 'animales'}`, col2X + 35, cursorY + 19);

  // 3. Frase Resumen Ejecutiva
  cursorY += 27;
  doc.setFillColor(240, 247, 243);
  doc.setDrawColor(194, 224, 206);
  doc.roundedRect(margin, cursorY, contentWidth, 16, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(20, 48, 34);
  const summaryLines = doc.splitTextToSize(stats.executiveSummaryText, contentWidth - 8);
  doc.text(summaryLines, margin + 4, cursorY + 5.8);

  // 4. Tarjetas de Estadísticas y Desgloses
  cursorY += 20;
  const cardGap = 4;
  const cardW = (contentWidth - cardGap * 2) / 3;
  const cardH = 60;

  // Tarjeta 1: Resumen General y Condición Corporal
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.roundedRect(margin, cursorY, cardW, cardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(17, 24, 21);
  doc.text('RESUMEN GENERAL Y CC', margin + 3.5, cursorY + 6);
  doc.setDrawColor(235, 238, 235);
  doc.line(margin + 3.5, cursorY + 8.5, margin + cardW - 3.5, cursorY + 8.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${stats.total}`, margin + 3.5, cursorY + 15.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(75, 85, 80);
  doc.text('Animales evaluados', margin + 15, cursorY + 15.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(17, 24, 21);
  doc.text(`CC Prom. Lote: ${stats.avgCCAll.toFixed(1)}`, margin + 3.5, cursorY + 23.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(20, 108, 67);
  doc.text(`• CC Preñadas: ${stats.pregnantCount > 0 ? stats.avgCCPregnant.toFixed(1) : '—'}`, margin + 3.5, cursorY + 30.2);
  doc.setTextColor(194, 65, 12);
  doc.text(`• CC Vacías: ${stats.emptyCount > 0 ? stats.avgCCEmpty.toFixed(1) : '—'}`, margin + 3.5, cursorY + 36.2);
  doc.setTextColor(15, 118, 110);
  doc.text(
    `• Ciclicidad Vacías: ${stats.emptyCount > 0 ? stats.cyclingEmptyPct.toFixed(1) + '%' : '—'}`,
    margin + 3.5,
    cursorY + 42.2
  );
  doc.setTextColor(180, 83, 9);
  doc.text(
    `• Baja CC (<= ${LOW_CC_THRESHOLD.toFixed(1)}): ${stats.lowCCCount} (${stats.lowCCPct.toFixed(1)}%)`,
    margin + 3.5,
    cursorY + 48.2
  );
  doc.setTextColor(75, 85, 80);
  doc.text(`• Prom. Gest.: ${stats.pregnantCount > 0 ? stats.avgGestationMonths.toFixed(1) + ' m' : '—'}`, margin + 3.5, cursorY + 54.2);

  // Tarjeta 2: Desglose de Preñadas por Mes
  const card2X = margin + cardW + cardGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(194, 224, 206);
  doc.roundedRect(card2X, cursorY, cardW, cardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(20, 108, 67);
  doc.text(`PREÑADAS: ${stats.pregnantCount} (${stats.pregnantPct.toFixed(1)}%)`, card2X + 3.5, cursorY + 6);
  doc.setDrawColor(225, 238, 230);
  doc.line(card2X + 3.5, cursorY + 8.5, card2X + cardW - 3.5, cursorY + 8.5);

  doc.setFontSize(8);
  const monthsData = stats.pregnantByMonth;
  const halfIdx = Math.ceil(monthsData.length / 2);
  monthsData.forEach((item, idx) => {
    const isRight = idx >= halfIdx;
    const row = isRight ? idx - halfIdx : idx;
    const ix = isRight ? card2X + cardW * 0.52 : card2X + 3.5;
    const iy = cursorY + 14.5 + row * 6.4;

    doc.setFont('helvetica', item.count > 0 ? 'bold' : 'normal');
    doc.setTextColor(item.count > 0 ? 17 : 135, item.count > 0 ? 24 : 142, item.count > 0 ? 21 : 138);
    doc.text(`${item.label}:`, ix, iy);
    doc.text(`${item.count}`, ix + 15, iy);
  });

  // Tarjeta 3: Desglose de Vacías por Estructura
  const card3X = margin + (cardW + cardGap) * 2;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(246, 210, 185);
  doc.roundedRect(card3X, cursorY, cardW, cardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(194, 65, 12);
  doc.text(`VACÍAS: ${stats.emptyCount} (${stats.emptyPct.toFixed(1)}%)`, card3X + 3.5, cursorY + 6);
  doc.setDrawColor(248, 229, 215);
  doc.line(card3X + 3.5, cursorY + 8.5, card3X + cardW - 3.5, cursorY + 8.5);

  stats.emptyByStructure.forEach((item, idx) => {
    const iy = cursorY + 16 + idx * 9.5;
    doc.setFont('helvetica', item.count > 0 ? 'bold' : 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(item.count > 0 ? 17 : 130, item.count > 0 ? 24 : 135, item.count > 0 ? 21 : 132);
    doc.text(item.structure, card3X + 4, iy);
    doc.text(
      `${item.count} (${item.pctOfEmpty.toFixed(1)}%)`,
      card3X + cardW - 4,
      iy,
      { align: 'right' }
    );
  });

  // 5. Gráficas Reproductivas (2 Pie Charts + Distribución de Gestación por Mes)
  cursorY += cardH + 6;
  const chart1Url = renderPieChartToDataUrl(
    'Distribución General (Preñadas vs. Vacías)',
    [
      { label: 'Preñadas', value: stats.pregnantCount, color: '#146C43' },
      { label: 'Vacías', value: stats.emptyCount, color: '#D9531E' },
    ]
  );

  const chart2Url = renderPieChartToDataUrl(
    'Clasificación de Animales Vacíos',
    [
      {
        label: 'CL (Cuerpo Lúteo)',
        value: stats.emptyByStructure.find((s) => s.structure === 'CL')?.count ?? 0,
        color: '#0F766E',
      },
      {
        label: 'F10 (Folículo ≥10mm)',
        value: stats.emptyByStructure.find((s) => s.structure === 'F10')?.count ?? 0,
        color: '#2563EB',
      },
      {
        label: 'F5 (Folículo ~5mm)',
        value: stats.emptyByStructure.find((s) => s.structure === 'F5')?.count ?? 0,
        color: '#D97706',
      },
      {
        label: 'Quiste Ovárico',
        value: stats.emptyByStructure.find((s) => s.structure === 'Quiste')?.count ?? 0,
        color: '#DC2626',
      },
    ],
    'Sin animales vacíos'
  );

  const chartW = (contentWidth - 4) / 2;
  const chartH = chartW * (410 / 760);

  if (chart1Url) {
    doc.addImage(chart1Url, 'PNG', margin, cursorY, chartW, chartH);
  }
  if (chart2Url) {
    doc.addImage(chart2Url, 'PNG', margin + chartW + 4, cursorY, chartW, chartH);
  }

  const barChartUrl = renderBarChartToDataUrl(
    'Distribución de Preñadas por Mes de Gestación',
    stats.pregnantByMonth.map((m) => ({ label: m.label, value: m.count }))
  );
  const barY = cursorY + chartH + 4;
  const barH = Math.min(52, contentWidth * (340 / 1200));
  if (barChartUrl) {
    doc.addImage(barChartUrl, 'PNG', margin, barY, contentWidth, barH);
  }

  // =========================================================================
  // PÁGINA 2 EN ADELANTE — REVISIÓN DETALLADA Y PLAN DE ACCIÓN
  // =========================================================================
  doc.addPage();
  drawPageWatermarkAndChrome(2);

  let page2Y = 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(17, 24, 21);
  doc.text('REVISIÓN DETALLADA DE ANIMALES Y PLAN DE ACCIÓN', margin, page2Y);
  doc.setDrawColor(20, 108, 67);
  doc.setLineWidth(0.4);
  doc.line(margin, page2Y + 2.5, pageWidth - margin, page2Y + 2.5);
  page2Y += 8;

  const pregnantSorted = sortAnimalsAscendingForReport(
    animals.filter((a) => a.status === 'prenada')
  );
  const emptySorted = sortAnimalsAscendingForReport(
    animals.filter((a) => a.status === 'vacia')
  );

  // Listado 1: ANIMALES PREÑADOS
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 108, 67);
  doc.text(`1. ANIMALES PREÑADOS (${pregnantSorted.length})`, margin, page2Y);
  page2Y += 2.5;

  if (pregnantSorted.length > 0) {
    autoTable(doc, {
      startY: page2Y,
      margin: { left: margin, right: margin, top: 15, bottom: 16 },
      head: [['N°', 'Identificación', 'Gestación', 'FPP', 'CC', 'Observaciones']],
      body: pregnantSorted.map((animal, index) => [
        String(index + 1),
        formatAnimalIdPDF(animal.idType, animal.idValue),
        `${animal.gestationMonths} m`,
        formatDateDisplay(animal.fpp),
        animal.cc.toFixed(1),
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
        0: { halign: 'center', cellWidth: 11 },
        1: { fontStyle: 'bold', cellWidth: 34 },
        2: { halign: 'center', cellWidth: 22 },
        3: { halign: 'center', cellWidth: 26 },
        4: { halign: 'center', cellWidth: 14 },
      },
      willDrawPage: (data) => {
        drawPageWatermarkAndChrome(data.pageNumber);
      },
    });
    page2Y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(105, 112, 108);
    doc.text('No se registraron animales preñados en esta jornada.', margin, page2Y + 4);
    page2Y += 11;
  }

  // Ligera separación visual y Listado 2: ANIMALES VACÍOS
  if (page2Y > pageHeight - 38) {
    doc.addPage();
    drawPageWatermarkAndChrome(doc.getNumberOfPages());
    page2Y = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(194, 65, 12);
  doc.text(`2. ANIMALES VACÍOS (${emptySorted.length})`, margin, page2Y);
  page2Y += 2.5;

  if (emptySorted.length > 0) {
    autoTable(doc, {
      startY: page2Y,
      margin: { left: margin, right: margin, top: 15, bottom: 16 },
      head: [['N°', 'Identificación', 'Estructura', 'Ovario', 'CC', 'Observaciones']],
      body: emptySorted.map((animal, index) => [
        String(index + 1),
        formatAnimalIdPDF(animal.idType, animal.idValue),
        animal.structure || '—',
        animal.ovary || '—',
        animal.cc.toFixed(1),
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
        fillColor: [194, 65, 12],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [253, 249, 246],
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        1: { fontStyle: 'bold', cellWidth: 34 },
        2: { halign: 'center', cellWidth: 24 },
        3: { halign: 'center', cellWidth: 20 },
        4: { halign: 'center', cellWidth: 14 },
      },
      willDrawPage: (data) => {
        drawPageWatermarkAndChrome(data.pageNumber);
      },
    });
    page2Y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(105, 112, 108);
    doc.text('No se registraron animales vacíos en esta jornada.', margin, page2Y + 4);
    page2Y += 11;
  }

  // 3. Listado Destacado: ANIMALES CON BAJA CONDICIÓN CORPORAL
  if (page2Y > pageHeight - 40) {
    doc.addPage();
    drawPageWatermarkAndChrome(doc.getNumberOfPages());
    page2Y = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(180, 83, 9);
  doc.text(
    `3. ANIMALES CON BAJA CONDICIÓN CORPORAL (CC <= ${LOW_CC_THRESHOLD.toFixed(1)}) (${stats.lowCCCount})`,
    margin,
    page2Y
  );
  page2Y += 2.5;

  if (stats.lowCCAnimals.length > 0) {
    autoTable(doc, {
      startY: page2Y,
      margin: { left: margin, right: margin, top: 15, bottom: 16 },
      head: [['N°', 'Identificación', 'Estado Reproductivo', 'CC', 'Observaciones']],
      body: stats.lowCCAnimals.map((animal, index) => [
        String(index + 1),
        formatAnimalIdPDF(animal.idType, animal.idValue),
        animal.status === 'prenada'
          ? `Preñada (${animal.gestationMonths} m)`
          : `Vacía (${animal.structure} · ${animal.ovary})`,
        animal.cc.toFixed(1),
        animal.note || '—',
      ]),
      styles: {
        fontSize: 8.5,
        cellPadding: 2.2,
        textColor: [24, 30, 27],
        lineColor: [238, 224, 200],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [180, 83, 9],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [255, 251, 235],
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        1: { fontStyle: 'bold', cellWidth: 34 },
        2: { cellWidth: 46 },
        3: { halign: 'center', cellWidth: 14, fontStyle: 'bold' },
      },
      willDrawPage: (data) => {
        drawPageWatermarkAndChrome(data.pageNumber);
      },
    });
    page2Y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(105, 112, 108);
    doc.text(
      `No se registraron animales con condición corporal <= ${LOW_CC_THRESHOLD.toFixed(1)} en esta jornada.`,
      margin,
      page2Y + 4
    );
    page2Y += 11;
  }

  let nextSectionNumber = 4;

  // 4. Sección de Tratamientos Aplicados (solo si se agregaron)
  if (treatments.length > 0) {
    if (page2Y > pageHeight - 40) {
      doc.addPage();
      drawPageWatermarkAndChrome(doc.getNumberOfPages());
      page2Y = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(17, 24, 21);
    doc.text(`${nextSectionNumber}. TRATAMIENTOS APLICADOS`, margin, page2Y);
    nextSectionNumber += 1;
    page2Y += 2.5;

    autoTable(doc, {
      startY: page2Y,
      margin: { left: margin, right: margin, top: 15, bottom: 16 },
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
        drawPageWatermarkAndChrome(data.pageNumber);
      },
    });
    page2Y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }

  // 5. Sección de Recomendaciones Técnicas (solo si se agregaron)
  if (recommendations.length > 0) {
    if (page2Y > pageHeight - 36) {
      doc.addPage();
      drawPageWatermarkAndChrome(doc.getNumberOfPages());
      page2Y = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(17, 24, 21);
    doc.text(`${nextSectionNumber}. RECOMENDACIONES TÉCNICAS`, margin, page2Y);
    page2Y += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(32, 42, 37);

    for (const rec of recommendations) {
      const wrapped = doc.splitTextToSize(`•  ${rec}`, contentWidth - 4);
      const blockHeight = wrapped.length * 4.5 + 1.5;
      if (page2Y + blockHeight > pageHeight - 38) {
        doc.addPage();
        drawPageWatermarkAndChrome(doc.getNumberOfPages());
        page2Y = 18;
      }
      doc.text(wrapped, margin + 2, page2Y);
      page2Y += blockHeight;
    }
    page2Y += 6;
  }

  // 6. Sección de Observaciones Generales del Lote (solo si se ingresó texto)
  const cleanGeneralNotes = (state.generalNotes ?? '').trim();
  if (cleanGeneralNotes) {
    if (page2Y > pageHeight - 36) {
      doc.addPage();
      drawPageWatermarkAndChrome(doc.getNumberOfPages());
      page2Y = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(17, 24, 21);
    doc.text(`${nextSectionNumber}. OBSERVACIONES GENERALES DEL LOTE`, margin, page2Y);
    page2Y += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(32, 42, 37);

    const wrappedNotes = doc.splitTextToSize(cleanGeneralNotes, contentWidth - 4);
    for (const line of wrappedNotes) {
      if (page2Y + 5 > pageHeight - 38) {
        doc.addPage();
        drawPageWatermarkAndChrome(doc.getNumberOfPages());
        page2Y = 18;
      }
      doc.text(line, margin + 2, page2Y);
      page2Y += 4.6;
    }
    page2Y += 6;
  }

  // 7. Bloque de Cierre y Firma (con espacio reservado para SIGNATURE_BASE64)
  if (page2Y > pageHeight - 46) {
    doc.addPage();
    drawPageWatermarkAndChrome(doc.getNumberOfPages());
    page2Y = 24;
  } else {
    page2Y = Math.max(page2Y + 8, pageHeight - 48);
  }

  const sigCenterX = pageWidth / 2;

  if (SIGNATURE_BASE64 && SIGNATURE_BASE64.trim().length > 0) {
    doc.addImage(SIGNATURE_BASE64, 'PNG', sigCenterX - 24, page2Y - 16, 48, 15);
  }

  doc.setDrawColor(45, 58, 52);
  doc.setLineWidth(0.4);
  doc.line(sigCenterX - 36, page2Y, sigCenterX + 36, page2Y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(17, 24, 21);
  doc.text(DOCTOR_INFO.fullName, sigCenterX, page2Y + 5.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(65, 78, 72);
  doc.text(DOCTOR_INFO.title, sigCenterX, page2Y + 9.5, { align: 'center' });
  doc.text(DOCTOR_INFO.credentials, sigCenterX, page2Y + 13.8, { align: 'center' });
  doc.text(`Tel / WhatsApp: ${DOCTOR_INFO.phone}`, sigCenterX, page2Y + 18.1, {
    align: 'center',
  });

  const dateForFilename = formatDateDisplay(session.date).replace(/\//g, '-');
  const filename = `VetPro_Lite_${sanitizeFilenamePart(session.farmName)}_${dateForFilename}.pdf`;
  const blob = doc.output('blob');

  return { blob, filename };
}
