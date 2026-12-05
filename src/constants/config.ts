import Constants from 'expo-constants';

import { version } from '../../package.json';

// outils de debug
export const IS_BETA = false;

export const APP_VERSION = version;
export const BUILD_COMMIT = Constants.expoConfig?.extra?.github_hash as string | undefined;

export const API_URL = 'https://uniceapi.metrixmedia.fr/';

export const LINKS = {
  download: 'https://notes.metrixmedia.fr/get',
  support: 'https://notes.metrixmedia.fr/support',
  credits: 'https://notes.metrixmedia.fr/credits',
  privacy: 'https://notes.metrixmedia.fr/privacy',
  source: 'https://github.com/UniceApps/UniceNotes',
  author: 'https://github.com/hugofnm',
  pronote: 'https://sco.polytech.unice.fr/1/mobile.etudiant',
  iconsMail: 'mailto:app+icons@metrixmedia.fr',
};

// affichées une fois par version, à l'accueil
export const RELEASE_NOTES = {
  title: "Tu as mis à jour l'application ! 🎉",
  items: [
    { icon: 'account-school-outline', text: 'Connecte ton compte UniCA : ton emploi du temps se configure tout seul' },
    { icon: 'school-outline', text: 'Nouvel onglet Notes : tes notes et moyennes PronoteCampus (Polytech)' },
    { icon: 'wallet-outline', text: "Izly dans l'app : ton solde, tes transactions et le QR code de paiement" },
    { icon: 'door-open', text: "Les salles libres passent dans l'onglet ENT, avec un bâtiment épinglé en tête" },
    { icon: 'bug-outline', text: "Corrections de bugs :p" },
  ],
};
