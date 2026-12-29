import { Linking } from 'react-native';

import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { getEntApp, type EntApp } from '@/src/constants/ent';
import { isGradesTabHidden } from '@/src/context/SettingsContext';

import { haptics } from './haptics';
import { withTimeout } from './network';

// adresse réelle d'un service derrière son portail, gardée pour la session
const sites = new Map<string, string>();

// pages externes (aide, mentions…) : navigateur du système, sans quitter l'app
export async function openURL(url: string): Promise<void> {
  haptics('selection');
  await WebBrowser.openBrowserAsync(url);
}

// suit la redirection du portail, HTTP ou balise meta refresh
async function resolveSite(url: string): Promise<string | null> {
  const known = sites.get(url);
  if (known) return known;
  const site = await withTimeout(2000, async (signal) => {
    const response = await fetch(url, { signal });
    const refresh = /http-equiv=["']refresh["'][^>]*url=["']?([^"'>\s]+)/i.exec(await response.text());
    return (refresh?.[1] ?? response.url).replace(/\/$/, '');
  });
  if (site) sites.set(url, site);
  return site;
}

async function nativeUrl(app: EntApp): Promise<string | null> {
  if (!app.native?.includes('{site}')) return app.native ?? null;
  const site = await resolveSite(app.url);
  return site ? app.native.replace('{site}', site) : null;
}

// ouvre l'app native du service ; false si elle n'est pas installée ou n'existe pas
export async function openNativeApp(id: string): Promise<boolean> {
  const app = getEntApp(id);
  const url = app ? await nativeUrl(app) : null;
  if (!url) return false;
  return Linking.openURL(url).then(
    () => true,
    () => false,
  );
}

// écran de l'app pour ce service, null s'il n'en a pas ou si l'onglet notes est remplacé par les salles libres
export function getEntAppScreen(id: string) {
  const screen = getEntApp(id)?.screen ?? null;
  return screen === '/grades' && isGradesTabHidden() ? null : screen;
}

// service de l'ENT : écran de l'app, app native ou navigateur de l'onglet ENT ; from : onglet retrouvé à la fermeture ;
// outside : saute l'écran de l'app (hors ligne sans compte, sa connexion ne peut pas aboutir)
export async function openEntApp(id: string, from?: 'home', outside = false): Promise<void> {
  haptics('light');
  const screen = getEntAppScreen(id);
  if (screen && !outside) {
    router.push(screen);
    return;
  }
  if (await openNativeApp(id)) return;
  router.push({ pathname: '/ent/browser', params: from ? { app: id, from } : { app: id } });
}

// pages et documents affichés par la WebView ; le reste (mailto:, tel:, msteams:…) part vers le système
export function isWebViewUrl(url: string): boolean {
  return /^(https?|about|data|blob|javascript):/i.test(url);
}

// data: et javascript: seulement en iframe, une page entière pourrait imiter un site ; httpsOnly pour la page du cas
export function shouldLoadInWebView(url: string, isTopFrame: boolean | undefined, httpsOnly = false): boolean {
  if (isTopFrame === false) return isWebViewUrl(url);
  if (httpsOnly ? /^(https:|about:blank$)/i.test(url) : /^(https?|about|blob):/i.test(url)) return true;
  if (!isWebViewUrl(url)) Linking.openURL(url).catch(() => {});
  return false;
}
