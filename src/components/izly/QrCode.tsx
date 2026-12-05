import { useMemo } from 'react';
import { View } from 'react-native';

import { encodeQr } from '@/src/utils/qrcode';

// marge blanche autour du code, en modules
const QUIET_ZONE = 3;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

// segments noirs de chaque ligne, fusionnés avec ceux identiques de la ligne du dessus
function toRects(modules: boolean[][]): Rect[] {
  const rects: Rect[] = [];
  let open = new Map<string, Rect>();
  modules.forEach((row, y) => {
    const next = new Map<string, Rect>();
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let end = x;
      while (end + 1 < row.length && row[end + 1]) end++;
      const key = `${x}:${end}`;
      const above = open.get(key);
      if (above) above.height++;
      else rects.push({ x, y, width: end - x + 1, height: 1 });
      next.set(key, above ?? rects[rects.length - 1]);
      x = end;
    }
    open = next;
  });
  return rects;
}

// toujours noir sur blanc, même en thème sombre, pour les lecteurs des caisses
export function QrCode({ value, size, label }: { value: string; size: number; label: string }) {
  const matrix = useMemo(() => encodeQr(value, 'M'), [value]);
  const rects = useMemo(() => toRects(matrix.modules), [matrix]);
  // modules en points entiers : pas de liseré entre deux segments
  const cell = Math.max(1, Math.floor(size / (matrix.size + QUIET_ZONE * 2)));
  const inner = cell * matrix.size;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ padding: cell * QUIET_ZONE, backgroundColor: '#ffffff', borderRadius: 16 }}
    >
      <View style={{ width: inner, height: inner }}>
        {rects.map((rect) => (
          <View
            key={`${rect.x}:${rect.y}`}
            style={{
              position: 'absolute',
              left: rect.x * cell,
              top: rect.y * cell,
              width: rect.width * cell,
              height: rect.height * cell,
              backgroundColor: '#000000',
            }}
          />
        ))}
      </View>
    </View>
  );
}
