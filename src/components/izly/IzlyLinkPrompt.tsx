import { useEffect } from 'react';

import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';

import { showAlert } from '@/src/components/ui/AlertSheet';
import { useIzly } from '@/src/hooks/useIzly';
import { findIzlyLink } from '@/src/services/izly';
import { MINUTE_MS } from '@/src/utils/date';
import { haptics } from '@/src/utils/haptics';

// au-delà, le lien du sms a sans doute expiré : plus de proposition au lancement
const FRESH_MS = 15 * MINUTE_MS;

// lien déjà proposé, une fois par lien
let prompted: number | null = null;

// ouvre l'écran izly sur le formulaire de reconnexion ; la valeur change à chaque appel
// avec un lien, la connexion part tout de suite
export function openIzlyReconnect(link?: string): void {
  const reconnect = String(Date.now());
  router.navigate({ pathname: '/izly', params: link ? { reconnect, link } : { reconnect } });
}

// lien du presse-papiers, sinon une feuille qui explique comment le copier
async function pasteLink(): Promise<void> {
  const link = findIzlyLink(await Clipboard.getStringAsync().catch(() => ''));
  if (link) {
    haptics('success');
    openIzlyReconnect(link);
    return;
  }
  haptics('error');
  showAlert({
    title: 'Aucun lien copié',
    message: 'Dans Messages, appuie longuement sur le lien Izly, choisis « Copier », puis reviens ici.',
    icon: 'content-paste',
    buttons: [
      { text: 'Plus tard', style: 'cancel' },
      { text: 'Coller', onPress: pasteLink },
    ],
  });
}

function promptLink(): void {
  haptics('warning');
  showAlert({
    title: "Izly t'a envoyé un SMS",
    message:
      "Izly a fermé la session de l'app, souvent après une connexion dans l'app officielle. " +
      "Copie le lien du SMS sans l'ouvrir, puis touche Coller pour te reconnecter.",
    icon: 'message-text-outline',
    stack: true,
    buttons: [
      { text: 'Plus tard', style: 'cancel' },
      { text: 'Coller', onPress: pasteLink },
    ],
  });
}

// izly a refusé la session et envoyé un sms : on propose de coller le lien reçu
export function IzlyLinkPrompt() {
  const izly = useIzly();
  const sentAt = izly.expired ? izly.linkSentAt : null;

  useEffect(() => {
    if (sentAt === null || sentAt === prompted || Date.now() - sentAt > FRESH_MS) return;
    prompted = sentAt;
    promptLink();
  }, [sentAt]);

  return null;
}
