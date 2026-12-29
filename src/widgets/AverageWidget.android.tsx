import React from 'react';

import {
  FlexWidget,
  requestWidgetUpdate,
  SvgWidget,
  TextWidget,
  type ColorProp,
  type WidgetInfo,
  type WidgetRepresentation,
} from 'react-native-android-widget';

import type { AverageWidgetProps } from '@/src/types';
import { curveToSvg } from '@/src/utils/curve';
import { storage } from '@/src/utils/storage';

import { DARK, LIGHT, WIDE_MIN_DP, type Palette } from './palette';

export const AVERAGE_WIDGET = 'AverageWidget';

const PADDING = 14;
const GAP = 12;
// en-tête, moyenne et période du petit format
const TEXT_HEIGHT = 78;
const MIN_CURVE_HEIGHT = 28;

async function loadProps(): Promise<AverageWidgetProps> {
  try {
    return JSON.parse((await storage.get('androidAverageWidget')) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function AverageWidget({ props, palette, info }: { props: AverageWidgetProps; palette: Palette; info: WidgetInfo }) {
  const wide = info.width >= WIDE_MIN_DP;
  const accent = ((palette === DARK ? props.colorDark : props.color) ?? palette.accent) as ColorProp;
  const root = {
    height: 'match_parent',
    width: 'match_parent',
    backgroundColor: palette.background,
    borderRadius: 22,
    padding: PADDING,
  } as const;
  const link = { clickAction: 'OPEN_URI', clickActionData: { uri: 'unicenotes://notes' } } as const;
  const header = (
    <TextWidget
      text={wide ? 'Moyenne générale' : 'Moyenne'}
      maxLines={1}
      style={{ fontSize: 12, color: accent, fontWeight: '500' }}
    />
  );

  if (!props.average) {
    const text =
      props.configured === false
        ? 'Connecte ton compte UniCA pour suivre ta moyenne'
        : props.configured
          ? 'Aucune note pour le moment'
          : 'Ouvre UniceNotes pour mettre à jour';
    return (
      <FlexWidget {...link} style={{ ...root, flexDirection: 'column', justifyContent: 'space-between' }}>
        {header}
        <TextWidget text={text} maxLines={4} style={{ fontSize: 12, color: palette.secondary }} />
      </FlexWidget>
    );
  }

  const inner = { width: info.width - PADDING * 2, height: info.height - PADDING * 2 };
  const size = wide
    ? { width: Math.floor((inner.width - GAP) / 2), height: Math.floor(inner.height) }
    : { width: Math.floor(inner.width), height: Math.floor(inner.height - TEXT_HEIGHT) };
  const chart =
    props.curve?.length && size.height >= MIN_CURVE_HEIGHT ? (
      <SvgWidget svg={curveToSvg(props.curve, { ...size, color: accent, ring: palette.background })} style={size} />
    ) : null;

  const texts = (
    <FlexWidget style={{ flexDirection: 'column' }}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <TextWidget text={props.average} style={{ fontSize: wide ? 34 : 28, fontWeight: '700', color: accent }} />
        <TextWidget text="/20" style={{ fontSize: 13, color: palette.secondary, marginBottom: 5 }} />
      </FlexWidget>
      {props.period ? (
        <TextWidget
          text={props.period}
          maxLines={1}
          truncate="END"
          style={{ fontSize: 11, color: palette.secondary }}
        />
      ) : null}
      {wide && props.trend ? (
        <TextWidget text={props.trend} maxLines={2} style={{ fontSize: 11, color: palette.secondary }} />
      ) : null}
    </FlexWidget>
  );

  if (!wide) {
    return (
      <FlexWidget {...link} style={{ ...root, flexDirection: 'column', justifyContent: 'space-between' }}>
        {header}
        {chart}
        {texts}
      </FlexWidget>
    );
  }
  return (
    <FlexWidget {...link} style={{ ...root, flexDirection: 'row', flexGap: GAP }}>
      <FlexWidget style={{ flexDirection: 'column', justifyContent: 'space-between', flex: 1, height: 'match_parent' }}>
        {header}
        {texts}
      </FlexWidget>
      {chart}
    </FlexWidget>
  );
}

export async function renderAverageWidget(info: WidgetInfo): Promise<WidgetRepresentation> {
  const props = await loadProps();
  return {
    light: <AverageWidget props={props} palette={LIGHT} info={info} />,
    dark: <AverageWidget props={props} palette={DARK} info={info} />,
  };
}

// même interface que le widget iOS
export const AverageWidgetInstance = {
  updateSnapshot: (props: AverageWidgetProps) => {
    storage
      .set('androidAverageWidget', JSON.stringify(props))
      .then(() => requestWidgetUpdate({ widgetName: AVERAGE_WIDGET, renderWidget: renderAverageWidget }))
      .catch(() => {});
  },
};
