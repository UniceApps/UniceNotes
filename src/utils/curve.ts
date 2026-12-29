// courbe lissée d'une série datée, dessinée par l'app et par les widgets

// 0 à 1, y vers le haut
export interface CurvePoint {
  x: number;
  y: number;
}

const SAMPLES = 120;
// en dessous d'un demi-point d'écart, la courbe reste presque plate
const MIN_SPAN = 0.5;

const round = (n: number) => Math.round(n * 1000) / 1000;

// interpolation cubique monotone : la courbe ne dépasse jamais les valeurs relevées ; vide avec moins de 2 points
export function buildCurve(points: { t: number; value: number }[]): CurvePoint[] {
  const count = points.length;
  if (count < 2) return [];
  const start = points[0].t;
  const length = points[count - 1].t - start;
  if (length <= 0) return [];

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, MIN_SPAN);
  const base = (min + max - span) / 2;
  const xs = points.map((p) => (p.t - start) / length);
  const ys = values.map((value) => (value - base) / span);

  const slopes = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const tangents = xs.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === count - 1) return slopes[count - 2];
    const [a, b] = [slopes[i - 1], slopes[i]];
    if (a * b <= 0) return 0;
    const [before, after] = [xs[i] - xs[i - 1], xs[i + 1] - xs[i]];
    // moyenne harmonique pondérée (Fritsch-Butland)
    return (3 * (before + after)) / ((2 * after + before) / a + (after + 2 * before) / b);
  });

  // les relevés eux-mêmes sont gardés, pour ne pas raboter un pic entre deux échantillons
  const samples = [...new Set([...xs, ...Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES)])];
  samples.sort((a, b) => a - b);
  let i = 0;
  return samples.map((x) => {
    while (i < count - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const s = (x - xs[i]) / h;
    const y =
      (1 + 2 * s) * (1 - s) ** 2 * ys[i] +
      s * (1 - s) ** 2 * h * tangents[i] +
      s * s * (3 - 2 * s) * ys[i + 1] +
      s * s * (s - 1) * h * tangents[i + 1];
    return { x: round(x), y: round(y) };
  });
}

interface CurveSvgOptions {
  width: number;
  height: number;
  // couleurs hexadécimales
  color: string;
  // anneau autour du dernier point, couleur du fond
  ring: string;
}

const DOT = 5;
const RING = 3;

// collée au bord gauche, avec la place du dernier point à droite
export function curveToSvg(curve: CurvePoint[], { width, height, color, ring }: CurveSvgOptions): string {
  const margin = DOT + RING;
  const px = (p: CurvePoint) => round(p.x * (width - margin));
  const py = (p: CurvePoint) => round(margin + (1 - p.y) * (height - margin * 2));
  const line = curve.map((p, i) => `${i ? 'L' : 'M'}${px(p)} ${py(p)}`).join('');
  const last = curve[curve.length - 1];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0" stop-color="${color}" stop-opacity="0.28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/>`,
    `</linearGradient></defs>`,
    `<path d="${line}L${px(last)} ${height}L0 ${height}Z" fill="url(#g)"/>`,
    `<path d="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<circle cx="${px(last)}" cy="${py(last)}" r="${DOT + RING}" fill="${ring}"/>`,
    `<circle cx="${px(last)}" cy="${py(last)}" r="${DOT}" fill="${color}"/>`,
    `</svg>`,
  ].join('');
}
