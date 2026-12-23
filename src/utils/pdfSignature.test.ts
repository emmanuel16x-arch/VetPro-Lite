import assert from 'node:assert/strict';
import test from 'node:test';
import type { jsPDF } from 'jspdf';
import {
  SIGNATURE_LINE_OVERLAP_MM,
  SIGNATURE_MAX_HEIGHT_MM,
  SIGNATURE_MAX_WIDTH_MM,
  computeSignatureDrawBox,
  drawVetSignature,
} from './pdfSignature';
import { drawPdfSignatureBlock } from './pdfTheme';

test('computeSignatureDrawBox preserves aspect ratio within 46mm x 16mm for 1494x672 signature', () => {
  const centerX = 107.95;
  const lineY = 240;
  const box = computeSignatureDrawBox(1494, 672, centerX, lineY);

  assert.ok(box.width <= SIGNATURE_MAX_WIDTH_MM + 1e-9);
  assert.ok(box.height <= SIGNATURE_MAX_HEIGHT_MM + 1e-9);
  assert.ok(Math.abs(box.height - 16) < 1e-6);
  assert.ok(Math.abs(box.width / box.height - 1494 / 672) < 1e-6);
  assert.ok(Math.abs(box.x + box.width / 2 - centerX) < 1e-6);
  assert.ok(Math.abs(box.y - (lineY - box.height + SIGNATURE_LINE_OVERLAP_MM)) < 1e-6);
});

test('computeSignatureDrawBox caps wide images by width (46mm) and handles invalid sizes safely', () => {
  const wide = computeSignatureDrawBox(920, 160, 100, 200);
  assert.ok(Math.abs(wide.width - 46) < 1e-6);
  assert.ok(Math.abs(wide.height - 8) < 1e-6);

  const fallback = computeSignatureDrawBox(0, -10, 100, 200);
  assert.equal(fallback.width, SIGNATURE_MAX_WIDTH_MM);
  assert.equal(fallback.height, SIGNATURE_MAX_HEIGHT_MM);
});

test('drawVetSignature resolves false safely without throwing when offline/unavailable', async () => {
  const fakeDoc = {
    addImage: () => {
      throw new Error('Should not be called without image data');
    },
  } as unknown as jsPDF;

  const drawn = await drawVetSignature(fakeDoc, 107.95, 240);
  assert.equal(drawn, false);
});

test('drawPdfSignatureBlock renders standardized text, line, and paginates when near bottom', async () => {
  const texts: string[] = [];
  let linesDrawn = 0;
  let pagesAdded = 0;
  let watermarkCallbacks = 0;

  const fakeDoc = {
    addPage: () => {
      pagesAdded += 1;
    },
    getNumberOfPages: () => 2 + pagesAdded,
    setDrawColor: () => undefined,
    setLineWidth: () => undefined,
    line: () => {
      linesDrawn += 1;
    },
    setFont: () => undefined,
    setFontSize: () => undefined,
    setTextColor: () => undefined,
    text: (txt: string) => {
      texts.push(txt);
    },
  } as unknown as jsPDF;

  await drawPdfSignatureBlock(fakeDoc, {
    cursorY: 250, // > 279.4 - 48 => forces page break
    pageWidth: 215.9,
    pageHeight: 279.4,
    onAddPageWatermark: () => {
      watermarkCallbacks += 1;
    },
  });

  assert.equal(pagesAdded, 1);
  assert.equal(watermarkCallbacks, 1);
  assert.equal(linesDrawn, 1);
  assert.deepEqual(texts, [
    'MV. Emmanuel Rivera',
    'Especialista en Bovinos y Bufalinos',
    'Col. 2343 | MPPS 10119 | INSAI 111009',
  ]);
});
