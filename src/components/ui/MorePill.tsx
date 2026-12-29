import { View } from 'react-native';

import { Icon, Text } from 'react-native-paper';

import { useAppTheme } from '@/src/theme';

// en-tête d'une carte de l'accueil : l'onglet qu'elle ouvre
export function MorePill({ label }: { label: string }) {
  const c = useAppTheme().colors;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        borderWidth: 1,
        borderRadius: 999,
        borderColor: c.outlineVariant,
        paddingLeft: 12,
        paddingRight: 10,
        paddingVertical: 6,
      }}
    >
      <Text variant="labelLarge" style={{ color: c.onSurfaceVariant }}>
        {label}
      </Text>
      <Icon source="arrow-top-right" size={16} color={c.onSurfaceVariant} />
    </View>
  );
}
