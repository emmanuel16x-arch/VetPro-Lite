import type { jsPDF } from 'jspdf';

export const SIGNATURE_ASSET_URL = '/firma-emmanuel.png';
export const SIGNATURE_MAX_WIDTH_MM = 46;
export const SIGNATURE_MAX_HEIGHT_MM = 16;
export const SIGNATURE_LINE_OVERLAP_MM = 2.0;

export interface SignatureDrawBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CachedSignatureAsset {
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}

let cachedSignature: CachedSignatureAsset | null = null;
let inflightSignaturePromise: Promise<CachedSignatureAsset | null> | null = null;

/**
 * Calcula las coordenadas y dimensiones (en mm) de la firma manteniendo su
 * proporción original dentro del límite máximo (46 mm x 16 mm), centrada en
 * centerX y ligeramente apoyada sobre lineY.
 */
export function computeSignatureDrawBox(
  naturalWidth: number,
  naturalHeight: number,
  centerX: number,
  lineY: number,
  maxWidthMm = SIGNATURE_MAX_WIDTH_MM,
  maxHeightMm = SIGNATURE_MAX_HEIGHT_MM
): SignatureDrawBox {
  if (
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return {
      x: centerX - maxWidthMm / 2,
      y: lineY - maxHeightMm + SIGNATURE_LINE_OVERLAP_MM,
      width: maxWidthMm,
      height: maxHeightMm,
    };
  }

  const scale = Math.min(maxWidthMm / naturalWidth, maxHeightMm / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;

  return {
    x: centerX - width / 2,
    y: lineY - height + SIGNATURE_LINE_OVERLAP_MM,
    width,
    height,
  };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('Image API unavailable'));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function stripNearWhiteBackgroundToPng(
  img: HTMLImageElement
): CachedSignatureAsset | null {
  if (typeof document === 'undefined') return null;

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (naturalWidth <= 0 || naturalHeight <= 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = naturalWidth;
  canvas.height = naturalHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, naturalWidth, naturalHeight);
  const imageData = ctx.getImageData(0, 0, naturalWidth, naturalHeight);
  const pixels = imageData.data;

  // Convierte píxeles blancos o casi blancos (R>240, G>240, B>240) a alpha = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3];
    if (a === 0) continue;
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    if (r > 240 && g > 240 && b > 240) {
      pixels[i + 3] = 0;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  const dataUrl = canvas.toDataURL('image/png');
  if (!dataUrl || !dataUrl.startsWith('data:image/png')) return null;

  return {
    dataUrl,
    naturalWidth,
    naturalHeight,
  };
}

async function fetchAndProcessSignatureAsset(): Promise<CachedSignatureAsset | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  let objectUrl: string | null = null;

  try {
    let img: HTMLImageElement;

    if (typeof fetch === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const response = await fetch(SIGNATURE_ASSET_URL, { cache: 'force-cache' });
      if (!response.ok) {
        return null;
      }
      const contentType = response.headers.get('content-type') || '';
      if (contentType && !contentType.toLowerCase().startsWith('image/')) {
        return null;
      }
      const blob = await response.blob();
      if (!blob || blob.size === 0) {
        return null;
      }
      objectUrl = URL.createObjectURL(blob);
      img = await loadImageElement(objectUrl);
    } else {
      img = await loadImageElement(SIGNATURE_ASSET_URL);
    }

    return stripNearWhiteBackgroundToPng(img);
  } catch {
    return null;
  } finally {
    if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

async function getCachedSignatureAsset(): Promise<CachedSignatureAsset | null> {
  if (cachedSignature) {
    return cachedSignature;
  }

  if (!inflightSignaturePromise) {
    inflightSignaturePromise = fetchAndProcessSignatureAsset()
      .then((asset) => {
        if (asset) {
          cachedSignature = asset;
        }
        return asset;
      })
      .finally(() => {
        inflightSignaturePromise = null;
      });
  }

  return inflightSignaturePromise;
}

/**
 * Pre-carga y procesa la firma digital en memoria para garantizar disponibilidad
 * instantánea y offline al generar cualquiera de los 5 PDFs.
 */
export async function preloadVetSignature(): Promise<boolean> {
  const asset = await getCachedSignatureAsset();
  return asset !== null;
}

/**
 * Dibuja la firma digital oficial (tinta azul marino #0F3D6E, fondo transparente)
 * centrada en `centerX` y apoyada/superpuesta ligeramente sobre `lineY`.
 * Nunca lanza excepción si la imagen falla o no existe (fallback seguro).
 */
export async function drawVetSignature(
  doc: jsPDF,
  centerX: number,
  lineY: number
): Promise<boolean> {
  try {
    const asset = await getCachedSignatureAsset();
    if (!asset) {
      return false;
    }

    const box = computeSignatureDrawBox(
      asset.naturalWidth,
      asset.naturalHeight,
      centerX,
      lineY
    );

    doc.addImage(asset.dataUrl, 'PNG', box.x, box.y, box.width, box.height);
    return true;
  } catch {
    return false;
  }
}
