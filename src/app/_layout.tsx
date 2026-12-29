import { useEffect, useMemo, useState } from 'react';

import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { Measure, MeasureConfig } from '@measuresh/react-native';
import * as Font from 'expo-font';
import { Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Provider as PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DeepLinkHandler } from '@/src/components/DeepLinkHandler';
import { IzlyLinkPrompt } from '@/src/components/izly/IzlyLinkPrompt';
import { AlertHost } from '@/src/components/ui/AlertSheet';
import { CalendarProvider } from '@/src/context/CalendarContext';
import { loadSettings, SettingsProvider, type Settings } from '@/src/context/SettingsContext';
import { loadAverageHistory, useAverageWidget } from '@/src/hooks/useAverageHistory';
import { loadExams } from '@/src/hooks/useExams';
import { loadHomeWidgets } from '@/src/hooks/useHomeWidgets';
import { loadPinnedApps } from '@/src/hooks/usePinnedApps';
import { loadUnicaAccount } from '@/src/hooks/useUnica';
import { getNavigationTheme, loadThemePreference, useAppTheme } from '@/src/theme';
import { prepareSecureStorage } from '@/src/utils/storage';

// l'écran de lancement natif reste affiché pendant le chargement
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true });

async function prepare(): Promise<Settings> {
  // avant toute lecture du trousseau
  await prepareSecureStorage().catch(console.warn);
  const [settings] = await Promise.all([
    loadSettings(),
    loadThemePreference(),
    loadPinnedApps(),
    loadHomeWidgets(),
    loadExams(),
    loadUnicaAccount(),
    loadAverageHistory(),
    Font.loadAsync({ BricolageGrotesque: require('../assets/bricolage-grotesque.ttf') }),
    // une erreur de Measure ne doit pas bloquer le démarrage
    Measure.init({ config: new MeasureConfig({}) }).catch(console.warn),
  ]);
  return settings;
}

export default function RootLayout() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const theme = useAppTheme();
  const navigationTheme = useMemo(() => getNavigationTheme(theme), [theme]);

  useAverageWidget();

  useEffect(() => {
    prepare().then(setSettings);
  }, []);

  useEffect(() => {
    if (settings) SplashScreen.hide();
  }, [settings]);

  // fond de la fenêtre native, derrière le Stack
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.background).catch(console.warn);
  }, [theme.colors.background]);

  if (!settings) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PaperProvider theme={theme}>
          <ThemeProvider value={navigationTheme}>
            <SettingsProvider initial={settings}>
              <CalendarProvider>
                {/* les feuilles s'affichent au-dessus de la barre d'onglets */}
                <BottomSheetModalProvider>
                  <DeepLinkHandler />
                  <AlertHost />
                  <IzlyLinkPrompt />
                  <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="index" />
                    <Stack.Screen name="oobe" options={{ gestureEnabled: false }} />
                    {/* paramètres ouverts pendant la configuration initiale, avant les onglets */}
                    <Stack.Screen name="oobe/settings" />
                    {/* accueil, emploi du temps, notes, ENT et paramètres */}
                    <Stack.Screen name="(tabs)" options={{ gestureEnabled: false }} />
                    {/* le calendrier se fait défiler à l'horizontale : pas de retour par glissement */}
                    <Stack.Screen name="edt/[code]" options={{ gestureEnabled: false }} />
                    <Stack.Screen name="appearance" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="servers" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="edt-config" options={{ presentation: 'modal' }} />
                    {/* poussé, pas en modale : la feuille de paiement s'affiche par-dessus */}
                    <Stack.Screen name="izly" />
                    {/* poussé aussi : la feuille d'émargement s'affiche par-dessus */}
                    <Stack.Screen name="sowesign" />
                    <Stack.Screen name="sowesign-login" options={{ presentation: 'modal' }} />
                    {/* ouvertes depuis l'emploi du temps */}
                    <Stack.Screen name="free-rooms" />
                    {/* compte UniCA et connexion au cas de l'université */}
                    <Stack.Screen name="unica" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="unica-login" options={{ presentation: 'modal' }} />
                  </Stack>
                </BottomSheetModalProvider>
                <StatusBar style="auto" />
              </CalendarProvider>
            </SettingsProvider>
          </ThemeProvider>
        </PaperProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
