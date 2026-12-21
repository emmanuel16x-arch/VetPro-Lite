export interface PieSlice {
  label: string;
  value: number;
  color: string;
}

/**
 * Renderiza una gráfica de torta (Pie Chart) nítida en HTML5 Canvas 100% offline
 * con porcentajes visibles sobre las porciones y leyenda tabular lateral.
 */
export function renderPieChartToDataUrl(
  title: string,
  slices: PieSlice[],
  emptyMessage = 'Sin registros en esta categoría'
): string {
  const width = 760;
  const height = 410;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Fondo blanco limpio con borde sutil
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#E2E6E0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // Título de la gráfica
  ctx.fillStyle = '#111815';
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 26, 22);

  // Línea divisoria bajo título
  ctx.strokeStyle = '#ECEFE9';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(26, 60);
  ctx.lineTo(width - 26, 60);
  ctx.stroke();

  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const cx = 185;
  const cy = 235;
  const radius = 128;

  if (total === 0) {
    // Anillo vacío cuando no hay datos
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#F3F4F6';
    ctx.fill();
    ctx.strokeStyle = '#D1D5DB';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#6B7280';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('0%', cx, cy);

    ctx.fillStyle = '#6B7280';
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(emptyMessage, 355, cy);

    return canvas.toDataURL('image/png');
  }

  let currentAngle = -Math.PI / 2;

  // Dibujar porciones
  for (const slice of slices) {
    if (slice.value <= 0) continue;
    const sliceAngle = (slice.value / total) * Math.PI * 2;
    const endAngle = currentAngle + sliceAngle;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, currentAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = slice.color;
    ctx.fill();

    // Separador blanco entre porciones
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Etiqueta de porcentaje dentro de la porción si es >= 6%
    const pct = (slice.value / total) * 100;
    if (pct >= 6) {
      const midAngle = currentAngle + sliceAngle / 2;
      const labelRadius = pct >= 99.9 ? 0 : radius * 0.62;
      const lx = cx + Math.cos(midAngle) * labelRadius;
      const ly = cy + Math.sin(midAngle) * labelRadius;

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${pct.toFixed(1)}%`, lx, ly);
    }

    currentAngle = endAngle;
  }

  // Leyenda lateral derecha con totales y porcentajes
  const legendX = 355;
  const rowHeight = slices.length <= 2 ? 70 : 58;
  const startY = slices.length <= 2 ? 155 : 108;

  slices.forEach((slice, idx) => {
    const ry = startY + idx * rowHeight;
    const pct = total > 0 ? (slice.value / total) * 100 : 0;

    // Cuadro de color
    ctx.fillStyle = slice.color;
    ctx.beginPath();
    ctx.roundRect(legendX, ry, 22, 22, 5);
    ctx.fill();

    // Nombre de categoría
    ctx.fillStyle = '#111815';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(slice.label, legendX + 34, ry - 1);

    // Conteo y porcentaje
    ctx.fillStyle = '#4B5563';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${slice.value} ${slice.value === 1 ? 'animal' : 'animales'} (${pct.toFixed(1)}%)`,
      legendX + 34,
      ry + 24
    );
  });

  return canvas.toDataURL('image/png');
}

export interface BarChartItem {
  label: string;
  value: number;
}

/**
 * Renderiza una gráfica de barras vertical en HTML5 Canvas 100% offline
 * (ej. Distribución de Preñadas por Mes de Gestación).
 */
export function renderBarChartToDataUrl(
  title: string,
  items: BarChartItem[],
  accentColor = '#146C43',
  emptyMessage = 'Sin animales preñados registrados'
): string {
  const width = 1200;
  const height = 340;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#E2E6E0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  ctx.fillStyle = '#111815';
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 28, 20);

  ctx.strokeStyle = '#ECEFE9';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(28, 56);
  ctx.lineTo(width - 28, 56);
  ctx.stroke();

  const total = items.reduce((s, item) => s + item.value, 0);
  if (total === 0 || items.length === 0) {
    ctx.fillStyle = '#6B7280';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emptyMessage, width / 2, 195);
    return canvas.toDataURL('image/png');
  }

  const maxVal = Math.max(...items.map((i) => i.value), 1);
  const padLeft = 44;
  const padRight = 44;
  const chartTop = 94;
  const chartBottom = 278;
  const chartHeight = chartBottom - chartTop;
  const usableW = width - padLeft - padRight;
  const slotW = usableW / items.length;
  const barW = Math.min(54, slotW * 0.56);

  // Línea base horizontal
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padLeft, chartBottom);
  ctx.lineTo(width - padRight, chartBottom);
  ctx.stroke();

  items.forEach((item, idx) => {
    const centerX = padLeft + slotW * idx + slotW / 2;
    const x = centerX - barW / 2;
    const barH = item.value > 0 ? Math.max(8, (item.value / maxVal) * chartHeight) : 0;
    const y = chartBottom - barH;

    if (item.value > 0) {
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, [6, 6, 0, 0]);
      ctx.fill();

      const pct = ((item.value / total) * 100).toFixed(0);
      ctx.fillStyle = '#111815';
      ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${item.value} (${pct}%)`, centerX, y - 6);
    } else {
      ctx.fillStyle = '#9CA3AF';
      ctx.font = '500 16px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('0', centerX, chartBottom - 6);
    }

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 19px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(item.label, centerX, chartBottom + 12);
  });

  return canvas.toDataURL('image/png');
}
