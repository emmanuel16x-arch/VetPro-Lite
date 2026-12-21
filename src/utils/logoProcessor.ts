import { LOGO_BASE64 } from '../constants/doctorAssets';

export interface ProcessedLogos {
  headerPng: string;
  watermarkPng: string;
}

let cachedLogos: ProcessedLogos | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Procesa LOGO_BASE64 píxel a píxel mediante HTML5 Canvas sin alterar su geometría:
 * - Fondo negro -> transparente (alpha = 0)
 * - Trazos blancos -> gris oscuro/negro (#161C19) para encabezado PDF
 * - Versión marca de agua con baja opacidad (~8%) para fondo de cada página
 */
export async function getProcessedLogos(): Promise<ProcessedLogos> {
  if (cachedLogos) return cachedLogos;

  const img = await loadImage(LOGO_BASE64);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const headerCanvas = document.createElement('canvas');
  headerCanvas.width = w;
  headerCanvas.height = h;
  const headerCtx = headerCanvas.getContext('2d');

  const wmCanvas = document.createElement('canvas');
  wmCanvas.width = w;
  wmCanvas.height = h;
  const wmCtx = wmCanvas.getContext('2d');

  if (!headerCtx || !wmCtx) {
    return { headerPng: LOGO_BASE64, watermarkPng: LOGO_BASE64 };
  }

  headerCtx.drawImage(img, 0, 0, w, h);
  const srcData = headerCtx.getImageData(0, 0, w, h);
  const headerOut = headerCtx.createImageData(w, h);
  const wmOut = wmCtx.createImageData(w, h);

  const src = srcData.data;
  const hData = headerOut.data;
  const wData = wmOut.data;

  // Color de trazo oscuro editorial (#161C19)
  const strokeR = 22;
  const strokeG = 28;
  const strokeB = 25;

  const cx = w / 2;
  const cy = h / 2;
  const maxRadiusSq = Math.pow(Math.min(w, h) * 0.485, 2);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > maxRadiusSq) {
        hData[i + 3] = 0;
        wData[i + 3] = 0;
        continue;
      }

      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];
      const a = src[i + 3];

      if (a === 0) {
        hData[i + 3] = 0;
        wData[i + 3] = 0;
        continue;
      }

      // Luminancia del píxel original (0 = negro fondo, 255 = blanco trazo)
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (lum <= 22) {
        // Fondo negro -> transparente
        hData[i + 3] = 0;
        wData[i + 3] = 0;
      } else {
        const intensity = Math.min(1, (lum - 22) / (235 - 22));
        const headerAlpha = Math.round(intensity * 255);
        const watermarkAlpha = Math.round(intensity * 255 * 0.08); // ~8% opacidad

        hData[i] = strokeR;
        hData[i + 1] = strokeG;
        hData[i + 2] = strokeB;
        hData[i + 3] = headerAlpha;

        wData[i] = strokeR;
        wData[i + 1] = strokeG;
        wData[i + 2] = strokeB;
        wData[i + 3] = watermarkAlpha;
      }
    }
  }

  headerCtx.putImageData(headerOut, 0, 0);
  wmCtx.putImageData(wmOut, 0, 0);

  cachedLogos = {
    headerPng: headerCanvas.toDataURL('image/png'),
    watermarkPng: wmCanvas.toDataURL('image/png'),
  };

  return cachedLogos;
}
