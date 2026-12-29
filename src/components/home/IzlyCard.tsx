import { useEffect } from 'react';
import { View } from 'react-native';

import { Button, Icon, Text } from 'react-native-paper';

import { formatEuros, formatIzlyStatus } from '@/src/components/izly/format';
import { openIzlyReconnect } from '@/src/components/izly/IzlyLinkPrompt';
import { MorePill } from '@/src/components/ui/MorePill';
import { PressableScale } from '@/src/components/ui/PressableScale';
import { syncIzlyIfStale, useIzly } from '@/src/hooks/useIzly';
import { useOnline } from '@/src/hooks/useOnline';
import { getToneColors, useAppTheme } from '@/src/theme';
import { haptics } from '@/src/utils/haptics';

interface IzlyCardProps {
  now: Date;
  // au déjeuner, la carte est colorée
  lunch: boolean;
  onOpen: () => void;
  onPay: () => void;
}

// solde izly et qr code de paiement ; hors ligne, le dernier solde connu
export function IzlyCard({ now, lunch, onOpen, onPay }: IzlyCardProps) {
  const theme = useAppTheme();
  const c = theme.colors;
  const izly = useIzly();
  const online = useOnline();
  const highlight = lunch && !izly.expired ? getToneColors(theme, 'tertiary') : null;
  const accent = highlight?.onContainer ?? c.primary;

  useEffect(() => {
    syncIzlyIfStale();
  }, []);

  const balance = izly.balance ? formatEuros(izly.balance.value) : '—';
  const status = !online && !izly.expired ? 'Hors ligne' : formatIzlyStatus(izly, now);

  function reconnect() {
    haptics('light');
    openIzlyReconnect();
  }

  return (
    <View
      style={{
        borderRadius: 28,
        padding: 20,
        gap: 14,
        backgroundColor: highlight?.container ?? c.elevation.level1,
      }}
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={['Solde Izly', balance, status].filter(Boolean).join(', ')}
        accessibilityHint="Ouvre ton compte Izly"
        style={{ gap: 14 }}
        onPress={onOpen}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon source="wallet-outline" size={22} color={accent} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text variant="titleMedium" style={{ color: highlight?.onContainer ?? c.onSurface }}>
              Solde Izly
            </Text>
            {status !== '' && (
              <Text
                variant="bodySmall"
                numberOfLines={1}
                style={{ color: izly.expired ? c.error : (highlight?.onContainer ?? c.onSurfaceVariant) }}
              >
                {status}
              </Text>
            )}
          </View>
          <MorePill label="Izly" color={highlight?.onContainer} />
        </View>
        <Text variant="headlineLarge" style={{ color: accent }}>
          {balance}
        </Text>
      </PressableScale>
      {/* le qr code se signe sur l'appareil : payer reste possible hors ligne */}
      <Button
        mode={highlight ? 'contained' : 'contained-tonal'}
        icon={izly.expired ? 'login' : 'qrcode'}
        buttonColor={highlight?.accent}
        textColor={highlight?.onAccent}
        accessibilityHint={izly.expired ? undefined : 'Affiche le QR code de paiement Izly'}
        onPress={izly.expired ? reconnect : onPay}
      >
        {izly.expired ? 'Se reconnecter' : 'Payer au CROUS'}
      </Button>
    </View>
  );
}
