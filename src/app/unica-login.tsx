import { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { BottomSheetModalProvider, type BottomSheetModal } from '@gorhom/bottom-sheet';
import { useNavigation, useRouter } from 'expo-router';
import { ActivityIndicator, Button, Icon, ProgressBar, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { ModalAlertHost, showAlert } from '@/src/components/ui/AlertSheet';
import { Banner } from '@/src/components/ui/Banner';
import { Sheet } from '@/src/components/ui/Sheet';
import { SheetContent } from '@/src/components/ui/SheetContent';
import { HeaderButton, ScreenHeader } from '@/src/components/ui/ScreenHeader';
import { useSettings } from '@/src/context/SettingsContext';
import { signInUnica } from '@/src/hooks/useUnica';
import { PROGRAM_SUFFIX } from '@/src/services/edt';
import { CAS_START_URL, CAS_WEB_URL, isCasTicketUrl, note, PronoteError } from '@/src/services/pronote';
import { CAS_ORIGIN, CAS_PAGE_SCRIPT, CAS_PROFILE_URL, parseCasProfile, type UnicaProfile } from '@/src/services/unica';
import { useAppTheme } from '@/src/theme';
import { shouldLoadInWebView } from '@/src/utils/browser';
import { haptics } from '@/src/utils/haptics';

// page du cas trop lente : la connexion continue sans
const STEP_TIMEOUT_MS = 10000;

function hostOf(url: string | undefined): string {
  return /^https?:\/\/([^/?#]+)/.exec(url ?? '')?.[1] ?? '';
}

// connexion par la page officielle du cas de l'université, pour pronotecampus puis les infos du compte
export default function UnicaLoginScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { adeid, setAdeid } = useSettings();
  const c = theme.colors;
  const webRef = useRef<WebView<object>>(null);
  const infoRef = useRef<BottomSheetModal>(null);

  function showInfo() {
    haptics('light');
    infoRef.current?.present();
  }
  // un ticket ne sert qu'une fois
  const started = useRef(false);
  const onProfile = useRef<((profile: UnicaProfile | null) => void) | null>(null);
  // ticket attendu après le premier : celui de l'espace web
  const onTicket = useRef<((ticketUrl: string) => void) | null>(null);

  const [source, setSource] = useState(CAS_START_URL);
  const [webKey, setWebKey] = useState(0);
  const [nav, setNav] = useState<WebViewNavigation>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // fermé pendant la connexion : le retour fermerait l'écran d'en dessous
  function close() {
    if (navigation.isFocused()) router.back();
  }

  // ticketUrl null : le cas refuse pronotecampus à ce compte, il reste le compte et l'edt
  async function finish(ticketUrl: string | null) {
    if (started.current) return;
    started.current = true;
    haptics('medium');
    setPending(true);
    setError(null);
    try {
      const result = await signInUnica(ticketUrl, () => waitTicket(CAS_WEB_URL), waitProfile);
      // l'edt suit le compte : numéro étudiant, ou formation à défaut, s'il n'en vient pas déjà
      const profile = result.profile;
      const program = profile?.program ? `${profile.program}${PROGRAM_SUFFIX}` : null;
      const edt = profile?.studentId ?? program;
      const withEdt = !!edt;
      if (edt && adeid !== profile?.studentId && adeid !== program) setAdeid(edt);
      const account = withEdt
        ? 'Ton compte UniCA est connecté et ton emploi du temps est configuré'
        : 'Ton compte UniCA est connecté';
      const error = result.pronoteError;
      let warning: string | null = null;
      if (error?.kind === 'unavailable') {
        warning = `${account}. PronoteCampus n'est utilisé que par Polytech : tes notes ne sont pas disponibles pour ton compte.`;
      } else if (error?.kind === 'network') {
        warning = `${account}, mais PronoteCampus ne répond pas : réessaie plus tard depuis l'onglet Notes.`;
      } else if (error) {
        warning = `${account}, mais PronoteCampus a refusé la connexion : ${error.message}`;
      } else if (!result.silent) {
        warning =
          "Tes notes sont là, mais PronoteCampus n'a pas enregistré l'app : il faudra te reconnecter au prochain lancement.";
      }
      if (warning) {
        // compte unica enregistré, sans les notes ou sans reconnexion
        haptics('warning');
        showAlert({
          title: 'PronoteCampus',
          message: warning,
          icon: 'school-outline',
          buttons: [{ text: 'OK', onPress: close }],
        });
        return;
      }
      haptics('success');
      close();
    } catch (e) {
      haptics('error');
      setError(e instanceof PronoteError ? e.message : 'Connexion impossible, réessaie plus tard.');
      setPending(false);
    }
  }

  // la session du cas est ouverte : la page redonne un ticket sans formulaire, null passé le délai
  function waitTicket(url: string): Promise<string | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        onTicket.current = null;
        resolve(null);
      }, STEP_TIMEOUT_MS);
      onTicket.current = (ticketUrl) => {
        clearTimeout(timer);
        onTicket.current = null;
        resolve(ticketUrl);
      };
      setSource(url);
    });
  }

  // la page de succès du cas liste les infos du compte
  function waitProfile(): Promise<UnicaProfile | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        onProfile.current = null;
        resolve(null);
      }, STEP_TIMEOUT_MS);
      onProfile.current = (value) => {
        clearTimeout(timer);
        onProfile.current = null;
        resolve(value);
      };
      setSource(CAS_PROFILE_URL);
    });
  }

  function retry() {
    haptics('light');
    started.current = false;
    onProfile.current = null;
    onTicket.current = null;
    setError(null);
    setNav(undefined);
    setSource(CAS_START_URL);
    setWebKey((key) => key + 1);
  }

  // le retour du cas vers pronotecampus est gardé pour l'app : la webview ne charge jamais le ticket
  function shouldStartLoad({ url, isTopFrame }: ShouldStartLoadRequest): boolean {
    if (isCasTicketUrl(url)) {
      if (onTicket.current) onTicket.current(url);
      else finish(url);
      return false;
    }
    return shouldLoadInWebView(url, isTopFrame, true);
  }

  function onMessage(event: WebViewMessageEvent) {
    // origine donnée par la webview (adresse complète sur ios), pas par la page
    if (!`${event.nativeEvent.url}/`.startsWith(`${CAS_ORIGIN}/`)) return;
    try {
      const message = JSON.parse(event.nativeEvent.data);
      const url = String(message?.url);
      if (message?.type === 'cas-profile' && url.startsWith(CAS_PROFILE_URL)) {
        onProfile.current?.(parseCasProfile(message.rows));
      }
      // connecté au cas mais pronotecampus refusé : le compte et l'edt sans les notes
      if (
        message?.type === 'cas-page' &&
        message.denied &&
        url.startsWith(CAS_PROFILE_URL) &&
        /[?&]service=/.test(url) &&
        !started.current
      ) {
        note('cas : accès au service pronotecampus refusé');
        finish(null);
      }
    } catch {
      // message d'une autre page
    }
  }

  const host = hostOf(nav?.url) || hostOf(source);
  const loading = (nav?.loading ?? true) && !pending;

  return (
    <View
      style={{
        flex: 1,
        paddingTop: Platform.OS === 'ios' ? 8 : insets.top,
        paddingBottom: insets.bottom + 12,
        backgroundColor: c.background,
      }}
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
        <ScreenHeader
          modal
          title="Compte UniCA"
          subtitle="Connecte-toi sur la page de l'université"
          actions={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <HeaderButton icon="shield-lock-outline" label="Confidentialité" onPress={showInfo} />
              <HeaderButton icon="refresh" label="Recharger la page" onPress={retry} disabled={pending} />
            </View>
          }
        />
      </View>

      {error && (
        <Banner
          tone="error"
          icon="alert-circle-outline"
          text={error}
          action={{ label: 'Réessayer', onPress: retry }}
          style={{ marginHorizontal: 20, marginBottom: 12 }}
        />
      )}

      <View
        style={{
          flex: 1,
          marginHorizontal: 20,
          borderRadius: 24,
          overflow: 'hidden',
          backgroundColor: c.elevation.level1,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 16,
            paddingVertical: 10,
            backgroundColor: c.elevation.level2,
          }}
        >
          <Icon source="lock" size={14} color={c.onSurfaceVariant} />
          <Text variant="labelMedium" numberOfLines={1} style={{ flex: 1, color: c.onSurfaceVariant }}>
            {host}
          </Text>
        </View>
        <ProgressBar indeterminate visible={loading} color={c.primary} style={{ backgroundColor: 'transparent' }} />

        <WebView
          key={webKey}
          ref={webRef}
          source={{ uri: source }}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={shouldStartLoad}
          onNavigationStateChange={setNav}
          onLoadEnd={() => setNav((current) => current && { ...current, loading: false })}
          onMessage={onMessage}
          injectedJavaScript={CAS_PAGE_SCRIPT}
          onContentProcessDidTerminate={() => webRef.current?.reload()}
          onRenderProcessGone={() => setWebKey((key) => key + 1)}
          renderLoading={() => <View />}
          setSupportMultipleWindows={false}
          webviewDebuggingEnabled={__DEV__}
          style={{ flex: 1, backgroundColor: c.background }}
          containerStyle={{ backgroundColor: c.background }}
        />

        {pending && (
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 16,
              backgroundColor: c.elevation.level1,
            }}
          >
            <ActivityIndicator color={c.primary} />
            <Text variant="bodyMedium">Connexion à ton compte UniCA…</Text>
          </View>
        )}
      </View>
      {/* écran modal : la feuille a besoin de son propre provider pour passer au-dessus */}
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <BottomSheetModalProvider>
          <Sheet sheetRef={infoRef}>
            <SheetContent
              icon="shield-lock-outline"
              title="Ta connexion reste privée"
              text="Ton mot de passe reste sur le CAS de l'université : l'app ne le voit pas. Elle garde seulement les infos de ton compte et un jeton PronoteCampus, chiffrés sur ton appareil."
            >
              <Button mode="contained-tonal" onPress={() => infoRef.current?.dismiss()}>
                Compris
              </Button>
            </SheetContent>
          </Sheet>
        </BottomSheetModalProvider>
      </View>
      <ModalAlertHost />
    </View>
  );
}
