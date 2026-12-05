import { useEffect } from 'react';

import { Icon } from 'react-native-paper';

import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { Tile } from '@/src/components/ui/Tile';
import { getEntApp } from '@/src/constants/ent';
import { syncIzlyIfStale, useIzly } from '@/src/hooks/useIzly';
import { useAppTheme } from '@/src/theme';

import { formatEuros, formatIzlyStatus } from './format';

// entre 11 h 30 et 14 h 30, la tuile passe en haut de l'accueil
export function isLunchTime(now: Date): boolean {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return minutes >= 11 * 60 + 30 && minutes < 14 * 60 + 30;
}

// tuile pleine largeur qui affiche le qr code de paiement, avec le solde
export function IzlyPayTile({ now, onPay }: { now: Date; onPay: () => void }) {
  const theme = useAppTheme();
  const izly = useIzly();
  const app = getEntApp('izly');

  useEffect(() => {
    syncIzlyIfStale();
  }, []);

  if (!app) return null;
  const status = formatIzlyStatus(izly, now);
  const balance = izly.balance ? `Solde ${formatEuros(izly.balance.value)}` : null;
  const subtitle = izly.expired ? status : [balance, status].filter(Boolean).join(' · ') || 'Payer avec Izly';

  return (
    <Tile
      label="Afficher le QR code"
      subtitle={subtitle}
      badge={<EntAppIcon app={app} />}
      aside={<Icon source="qrcode" size={28} color={theme.colors.primary} />}
      accessibilityHint="Affiche le QR code de paiement Izly"
      style={{ width: '100%' }}
      onPress={onPay}
    />
  );
}
