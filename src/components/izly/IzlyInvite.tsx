import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { IconButton, Text } from 'react-native-paper';

import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { Card } from '@/src/components/ui/Card';
import { getEntApp } from '@/src/constants/ent';
import { useIzly } from '@/src/hooks/useIzly';
import { useAppTheme } from '@/src/theme';
import { haptics } from '@/src/utils/haptics';
import { storage } from '@/src/utils/storage';

// invitation affichée sans compte izly, jusqu'à ce qu'elle soit fermée
export function useIzlyInvite(): { visible: boolean; dismiss: () => void } {
  const izly = useIzly();
  // null tant que le stockage n'a pas été lu
  const [dismissed, setDismissed] = useState<boolean | null>(null);

  useEffect(() => {
    storage.get('izlyInviteDismissed').then(
      (value) => setDismissed(value === '1'),
      () => setDismissed(false),
    );
  }, []);

  function dismiss() {
    haptics('selection');
    setDismissed(true);
    storage.set('izlyInviteDismissed', '1');
  }

  return { visible: izly.loaded && !izly.session && dismissed === false, dismiss };
}

export function IzlyInvite({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }) {
  const theme = useAppTheme();
  const app = getEntApp('izly');
  if (!app) return null;
  return (
    <Card
      onPress={onOpen}
      accessibilityLabel="Ajoute ton compte Izly pour payer"
      accessibilityHint="Ouvre la connexion à Izly"
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <EntAppIcon app={app} />
        <View style={{ flex: 1 }}>
          <Text variant="titleMedium">Ajoute ton compte Izly pour payer</Text>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {"Ton solde et le QR code de paiement du CROUS, directement dans l'app"}
          </Text>
        </View>
        <IconButton icon="close" size={20} accessibilityLabel="Masquer" style={{ margin: 0 }} onPress={onDismiss} />
      </View>
    </Card>
  );
}
