import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DOCTOR_INFO, SIGNATURE_BASE64 } from '../constants/doctorAssets';
import type {
  MilkEntry,
  MilkExportSortOrder,
} from '../types/milk';
import type { ModuleClosureData, SessionInfo } from '../types/vet';
import { getProcessedLogos } from './logoProcessor';
import {
  calculateMilkStatistics,
  consolidateMilkRecords,
  formatMilkIdPDF,
  sortConsolidatedMilkRows,
} from './milkLogic';
import { formatDateDisplay } from './vetLogic';

export interface GeneratedMilkPdfResult {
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

export async function generateMilkReportPdf(
  session: SessionInfo,
  entries: MilkEntry[],
  closure?: ModuleClosureData,
  sortOrder: MilkExportSortOrder = 'pass'
): Promise<GeneratedMilkPdfResult> {
  const consolidated = consolidateMilkRecords(entries);
  const stats = calculateMilkStatistics(consolidated);
  const sortedRows = sortConsolidatedMilkRows(consolidated, sortOrder);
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
  // ENCABEZADO Y DATOS DE LA JORNADA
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
  doc.text('INFORME DE PESAJE DE LECHE', pageWidth - margin, 22.5, {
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
  const animalGroupTitle =
    session.species === 'bufalino' ? 'BUFALAS ORDENADAS' : 'VACAS ORDENADAS';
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
    sortOrder === 'total_desc' ? 'Mayor a menor prod.' : 'Orden de registro',
    col2X + 35,
    cursorY + 19
  );

  // =========================================================================
  // BLOQUE DE KPIs EJECUTIVOS (6 TARJETAS EN 2 FILAS)
  // =========================================================================
  cursorY += 28;
  const kpiGap = 3.5;
  const kpiW = (contentWidth - kpiGap * 2) / 3;
  const kpiH = 19;

  const drawKpiCard = (
    x: number,
    y: number,
    w: number,
    title: string,
    value: string,
    subtext: string,
    highlight = false
  ) => {
    doc.setFillColor(highlight ? 240 : 255, highlight ? 247 : 255, highlight ? 243 : 255);
    doc.setDrawColor(highlight ? 194 : 218, highlight ? 224 : 224, highlight ? 206 : 218);
    doc.roundedRect(x, y, w, kpiH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(highlight ? 20 : 65, highlight ? 108 : 78, highlight ? 67 : 72);
    doc.text(title, x + 3.2, y + 5.2);

    doc.setFontSize(12.2);
    doc.setTextColor(17, 24, 21);
    doc.text(value, x + 3.2, y + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(92, 102, 97);
    doc.text(subtext, x + 3.2, y + 16.6);
  };

  drawKpiCard(
    margin,
    cursorY,
    kpiW,
    animalGroupTitle,
    `${stats.totalAnimals}`,
    `AM+PM: ${stats.animalsWithBothShifts} | Solo AM: ${stats.animalsOnlyAm} | Solo PM: ${stats.animalsOnlyPm}`,
    true
  );
  drawKpiCard(
    margin + kpiW + kpiGap,
    cursorY,
    kpiW,
    'PRODUCCIÓN TOTAL DÍA',
    `${stats.totalMilkKg.toFixed(1)} kg`,
    `Suma consolidada AM + PM`,
    true
  );
  drawKpiCard(
    margin + (kpiW + kpiGap) * 2,
    cursorY,
    kpiW,
    'PROMEDIO TOTAL DIARIO',
    `${stats.avgTotalKg.toFixed(1)} kg/animal`,
    `Sobre ${stats.totalAnimals} ${stats.totalAnimals === 1 ? 'animal' : 'animales'}`
  );

  cursorY += kpiH + 3.5;
  drawKpiCard(
    margin,
    cursorY,
    kpiW,
    'TURNO AM (MAÑANA)',
    `${stats.totalAmKg.toFixed(1)} kg`,
    `Promedio AM: ${stats.avgAmKg.toFixed(1)} kg`
  );
  drawKpiCard(
    margin + kpiW + kpiGap,
    cursorY,
    kpiW,
    'TURNO PM (TARDE)',
    `${stats.totalPmKg.toFixed(1)} kg`,
    `Promedio PM: ${stats.avgPmKg.toFixed(1)} kg`
  );
  drawKpiCard(
    margin + (kpiW + kpiGap) * 2,
    cursorY,
    kpiW,
    'MÁXIMA / MÍNIMA DIARIA',
    stats.totalAnimals > 0
      ? `${stats.maxTotalKg.toFixed(1)} / ${stats.minTotalKg.toFixed(1)} kg`
      : '—',
    'Mayor y menor producción total'
  );

  cursorY += kpiH + 7;

  // =========================================================================
  // GRÁFICAS VECTORIALES DIRECTAS EN JSPDF (SIN CANVAS EXTERNO)
  // =========================================================================
  const chartBoxH = 49;
  const chartGap = 4;
  const chartW = (contentWidth - chartGap) / 2;

  // Gráfica 1: Comparativa AM vs. PM
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, chartW, chartBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 108, 67);
  doc.text('GRÁFICA 1 · COMPARATIVA AM VS. PM', margin + 3.5, cursorY + 6);

  const c1BarMaxW = chartW - 28;
  const maxShiftKg = Math.max(stats.totalAmKg, stats.totalPmKg, 1);

  // Barra AM
  const amY = cursorY + 13;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(32, 42, 37);
  doc.text(`AM (Mañana): ${stats.totalAmKg.toFixed(1)} kg  |  Prom: ${stats.avgAmKg.toFixed(1)} kg`, margin + 3.5, amY);
  doc.setFillColor(240, 244, 241);
  doc.roundedRect(margin + 3.5, amY + 2, chartW - 7, 6.5, 1.2, 1.2, 'F');
  if (stats.totalAmKg > 0) {
    const amFillW = Math.max(4, ((stats.totalAmKg / maxShiftKg) * (chartW - 7)));
    doc.setFillColor(20, 108, 67);
    doc.roundedRect(margin + 3.5, amY + 2, amFillW, 6.5, 1.2, 1.2, 'F');
  }

  // Barra PM
  const pmY = cursorY + 29;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(32, 42, 37);
  doc.text(`PM (Tarde): ${stats.totalPmKg.toFixed(1)} kg  |  Prom: ${stats.avgPmKg.toFixed(1)} kg`, margin + 3.5, pmY);
  doc.setFillColor(240, 244, 241);
  doc.roundedRect(margin + 3.5, pmY + 2, chartW - 7, 6.5, 1.2, 1.2, 'F');
  if (stats.totalPmKg > 0) {
    const pmFillW = Math.max(4, ((stats.totalPmKg / maxShiftKg) * (chartW - 7)));
    doc.setFillColor(30, 64, 175);
    doc.roundedRect(margin + 3.5, pmY + 2, pmFillW, 6.5, 1.2, 1.2, 'F');
  }

  const amPct = stats.totalMilkKg > 0 ? (stats.totalAmKg / stats.totalMilkKg) * 100 : 0;
  const pmPct = stats.totalMilkKg > 0 ? (stats.totalPmKg / stats.totalMilkKg) * 100 : 0;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(85, 95, 90);
  doc.text(
    `Participación del día: AM ${amPct.toFixed(1)}% · PM ${pmPct.toFixed(1)}%`,
    margin + 3.5,
    cursorY + chartBoxH - 4
  );

  // Gráfica 2: Top 5 Productoras del Día
  const c2X = margin + chartW + chartGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.roundedRect(c2X, cursorY, chartW, chartBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 108, 67);
  doc.text('GRÁFICA 2 · TOP 5 PRODUCTORAS (TOTAL KG)', c2X + 3.5, cursorY + 6);

  const top5 = [...consolidated]
    .sort((a, b) => b.totalKg - a.totalKg)
    .slice(0, 5);

  if (top5.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(110, 118, 113);
    doc.text('Sin registros disponibles para graficar.', c2X + 3.5, cursorY + 22);
  } else {
    const maxTopKg = Math.max(top5[0].totalKg, 1);
    const labelColW = 24;
    const valueColW = 14;
    const trackW = Math.max(20, chartW - 7 - labelColW - valueColW);
    let barY = cursorY + 11.5;

    top5.forEach((row, idx) => {
      const idStr = formatMilkIdPDF(row).slice(0, 11);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(24, 30, 27);
      doc.text(`${idx + 1}. ${idStr}`, c2X + 3.5, barY + 3.3);

      doc.setFillColor(240, 244, 241);
      doc.roundedRect(c2X + 3.5 + labelColW, barY, trackW, 4.3, 1, 1, 'F');

      const fillW = Math.max(3, (row.totalKg / maxTopKg) * trackW);
      doc.setFillColor(idx === 0 ? 20 : 45, idx === 0 ? 108 : 138, idx === 0 ? 67 : 92);
      doc.roundedRect(c2X + 3.5 + labelColW, barY, fillW, 4.3, 1, 1, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(17, 24, 21);
      doc.text(`${row.totalKg.toFixed(1)} kg`, c2X + chartW - 3.5, barY + 3.3, {
        align: 'right',
      });

      barY += 7.1;
    });
  }

  void c1BarMaxW;
  cursorY += chartBoxH + 8;

  // =========================================================================
  // TABLA CONSOLIDADA DETALLADA POR CHIP / ANIMAL
  // =========================================================================
  if (cursorY > pageHeight - 40) {
    doc.addPage();
    drawWatermark(doc.getNumberOfPages());
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text(`TABLA CONSOLIDADA DE PRODUCCIÓN (${sortedRows.length})`, margin, cursorY);
  cursorY += 2.5;

  if (sortedRows.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, top: 14, bottom: 20 },
      head: [['N°', 'Chip / Arete', 'AM (kg)', 'PM (kg)', 'Total (kg)', 'Observación']],
      body: sortedRows.map((row, idx) => [
        String(idx + 1),
        formatMilkIdPDF(row),
        row.amKg !== null ? row.amKg.toFixed(1) : '—',
        row.pmKg !== null ? row.pmKg.toFixed(1) : '—',
        row.totalKg.toFixed(1),
        row.notes?.trim() ? row.notes.trim() : '—',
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
        2: { halign: 'right', cellWidth: 21 },
        3: { halign: 'right', cellWidth: 21 },
        4: { halign: 'right', cellWidth: 23, fontStyle: 'bold' },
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
    doc.text('No se registraron pesajes de leche en esta jornada.', margin, cursorY + 4);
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

  // Pie de página en todas las páginas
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
  const filename = `Pesaje_Leche_${sanitizeFilenamePart(session.farmName)}_${dateForFilename}.pdf`;
  const blob = doc.output('blob');

  return { blob, filename };
}
