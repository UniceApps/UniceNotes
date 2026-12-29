import { Chart, HStack, Image, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, frame, lineLimit, monospacedDigit, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { AverageWidgetProps } from '@/src/types';

// 'widget' : la fonction est exécutée par l'extension, elle ne peut rien utiliser en dehors d'elle-même
const AverageWidget = (props: AverageWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const isSmall = env?.widgetFamily === 'systemSmall';
  const dark = env?.colorScheme === 'dark';
  const accent = (dark ? props?.colorDark : props?.color) || (dark ? 'rgb(155, 203, 255)' : 'rgb(0, 98, 159)');
  const curve = props?.curve ?? [];
  const openGrades = [widgetURL('unicenotes://notes')];

  const header = (
    <HStack spacing={5} alignment="center">
      <Image systemName="chart.line.uptrend.xyaxis" color={accent} size={13} />
      <Text modifiers={[font({ size: 12 }), foregroundStyle(accent), lineLimit(1)]}>Moyenne générale</Text>
    </HStack>
  );

  if (!props?.average) {
    const text =
      props?.configured === false
        ? isSmall
          ? 'Connecte ton compte UniCA'
          : 'Ouvre UniceNotes et connecte ton compte UniCA pour suivre ta moyenne ici.'
        : props?.configured
          ? 'Aucune note pour le moment'
          : 'Ouvre UniceNotes pour mettre à jour';
    return (
      <VStack alignment="leading" spacing={4} modifiers={openGrades}>
        {header}
        <Spacer />
        <Text modifiers={[font({ size: isSmall ? 12 : 15 }), foregroundStyle('secondary')]}>{text}</Text>
      </VStack>
    );
  }

  // lignes invisibles en 0 et 1 : les deux graphiques superposés gardent la même échelle
  const bounds = [
    { x: 'min', y: 0, color: 'transparent' },
    { x: 'max', y: 1, color: 'transparent' },
  ];
  const last = curve[curve.length - 1];
  const chart = last ? (
    <ZStack modifiers={[padding({ top: 8, trailing: 4 })]}>
      <Chart
        type="line"
        data={curve}
        animate={false}
        showGrid={false}
        lineStyle={{ color: accent, width: 2.5, pointSize: 0 }}
        referenceLines={bounds}
      />
      <Chart
        type="point"
        data={[
          { x: 0, y: 0, color: 'transparent' },
          { ...last, color: accent },
        ]}
        animate={false}
        showGrid={false}
        pointStyle={{ pointSize: 70 }}
        referenceLines={bounds}
      />
    </ZStack>
  ) : null;

  const value = (
    <HStack spacing={1} alignment="lastTextBaseline">
      <Text
        modifiers={[
          font({ size: isSmall ? 28 : 34, weight: 'bold' }),
          foregroundStyle(accent),
          monospacedDigit(),
          lineLimit(1),
        ]}
      >
        {props.average}
      </Text>
      <Text modifiers={[font({ size: 13, weight: 'medium' }), foregroundStyle('secondary')]}>/20</Text>
    </HStack>
  );
  const detail = (text: string) => (
    <Text modifiers={[font({ size: 11 }), foregroundStyle('secondary'), lineLimit(isSmall ? 1 : 2)]}>{text}</Text>
  );

  if (isSmall) {
    return (
      <VStack alignment="leading" spacing={3} modifiers={openGrades}>
        {header}
        {chart ?? <Spacer />}
        {value}
        {props.period ? detail(props.period) : null}
      </VStack>
    );
  }

  return (
    <HStack alignment="center" spacing={14} modifiers={openGrades}>
      <VStack
        alignment="leading"
        spacing={3}
        modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}
      >
        {header}
        <Spacer />
        {value}
        {props.period ? detail(props.period) : null}
        {props.trend ? detail(props.trend) : null}
      </VStack>
      {chart ? (
        <VStack modifiers={[frame({ maxWidth: 10000, maxHeight: 10000 })]}>{chart}</VStack>
      ) : null}
    </HStack>
  );
};

export const AverageWidgetInstance = createWidget('AverageWidget', AverageWidget);
