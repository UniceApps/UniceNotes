import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Image } from 'expo-image';

import type { AveragePoint } from '@/src/hooks/useAverageHistory';
import { hexColor } from '@/src/utils/color';
import { utf8Encode, toBase64 } from '@/src/utils/crypto';
import { buildCurve, curveToSvg } from '@/src/utils/curve';

interface AverageCurveProps {
  points: AveragePoint[];
  height: number;
  color: string;
  // fond derrière la courbe
  background: string;
}

// évolution de la moyenne ; décorative, la tendance est écrite à côté
export function AverageCurve({ points, height, color, background }: AverageCurveProps) {
  const [width, setWidth] = useState(0);
  const curve = useMemo(() => buildCurve(points), [points]);
  const uri = useMemo(() => {
    if (!width || !curve.length) return null;
    const svg = curveToSvg(curve, { width, height, color: hexColor(color), ring: hexColor(background) });
    return `data:image/svg+xml;base64,${toBase64(utf8Encode(svg))}`;
  }, [curve, width, height, color, background]);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height }}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
    >
      {uri && <Image source={{ uri }} style={{ width, height }} contentFit="fill" cachePolicy="memory" />}
    </View>
  );
}
