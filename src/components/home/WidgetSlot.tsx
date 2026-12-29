import type { ReactNode } from 'react';
import { View } from 'react-native';

import { IconButton, Text } from 'react-native-paper';

interface WidgetSlotProps {
  title: string;
  editing: boolean;
  // absent : déjà en haut ou en bas
  onUp?: () => void;
  onDown?: () => void;
  children: ReactNode;
}

// widget de l'accueil ; en réorganisation, ses flèches remplacent ses actions
export function WidgetSlot({ title, editing, onUp, onDown, children }: WidgetSlotProps) {
  return (
    <View>
      {editing && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8, paddingLeft: 4 }}>
          <Text variant="titleMedium" style={{ flex: 1 }}>
            {title}
          </Text>
          <IconButton
            icon="arrow-up"
            mode="contained-tonal"
            size={20}
            style={{ margin: 0 }}
            disabled={!onUp}
            accessibilityLabel={`Monter ${title}`}
            onPress={onUp}
          />
          <IconButton
            icon="arrow-down"
            mode="contained-tonal"
            size={20}
            style={{ margin: 0 }}
            disabled={!onDown}
            accessibilityLabel={`Descendre ${title}`}
            onPress={onDown}
          />
        </View>
      )}
      <View
        pointerEvents={editing ? 'none' : 'auto'}
        accessibilityElementsHidden={editing}
        importantForAccessibility={editing ? 'no-hide-descendants' : 'auto'}
        style={{ opacity: editing ? 0.6 : 1 }}
      >
        {children}
      </View>
    </View>
  );
}
