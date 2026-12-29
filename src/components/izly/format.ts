import type { IzlyState } from '@/src/hooks/useIzly';
import { formatSyncTime } from '@/src/utils/date';

// 12,34 € ; signed : +20,00 € / −3,30 €
export function formatEuros(value: number, signed = false): string {
  const sign = signed ? (value > 0 ? '+' : value < 0 ? '−' : '') : value < 0 ? '−' : '';
  const [units, cents] = Math.abs(value).toFixed(2).split('.');
  return `${sign}${units.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')},${cents}\u00a0€`;
}

// ligne d'état sous le solde ; expiryShown : un bandeau signale déjà la session expirée
export function formatIzlyStatus(izly: IzlyState, now: Date, expiryShown = false): string {
  if (izly.syncing) return 'Mise à jour…';
  const at = izly.syncedAt ?? izly.balance?.updatedAt;
  if (izly.expired && !expiryShown) return 'Session expirée, reconnecte-toi';
  if (izly.expired) return at ? `Dernière mise à jour ${formatSyncTime(at, now)}` : '';
  if (izly.error) return at ? `Non actualisé · solde ${formatSyncTime(at, now)}` : 'Solde indisponible';
  return at ? `Mis à jour ${formatSyncTime(at, now)}` : '';
}
