import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useWindowDimensions, View } from 'react-native';

import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { IconButton, Text } from 'react-native-paper';

import { Banner } from '@/src/components/ui/Banner';
import { Sheet } from '@/src/components/ui/Sheet';
import { createIzlyQr, useIzly } from '@/src/hooks/useIzly';
import { useAppTheme } from '@/src/theme';
import { formatClock } from '@/src/utils/date';
import { haptics } from '@/src/utils/haptics';

import { formatEuros } from './format';
import { QrCode } from './QrCode';

export interface IzlyPayHandle {
  open: () => void;
}

const MAX_QR_SIZE = 320;

// qr code de paiement à présenter à la caisse du crous, recréé à chaque ouverture
export function IzlyPaySheet({ ref }: { ref: Ref<IzlyPayHandle> }) {
  const theme = useAppTheme();
  const izly = useIzly();
  const { width } = useWindowDimensions();
  const sheetRef = useRef<BottomSheetModal>(null);
  const [code, setCode] = useState<{ value: string; at: Date } | null>(null);
  const [failed, setFailed] = useState(false);

  function generate(): boolean {
    try {
      const value = createIzlyQr();
      if (!value) return false;
      setCode({ value, at: new Date() });
      setFailed(false);
      return true;
    } catch (error) {
      console.warn(error);
      setFailed(true);
      return false;
    }
  }

  useImperativeHandle(ref, () => ({
    open() {
      if (!izly.session) return;
      haptics('medium');
      generate();
      sheetRef.current?.present();
    },
  }));

  function regenerate() {
    haptics('light');
    generate();
  }

  const name = izly.session ? `${izly.session.firstName} ${izly.session.lastName}`.trim() : '';
  const details = [name, izly.balance ? formatEuros(izly.balance.value) : null].filter(Boolean).join(' · ');

  return (
    <Sheet sheetRef={sheetRef}>
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text variant="titleLarge">Payer avec Izly</Text>
            {details ? (
              <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {details}
              </Text>
            ) : null}
          </View>
          <IconButton
            icon="refresh"
            mode="contained-tonal"
            accessibilityLabel="Nouveau QR code"
            style={{ margin: 0 }}
            onPress={regenerate}
          />
        </View>

        {izly.expired && (
          <Banner tone="error" icon="alert-circle-outline" text="Session expirée : ce code risque d'être refusé." />
        )}

        {failed && (
          <Banner tone="error" icon="qrcode-remove" text="Impossible de créer le QR code, reconnecte ton compte Izly." />
        )}

        {!failed && code && (
          <View style={{ alignItems: 'center', gap: 12 }}>
            <QrCode
              value={code.value}
              size={Math.min(width - 72, MAX_QR_SIZE)}
              label="QR code de paiement Izly, à présenter à la caisse"
            />
            <Text variant="bodySmall" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
              Présente ce code à la caisse du CROUS · créé à {formatClock(code.at)}
            </Text>
          </View>
        )}
      </View>
    </Sheet>
  );
}
