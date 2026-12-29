import { useEffect, useState } from 'react';
import { PanResponder, View } from 'react-native';

import { Text } from 'react-native-paper';

import { useAppTheme } from '@/src/theme';
import { maskToPng } from '@/src/utils/png';

type Point = [number, number];

const STROKE = 3;
const HEIGHT = 180;
// points trop proches ignorés : moins de segments à afficher
const MIN_STEP = 2;

// pixels du png par point d'écran
const SCALE = 2;

// trait épais : un disque tous les demi-pixels le long de chaque segment
function stamp(mask: Uint8Array, width: number, height: number, cx: number, cy: number, radius: number): void {
  for (let y = Math.max(0, Math.floor(cy - radius)); y <= Math.min(height - 1, Math.ceil(cy + radius)); y++) {
    for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(width - 1, Math.ceil(cx + radius)); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius) mask[y * width + x] = 1;
    }
  }
}

// signature en png, encre noire sur fond transparent, en data url
export function signatureToPng(strokes: Point[][], width: number, height: number): string {
  const w = Math.max(1, Math.round(width * SCALE));
  const h = Math.round(height * SCALE);
  const mask = new Uint8Array(w * h);
  const radius = (STROKE * SCALE) / 2;
  for (const stroke of strokes) {
    stroke.forEach(([x, y], i) => {
      const [px, py] = stroke[i - 1] ?? [x, y];
      const steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) * SCALE * 2));
      for (let t = 0; t <= steps; t++) {
        stamp(mask, w, h, (px + ((x - px) * t) / steps) * SCALE, (py + ((y - py) * t) / steps) * SCALE, radius);
      }
    });
  }
  return maskToPng(mask, w, h);
}

interface SignaturePadProps {
  onChange: (strokes: Point[][]) => void;
  onWidth: (width: number) => void;
}

export type { Point };

// nouveau point du dernier trait, ignoré s'il est trop proche
function extend(strokes: Point[][], x: number, y: number): Point[][] {
  const stroke = strokes[strokes.length - 1];
  if (!stroke) return strokes;
  const [lastX, lastY] = stroke[stroke.length - 1];
  if (Math.hypot(x - lastX, y - lastY) < MIN_STEP) return strokes;
  return [...strokes.slice(0, -1), [...stroke, [x, Math.max(0, Math.min(HEIGHT, y))]]];
}

// zone de dessin au doigt, segments tracés en vues natives (pas de svg dans l'app) ; remonter la clé pour effacer
export function SignaturePad({ onChange, onWidth }: SignaturePadProps) {
  const theme = useAppTheme();
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) =>
        setStrokes((current) => [...current, [[nativeEvent.locationX, nativeEvent.locationY]]]),
      onPanResponderMove: ({ nativeEvent }) =>
        setStrokes((current) => extend(current, nativeEvent.locationX, nativeEvent.locationY)),
    }),
  );

  useEffect(() => {
    onChange(strokes);
  }, [strokes, onChange]);

  const all = strokes;
  const ink = theme.dark ? '#ffffff' : '#000000';

  return (
    <View
      accessible
      accessibilityLabel="Zone de signature"
      accessibilityHint="Signe avec ton doigt"
      onLayout={(event) => onWidth(event.nativeEvent.layout.width)}
      style={{
        height: HEIGHT,
        borderRadius: 20,
        overflow: 'hidden',
        backgroundColor: theme.colors.elevation.level1,
        borderWidth: 1,
        borderColor: theme.colors.outlineVariant,
      }}
      {...responder.panHandlers}
    >
      {all.length === 0 && (
        <View pointerEvents="none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            Signe ici
          </Text>
        </View>
      )}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 24,
          right: 24,
          bottom: 40,
          height: 1,
          backgroundColor: theme.colors.outlineVariant,
        }}
      />
      {all.map((stroke, s) =>
        stroke.map((point, i) => {
          const previous = stroke[i - 1] ?? point;
          const dx = point[0] - previous[0];
          const dy = point[1] - previous[1];
          const length = Math.hypot(dx, dy) + STROKE;
          return (
            <View
              key={`${s}:${i}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: (point[0] + previous[0]) / 2 - length / 2,
                top: (point[1] + previous[1]) / 2 - STROKE / 2,
                width: length,
                height: STROKE,
                borderRadius: STROKE / 2,
                backgroundColor: ink,
                transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
              }}
            />
          );
        }),
      )}
    </View>
  );
}

export const SIGNATURE_HEIGHT = HEIGHT;
