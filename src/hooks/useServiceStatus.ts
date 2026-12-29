import { useIzly } from '@/src/hooks/useIzly';
import { useOnline } from '@/src/hooks/useOnline';
import { useSoWeSign } from '@/src/hooks/useSoWeSign';
import { useUnica } from '@/src/hooks/useUnica';

// ok : connecté ; error : dernière synchro en échec ; reconnect : il faut se reconnecter ; offline : pas de réseau
export type ServiceStatus = 'ok' | 'error' | 'reconnect' | 'offline';

// services intégrés à l'app (pronotecampus, izly, sowesign) ; null pour les autres ou sans compte
export function useServiceStatuses(): Record<string, ServiceStatus | null> {
  const unica = useUnica();
  const izly = useIzly();
  const sowesign = useSoWeSign();
  const online = useOnline();

  let pronote: ServiceStatus | null = null;
  if (unica.pronote) {
    if (!online) pronote = 'offline';
    else if (unica.error?.kind === 'credentials') pronote = 'reconnect';
    else pronote = unica.error ? 'error' : 'ok';
  }

  let izlyStatus: ServiceStatus | null = null;
  if (izly.session) {
    if (!online) izlyStatus = 'offline';
    else if (izly.expired) izlyStatus = 'reconnect';
    else izlyStatus = izly.error ? 'error' : 'ok';
  }

  let sowesignStatus: ServiceStatus | null = null;
  if (sowesign.session) {
    if (!online) sowesignStatus = 'offline';
    else if (sowesign.expired) sowesignStatus = 'reconnect';
    else sowesignStatus = sowesign.error ? 'error' : 'ok';
  }

  return { pronote, izly: izlyStatus, sowesign: sowesignStatus };
}

export function useServiceStatus(appId: string): ServiceStatus | null {
  return useServiceStatuses()[appId] ?? null;
}
