import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  MilkEntry,
  MilkExportSortOrder,
} from '../types/milk';
import type { ModuleClosureData, SessionInfo } from '../types/vet';
import { getProcessedLogos } from './logoProcessor';
import {
  calculateMilkAlerts,
  calculateMilkStatistics,
  consolidateMilkRecords,
  formatMilkIdPDF,
  sortConsolidatedMilkRows,
} from './milkLogic';
import {
  drawPdfMainHeader,
  drawPdfSignatureBlock,
  drawPdfWatermarkOnPage,
  finalizePdfPagesChrome,
  sanitizePdfFilenamePart,
} from './pdfTheme';
import { formatDateDisplay } from './vetLogic';

export interface GeneratedMilkPdfResult {
  blob: Blob;
  filename: string;
}

export async function generateMilkReportPdf(
  session: SessionInfo,
  entries: MilkEntry[],
  closure?: ModuleClosureData,
  sortOrder: MilkExportSortOrder = 'pass'
): Promise<GeneratedMilkPdfResult> {
  const consolidated = consolidateMilkRecords(entries);
  const stats = calculateMilkStatistics(consolidated);
  const alerts = calculateMilkAlerts(consolidated, stats);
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
    reportTitle: 'INFORME DE PESAJE DE LECHE',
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
    sortOrder === 'total_desc'
      ? 'Mayor a menor prod.'
      : sortOrder === 'chip_asc'
        ? 'Chip (Ascendente)'
        : 'Orden de registro',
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
  cursorY += chartBoxH + 6;

  // =========================================================================
  // ALERTAS DE PRODUCCIÓN Y TURNOS INCOMPLETOS
  // =========================================================================
  if (stats.totalAnimals > 0) {
    const alertBoxH = 38;
    const alertGap = 4;
    const alertW = (contentWidth - alertGap) / 2;

    // Izquierda: Turnos incompletos (Solo AM / Solo PM)
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(246, 210, 185);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, cursorY, alertW, alertBoxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(180, 83, 9);
    doc.text(
      `TURNOS INCOMPLETOS (${alerts.missingShiftRows.length})`,
      margin + 3.5,
      cursorY + 5.8
    );
    doc.setDrawColor(248, 229, 215);
    doc.line(margin + 3.5, cursorY + 8, margin + alertW - 3.5, cursorY + 8);

    if (alerts.missingShiftRows.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(20, 108, 67);
      doc.text(
        'Sin faltantes: todo el lote tiene ambos turnos (AM+PM).',
        margin + 3.5,
        cursorY + 15
      );
    } else {
      const shownMissing = alerts.missingShiftRows.slice(0, 4);
      shownMissing.forEach((row, idx) => {
        const ry = cursorY + 13 + idx * 5.3;
        const missingTag = row.amKg === null ? 'Solo PM' : 'Solo AM';
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(24, 30, 27);
        doc.text(formatMilkIdPDF(row).slice(0, 14), margin + 3.5, ry);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(180, 83, 9);
        doc.text(missingTag, margin + alertW * 0.56, ry);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(32, 42, 37);
        doc.text(`${row.totalKg.toFixed(1)} kg`, margin + alertW - 3.5, ry, {
          align: 'right',
        });
      });
      if (alerts.missingShiftRows.length > 4) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(110, 118, 113);
        doc.text(
          `+ ${alerts.missingShiftRows.length - 4} más con un solo turno en la tabla`,
          margin + 3.5,
          cursorY + alertBoxH - 3
        );
      }
    }

    // Derecha: Baja producción relativa (< 60% promedio del lote)
    const a2X = margin + alertW + alertGap;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(218, 224, 218);
    doc.roundedRect(a2X, cursorY, alertW, alertBoxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(
      `BAJA PRODUCCIÓN (< ${alerts.lowThresholdKg.toFixed(1)} KG)`,
      a2X + 3.5,
      cursorY + 5.8
    );
    doc.setDrawColor(235, 238, 235);
    doc.line(a2X + 3.5, cursorY + 8, a2X + alertW - 3.5, cursorY + 8);

    if (alerts.lowProductionRows.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(20, 108, 67);
      doc.text(
        'Producción homogénea: ningún animal bajo el umbral.',
        a2X + 3.5,
        cursorY + 15
      );
    } else {
      const shownLow = alerts.lowProductionRows.slice(0, 4);
      shownLow.forEach((row, idx) => {
        const ry = cursorY + 13 + idx * 5.3;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(24, 30, 27);
        doc.text(formatMilkIdPDF(row).slice(0, 14), a2X + 3.5, ry);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 108, 104);
        doc.text(
          row.amKg !== null && row.pmKg !== null ? 'AM+PM' : '1 turno',
          a2X + alertW * 0.54,
          ry
        );

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(180, 83, 9);
        doc.text(`${row.totalKg.toFixed(1)} kg`, a2X + alertW - 3.5, ry, {
          align: 'right',
        });
      });
      if (alerts.lowProductionRows.length > 4) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(110, 118, 113);
        doc.text(
          `+ ${alerts.lowProductionRows.length - 4} animales más bajo umbral`,
          a2X + 3.5,
          cursorY + alertBoxH - 3
        );
      }
    }

    cursorY += alertBoxH + 7;
  }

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
  const filename = `Pesaje_Leche_${sanitizePdfFilenamePart(session.farmName)}_${dateForFilename}.pdf`;
  const blob = doc.output('blob');

  return { blob, filename };
}
