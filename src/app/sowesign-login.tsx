import { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { BottomSheetModalProvider, type BottomSheetModal } from '@gorhom/bottom-sheet';
import { useRouter } from 'expo-router';
import { Button, Icon, ProgressBar, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { HeaderButton, ScreenHeader } from '@/src/components/ui/ScreenHeader';
import { Sheet } from '@/src/components/ui/Sheet';
import { SheetContent } from '@/src/components/ui/SheetContent';
import { connectSoWeSign } from '@/src/hooks/useSoWeSign';
import { parseTokenResponse, SOWESIGN_LOGIN_URL } from '@/src/services/sowesign';
import { useAppTheme } from '@/src/theme';
import { shouldLoadInWebView } from '@/src/utils/browser';
import { haptics } from '@/src/utils/haptics';

// écoute les réponses de l'app web : toute réponse qui contient un token et un refreshToken est une session
// inactif sur les autres sites, dont la page de connexion de l'université
const CAPTURE_SCRIPT = `(function () {
  if (!/(^|\\.)(sowesign|sowesoft)\\.com$/.test(location.hostname)) return;
  if (window.__unicenotes) return;
  window.__unicenotes = true;
  function post(text) {
    try {
      var json = JSON.parse(text);
      if (json && json.token && (json.refreshToken || json.refresh_token)) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'sowesign-token', body: json }));
      }
    } catch (e) {}
  }
  var send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    var xhr = this;
    xhr.addEventListener('load', function () {
      if (xhr.status < 300 && typeof xhr.responseText === 'string') post(xhr.responseText);
    });
    return send.apply(this, arguments);
  };
  var nativeFetch = window.fetch;
  if (nativeFetch) window.fetch = function () {
    return nativeFetch.apply(this, arguments).then(function (response) {
      if (response.ok) response.clone().text().then(post).catch(function () {});
      return response;
    });
  };
})(); true;`;

// sites déjà en version mobile : on bloque le zoom (pincement et double-tap) via le viewport
const NO_ZOOM_SCRIPT = `(function () {
  function lock() {
    var meta = document.querySelector('meta[name=viewport]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'viewport';
      (document.head || document.documentElement).appendChild(meta);
    }
    meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
  }
  lock();
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });
})(); true;`;

function hostOf(url: string | undefined): string {
  return /^https?:\/\/([^/?#]+)/.exec(url ?? '')?.[1] ?? '';
}

// connexion sur l'app web officielle de sowesign (établissement puis sso ou mot de passe), dont on garde le jeton
export default function SoWeSignLoginScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  const webRef = useRef<WebView<object>>(null);
  const infoRef = useRef<BottomSheetModal>(null);
  const done = useRef(false);
  const [webKey, setWebKey] = useState(0);
  const [nav, setNav] = useState<WebViewNavigation>();

  function onMessage(event: WebViewMessageEvent) {
    if (done.current) return;
    // origine donnée par la webview : un jeton ne peut venir que de sowesign, pas du sso ni d'un autre site
    if (!/^https:\/\/([\w-]+\.)*(sowesign|sowesoft)\.com(\/|$)/.test(event.nativeEvent.url)) return;
    try {
      const message = JSON.parse(event.nativeEvent.data);
      if (message?.type !== 'sowesign-token') return;
      const session = parseTokenResponse(message.body);
      if (!session) return;
      done.current = true;
      connectSoWeSign(session);
      haptics('success');
      router.back();
    } catch {
      // message d'une autre page
    }
  }

  function shouldStartLoad({ url, isTopFrame }: ShouldStartLoadRequest): boolean {
    return shouldLoadInWebView(url, isTopFrame, true);
  }

  function reload() {
    haptics('light');
    done.current = false;
    setNav(undefined);
    setWebKey((key) => key + 1);
  }

  function showInfo() {
    haptics('light');
    infoRef.current?.present();
  }

  return (
    <View
      style={{
        flex: 1,
        paddingTop: Platform.OS === 'ios' ? 8 : insets.top,
        paddingBottom: insets.bottom + 12,
        backgroundColor: c.background,
      }}
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>
        <ScreenHeader
          modal
          title="SoWeSign"
          subtitle="Connecte-toi comme sur l'app SoWeSign"
          actions={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <HeaderButton icon="shield-lock-outline" label="Confidentialité" onPress={showInfo} />
              <HeaderButton icon="refresh" label="Recharger la page" onPress={reload} />
            </View>
          }
        />
      </View>

      <View
        style={{
          flex: 1,
          marginHorizontal: 20,
          marginTop: 12,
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
            {hostOf(nav?.url) || hostOf(SOWESIGN_LOGIN_URL)}
          </Text>
        </View>
        <ProgressBar
          indeterminate
          visible={nav?.loading ?? true}
          color={c.primary}
          style={{ backgroundColor: 'transparent' }}
        />

        <WebView
          key={webKey}
          ref={webRef}
          source={{ uri: SOWESIGN_LOGIN_URL }}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={shouldStartLoad}
          onNavigationStateChange={setNav}
          onLoadEnd={() => setNav((current) => current && { ...current, loading: false })}
          onMessage={onMessage}
          injectedJavaScriptBeforeContentLoaded={CAPTURE_SCRIPT}
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly
          injectedJavaScript={NO_ZOOM_SCRIPT}
          onContentProcessDidTerminate={() => webRef.current?.reload()}
          onRenderProcessGone={() => setWebKey((key) => key + 1)}
          renderLoading={() => <View />}
          scalesPageToFit={false}
          setSupportMultipleWindows={false}
          webviewDebuggingEnabled={__DEV__}
          style={{ flex: 1, backgroundColor: c.background }}
          containerStyle={{ backgroundColor: c.background }}
        />
      </View>

      {/* écran modal : la feuille a besoin de son propre provider pour passer au-dessus */}
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <BottomSheetModalProvider>
          <Sheet sheetRef={infoRef}>
            <SheetContent
              icon="shield-lock-outline"
              title="Ta connexion reste privée"
              text="Choisis ton établissement puis connecte-toi comme sur l'app SoWeSign. UniceNotes garde seulement ton jeton de session, chiffré sur cet appareil : ni ton mot de passe ni tes identifiants ne sont enregistrés."
            >
              <Button mode="contained-tonal" onPress={() => infoRef.current?.dismiss()}>
                Compris
              </Button>
            </SheetContent>
          </Sheet>
        </BottomSheetModalProvider>
      </View>
    </View>
  );
}
