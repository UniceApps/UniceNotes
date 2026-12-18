import { View } from 'react-native';

import { EmptyState } from '@/src/components/ui/EmptyState';
import { useAppTheme } from '@/src/theme';

// aucun service configuré : on renvoie vers la configuration initiale
export function EmptyHome({ onSetup }: { onSetup: () => void }) {
  const theme = useAppTheme();

  return (
    <View style={{ borderRadius: 28, paddingVertical: 12, backgroundColor: theme.colors.elevation.level1 }}>
      <EmptyState
        icon="view-grid-plus-outline"
        title="C'est bien vide par ici…"
        text="Ajoute un service pour commencer : ton emploi du temps, tes notes ou ton compte Izly."
        action={{ label: 'Ajouter un service', icon: 'plus', onPress: onSetup }}
      />
    </View>
  );
}
