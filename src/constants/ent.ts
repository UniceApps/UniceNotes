import type { ImageProps } from 'expo-image';
import type { Href } from 'expo-router';

import type { Tone } from '@/src/theme';

import { LINKS } from './config';

export interface EntApp {
  // identifiant stable : enregistré dans les apps épinglées et les liens unicenotes://app/{id}
  id: string;
  label: string;
  subtitle: string;
  url: string;
  // logo du service, sinon une icône
  image?: ImageProps['source'];
  icon: string;
  tone: Tone;
  // SF Symbol des raccourcis de l'icône de l'app (iOS)
  symbol: string;
  // app native ouverte à la place du navigateur si elle est installée ; {site} : adresse réelle du service
  native?: string;
  // écran de UniceNotes ouvert à la place de l'app native et du navigateur
  screen?: Extract<Href, string>;
}

// app native si elle est installée, sinon navigateur intégré, qui garde la connexion d'un lancement à l'autre
export const ENT_APPS: EntApp[] = [
  {
    id: 'outlook',
    label: 'Outlook',
    subtitle: 'Emails',
    icon: 'email-outline',
    tone: 'primary',
    symbol: 'envelope',
    image: require('../assets/images/ent/outlook.png'),
    url: 'https://outlook.office.com/owa/?realm=etu.univ-cotedazur.fr&exsvurl=1&ll-cc=1036&modurl=0',
    native: 'ms-outlook://',
  },
  {
    id: 'moodle',
    label: 'Moodle',
    subtitle: 'Cours en ligne',
    icon: 'book-open-variant',
    tone: 'tertiary',
    symbol: 'book',
    image: require('../assets/images/ent/moodle.png'),
    url: 'https://lms.univ-cotedazur.fr',
    // le portail redirige vers l'instance de l'année (lms.univ-cotedazur.fr/2026), que l'app Moodle attend
    native: 'moodlemobile://{site}',
  },
  {
    id: 'pronote',
    label: 'PronoteCampus',
    subtitle: 'Notes',
    icon: 'calculator-variant-outline',
    tone: 'secondary',
    symbol: 'graduationcap',
    image: require('../assets/images/ent/pronotecampus.png'),
    // version mobile, faite pour l'écran d'un téléphone
    url: LINKS.pronote,
    native: 'hyperplanning://',
    screen: '/grades',
  },
  {
    id: 'iut-notes',
    label: 'IUT Notes',
    subtitle: 'Notes',
    icon: 'calculator-variant',
    tone: 'primary',
    symbol: 'checkmark.seal',
    url: 'https://iut-notes.unice.fr/',
  },
  {
    id: 'sowesign',
    label: 'SoWeSign',
    subtitle: 'Émargement',
    icon: 'check-circle-outline',
    tone: 'tertiary',
    symbol: 'signature',
    url: 'https://app.sowesign.com/login',
    native: 'studentapp://',
    screen: '/sowesign',
  },
  {
    id: 'dossier-web',
    label: 'Mon Dossier Web',
    subtitle: 'Scolarité',
    icon: 'school-outline',
    tone: 'secondary',
    symbol: 'folder',
    image: require('../assets/images/ent/univ.png'),
    url: 'https://mondossierweb.univ-cotedazur.fr/',
  },
  {
    id: 'annuaire',
    label: 'Annuaire',
    subtitle: 'Contacts UniCA',
    icon: 'account-search-outline',
    tone: 'primary',
    symbol: 'person.2',
    url: 'https://annuaire.univ-cotedazur.fr',
  },
  {
    id: 'izly',
    label: 'Izly',
    subtitle: 'Paiement CROUS',
    icon: 'cash-multiple',
    tone: 'primary',
    symbol: 'creditcard',
    image: require('../assets/images/ent/izly.png'),
    url: 'https://mon-espace.izly.fr',
    native: 'izly://',
    screen: '/izly',
  },
  {
    id: 'bu',
    label: 'BU',
    subtitle: 'Bibliothèques',
    icon: 'book-open-page-variant-outline',
    tone: 'tertiary',
    symbol: 'books.vertical',
    url: 'https://bu.univ-cotedazur.fr/',
  },
  {
    id: 'impression',
    label: 'Imprimerie',
    subtitle: 'Impressions',
    icon: 'printer-outline',
    tone: 'secondary',
    symbol: 'printer',
    url: 'https://impression.univ-cotedazur.fr/',
  },
  {
    id: 'alertesignal',
    label: 'Alerte Signalement',
    subtitle: 'Harcèlement, violences, discriminations',
    icon: 'alert-circle-outline',
    tone: 'primary',
    symbol: 'exclamationmark.triangle',
    url: 'https://univ-cotedazur.signalement.net',
  },
  {
    id: 'unicaalumni',
    label: 'UniCA Alumni',
    subtitle: 'Réseau professionnel',
    icon: 'account-group-outline',
    tone: 'primary',
    symbol: 'person.2',
    url: 'https://link.univ-cotedazur.fr/',
  },
  {
    id: 'sesame',
    label: 'Mon Compte UniCA',
    subtitle: 'Mot de passe, email',
    icon: 'account-cog-outline',
    tone: 'primary',
    symbol: 'gearshape',
    url: 'https://moncompte.univ-cotedazur.fr',
  },
];

// accès rapide d'origine : les notes, l'émargement et les mails
export const DEFAULT_PINNED_APPS = ['pronote', 'sowesign', 'outlook'];

export function getEntApp(id: unknown): EntApp | undefined {
  return typeof id === 'string' ? ENT_APPS.find((app) => app.id === id) : undefined;
}
