import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DOCTOR_INFO, SIGNATURE_BASE64 } from '../constants/doctorAssets';
import type { CalfExportSortOrder, CalfRecord } from '../types/calf';
import type { ModuleClosureData, SessionInfo } from '../types/vet';
import {
  calculateCalfStatistics,
  formatCalfSideIdPDF,
  getCalfSexSpeciesLabel,
  sortCalfRecords,
} from './calfLogic';
import { getProcessedLogos } from './logoProcessor';
import { formatDateDisplay } from './vetLogic';

export interface GeneratedCalfPdfResult {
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

export async function generateCalfReportPdf(
  session: SessionInfo,
  records: CalfRecord[],
  closure?: ModuleClosureData,
  sortOrder: CalfExportSortOrder = 'pass'
): Promise<GeneratedCalfPdfResult> {
  const stats = calculateCalfStatistics(records);
  const sortedRecords = sortCalfRecords(records, sortOrder);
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
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text('IDENTIFICACIÓN DE CRÍAS (MADRE-HIJO)', pageWidth - margin, 22.5, {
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
  const femalePluralLabel = getCalfSexSpeciesLabel('Hembra', session.species, true);
  const malePluralLabel = getCalfSexSpeciesLabel('Macho', session.species, true);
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
  doc.text('PARES REGISTRADOS:', col2X, cursorY + 19);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(17, 24, 21);
  doc.text(session.farmName || '—', col1X + 38, cursorY + 6);
  doc.text(session.lotName || 'General', col1X + 38, cursorY + 12.5);
  doc.text(session.ownerName || 'No especificado', col1X + 38, cursorY + 19);

  doc.text(speciesLabel, col2X + 38, cursorY + 6);
  doc.text(formatDateDisplay(session.date), col2X + 38, cursorY + 12.5);
  doc.text(`${stats.totalPairs} pares Madre-Hijo`, col2X + 38, cursorY + 19);

  // =========================================================================
  // BLOQUE DE KPIs EJECUTIVOS
  // =========================================================================
  cursorY += 28;
  const kpiGap = 3.5;
  const kpiCount = stats.twinsCount > 0 ? 4 : 4;
  const kpiW = (contentWidth - kpiGap * (kpiCount - 1)) / kpiCount;
  const kpiH = 20;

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
    doc.setFontSize(7.2);
    doc.setTextColor(highlight ? 20 : 65, highlight ? 108 : 78, highlight ? 67 : 72);
    doc.text(title, x + 3, y + 5.2);

    doc.setFontSize(13);
    doc.setTextColor(17, 24, 21);
    doc.text(value, x + 3, y + 12.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(92, 102, 97);
    doc.text(subtext, x + 3, y + 17.2);
  };

  drawKpiCard(
    margin,
    cursorY,
    kpiW,
    'CRÍAS IDENTIFICADAS',
    `${stats.totalPairs}`,
    'Pares Madre-Hijo',
    true
  );
  drawKpiCard(
    margin + kpiW + kpiGap,
    cursorY,
    kpiW,
    `${femalePluralLabel.toUpperCase()} (HEMBRAS)`,
    `${stats.femaleCount}`,
    `${stats.femalePercent.toFixed(1)}% del lote`
  );
  drawKpiCard(
    margin + (kpiW + kpiGap) * 2,
    cursorY,
    kpiW,
    `${malePluralLabel.toUpperCase()} (MACHOS)`,
    `${stats.maleCount}`,
    `${stats.malePercent.toFixed(1)}% del lote`
  );
  drawKpiCard(
    margin + (kpiW + kpiGap) * 3,
    cursorY,
    kpiW,
    stats.twinsCount > 0 ? 'MADRES / GEMELARES' : 'MADRES ÚNICAS',
    `${stats.uniqueMothers}`,
    stats.twinsCount > 0
      ? `${stats.twinsCount} ${stats.twinsCount === 1 ? 'parto múltiple' : 'partos múltiples'}`
      : 'Sin partos múltiples',
    stats.twinsCount > 0
  );

  cursorY += kpiH + 6;

  // =========================================================================
  // GRÁFICA VECTORIAL PROPORCIONAL: % HEMBRAS VS. % MACHOS
  // =========================================================================
  const chartBoxH = 26;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 224, 218);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, contentWidth, chartBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 108, 67);
  doc.text(
    `DISTRIBUCIÓN PROPORCIONAL POR SEXO (${femalePluralLabel.toUpperCase()} VS. ${malePluralLabel.toUpperCase()})`,
    margin + 4,
    cursorY + 6
  );

  const barX = margin + 4;
  const barY = cursorY + 10;
  const barW = contentWidth - 8;
  const barH = 7;

  doc.setFillColor(238, 242, 239);
  doc.roundedRect(barX, barY, barW, barH, 1.5, 1.5, 'F');

  if (stats.totalPairs > 0) {
    const femaleW = (stats.femalePercent / 100) * barW;
    const maleW = barW - femaleW;

    if (femaleW > 0) {
      doc.setFillColor(20, 108, 67);
      doc.rect(barX, barY, femaleW, barH, 'F');
    }
    if (maleW > 0) {
      doc.setFillColor(30, 41, 59);
      doc.rect(barX + femaleW, barY, maleW, barH, 'F');
    }
  }

  // Leyenda debajo de la barra proporcional
  const legendY = cursorY + 22;
  doc.setFillColor(20, 108, 67);
  doc.rect(barX, legendY - 2.6, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(17, 24, 21);
  doc.text(
    `${femalePluralLabel}: ${stats.femaleCount} (${stats.femalePercent.toFixed(1)}%)`,
    barX + 4.5,
    legendY
  );

  const rightLegendText = `${malePluralLabel}: ${stats.maleCount} (${stats.malePercent.toFixed(1)}%)`;
  const rightLegendX = pageWidth - margin - 4;
  doc.text(rightLegendText, rightLegendX, legendY, { align: 'right' });
  const textWidth = doc.getTextWidth(rightLegendText);
  doc.setFillColor(30, 41, 59);
  doc.rect(rightLegendX - textWidth - 4.5, legendY - 2.6, 3, 3, 'F');

  cursorY += chartBoxH + 8;

  // =========================================================================
  // TABLA DETALLADA DE PARES MADRE-HIJO
  // =========================================================================
  if (cursorY > pageHeight - 40) {
    doc.addPage();
    drawWatermark(doc.getNumberOfPages());
    cursorY = 18;
  }

  const sortLabel =
    sortOrder === 'mother_chip_asc'
      ? 'Chip Madre (Ascendente)'
      : sortOrder === 'calf_chip_asc'
        ? 'Chip Cría (Ascendente)'
        : 'Orden de registro';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text(
    `LISTADO DE PARES MADRE-HIJO (${sortedRecords.length}) · ${sortLabel}`,
    margin,
    cursorY
  );
  cursorY += 2.5;

  if (sortedRecords.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, top: 14, bottom: 20 },
      head: [['N°', 'Chip / Arete Madre', 'Chip / Arete Cría', 'Sexo Cría', 'Observación']],
      body: sortedRecords.map((rec, idx) => [
        String(idx + 1),
        formatCalfSideIdPDF(rec.motherChipId, rec.motherIsManual, rec.motherIsNoId),
        formatCalfSideIdPDF(rec.calfChipId, rec.calfIsManual, rec.calfIsNoId),
        `${rec.calfSex} (${getCalfSexSpeciesLabel(rec.calfSex, session.species)})`,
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
        0: { halign: 'center', cellWidth: 11 },
        1: { fontStyle: 'bold', cellWidth: 38 },
        2: { fontStyle: 'bold', cellWidth: 38 },
        3: { halign: 'center', cellWidth: 32 },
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
    doc.text('No se registraron pares Madre-Hijo en esta jornada.', margin, cursorY + 4);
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
  const filename = `Crias_Madre_Hijo_${sanitizeFilenamePart(session.farmName)}_${dateForFilename}.pdf`;
  const blob = doc.output('blob');

  return { blob, filename };
}
