import { useEffect } from 'react';
import { View } from 'react-native';

import { useRouter } from 'expo-router';
import { Button, Text } from 'react-native-paper';

import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { Card } from '@/src/components/ui/Card';
import { getEntApp } from '@/src/constants/ent';
import { syncIzlyIfStale, useIzly } from '@/src/hooks/useIzly';
import { useAppTheme } from '@/src/theme';
import { haptics } from '@/src/utils/haptics';

import { formatEuros, formatIzlyStatus } from './format';

// solde et bouton payer sur l'accueil, seulement si un compte izly est connecté
export function IzlyCard({ now, onPay }: { now: Date; onPay: () => void }) {
  const router = useRouter();
  const theme = useAppTheme();
  const izly = useIzly();
  const connected = izly.session !== null;
  const app = getEntApp('izly');

  useEffect(() => {
    if (connected) syncIzlyIfStale();
  }, [connected]);

  if (!connected || !app) return null;

  const balance = izly.balance ? formatEuros(izly.balance.value) : '—';
  const status = formatIzlyStatus(izly, now);

  function open() {
    haptics('light');
    router.push('/izly');
  }

  return (
    <Card onPress={open} accessibilityLabel={`Izly, solde ${balance}`} accessibilityHint="Ouvre ton compte Izly">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <EntAppIcon app={app} />
        <View style={{ flex: 1 }}>
          <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
            Solde Izly
          </Text>
          <Text variant="titleLarge">{balance}</Text>
          {status ? (
            <Text
              variant="bodySmall"
              numberOfLines={1}
              style={{ color: izly.expired ? theme.colors.error : theme.colors.onSurfaceVariant }}
            >
              {status}
            </Text>
          ) : null}
        </View>
        <Button mode="contained" icon="qrcode" onPress={onPay} accessibilityHint="Affiche le QR code de paiement">
          Payer
        </Button>
      </View>
    </Card>
  );
}
