import type { jsPDF } from 'jspdf';
import { DOCTOR_INFO } from '../constants/doctorAssets';
import type { SessionInfo } from '../types/vet';
import { drawVetSignature } from './pdfSignature';
import { formatDateDisplay } from './vetLogic';

export function sanitizePdfFilenamePart(text: string): string {
  return (
    text
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Jornada'
  );
}

export function drawPdfMainHeader(
  doc: jsPDF,
  opts: {
    headerPng: string;
    reportTitle: string;
    margin: number;
    pageWidth: number;
  }
): void {
  const { headerPng, reportTitle, margin, pageWidth } = opts;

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

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.8);
  doc.setTextColor(115, 125, 120);
  doc.text(DOCTOR_INFO.systemStamp, pageWidth - margin, 15, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 108, 67);
  doc.text(reportTitle, pageWidth - margin, 22.5, { align: 'right' });

  doc.setDrawColor(20, 108, 67);
  doc.setLineWidth(0.5);
  doc.line(margin, 38, pageWidth - margin, 38);
}

export function drawPdfWatermarkOnPage(
  doc: jsPDF,
  opts: {
    pageNum: number;
    watermarkPng: string;
    watermarkedPages: Set<number>;
    pageWidth: number;
    pageHeight: number;
  }
): void {
  const { pageNum, watermarkPng, watermarkedPages, pageWidth, pageHeight } = opts;
  if (watermarkedPages.has(pageNum)) return;
  watermarkedPages.add(pageNum);

  const wmSize = 118;
  const wmX = (pageWidth - wmSize) / 2;
  const wmY = (pageHeight - wmSize) / 2;
  doc.addImage(watermarkPng, 'PNG', wmX, wmY, wmSize, wmSize);
}

export function finalizePdfPagesChrome(
  doc: jsPDF,
  opts: {
    session: SessionInfo;
    watermarkPng: string;
    watermarkedPages: Set<number>;
    margin: number;
    pageWidth: number;
    pageHeight: number;
  }
): void {
  const { session, watermarkPng, watermarkedPages, margin, pageWidth, pageHeight } = opts;
  const totalPages = doc.getNumberOfPages();
  const speciesText = session.species === 'bufalino' ? 'Bufalino' : 'Bovino';
  const runningLeft = `${session.farmName || 'Jornada'} · ${formatDateDisplay(session.date)} · ${speciesText}`;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawPdfWatermarkOnPage(doc, {
      pageNum: p,
      watermarkPng,
      watermarkedPages,
      pageWidth,
      pageHeight,
    });

    if (p > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(105, 114, 109);
      doc.text(runningLeft, margin, 9.5);

      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(120, 125, 122);
      doc.text(DOCTOR_INFO.systemStamp, pageWidth - margin, 9.5, { align: 'right' });

      doc.setDrawColor(224, 229, 224);
      doc.setLineWidth(0.25);
      doc.line(margin, 11.5, pageWidth - margin, 11.5);
    }

    doc.setDrawColor(224, 229, 224);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 12.5, pageWidth - margin, pageHeight - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 108, 104);
    doc.text('Generado con VetPro Lite — MV. Emmanuel Rivera', margin, pageHeight - 8);
    doc.text(`Pág. ${p} de ${totalPages}`, pageWidth - margin, pageHeight - 8, {
      align: 'right',
    });
  }
}

export async function drawPdfSignatureBlock(
  doc: jsPDF,
  opts: {
    cursorY: number;
    pageWidth: number;
    pageHeight: number;
    onAddPageWatermark: (pageNum: number) => void;
  }
): Promise<void> {
  const { pageWidth, pageHeight, onAddPageWatermark } = opts;
  const cursorY = opts.cursorY;

  let lineY: number;
  if (cursorY > pageHeight - 48) {
    doc.addPage();
    onAddPageWatermark(doc.getNumberOfPages());
    lineY = 36;
  } else {
    lineY = Math.max(cursorY + 16, pageHeight - 38);
  }

  const sigCenterX = pageWidth / 2;

  await drawVetSignature(doc, sigCenterX, lineY);

  doc.setDrawColor(140, 148, 144);
  doc.setLineWidth(0.35);
  doc.line(sigCenterX - 36, lineY, sigCenterX + 36, lineY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(17, 24, 21);
  doc.text('MV. Emmanuel Rivera', sigCenterX, lineY + 4.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(65, 78, 72);
  doc.text('Especialista en Bovinos y Bufalinos', sigCenterX, lineY + 9.0, {
    align: 'center',
  });
  doc.text('Col. 2343 | MPPS 10119 | INSAI 111009', sigCenterX, lineY + 13.2, {
    align: 'center',
  });
}
