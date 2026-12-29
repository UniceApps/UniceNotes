import type { ComponentType } from 'react';
import { Platform, type ViewProps } from 'react-native';

import { requireNativeView, requireOptionalNativeModule } from 'expo';

type WebViewInsetProps = { obscuredBottom: number };

// avant iOS 26, WebKit ne sait pas décaler les éléments fixes : garder une marge sous la page
export const WEB_VIEW_INSET_SUPPORTED =
  Platform.OS === 'ios' &&
  parseInt(String(Platform.Version), 10) >= 26 &&
  requireOptionalNativeModule('ContentScroll') !== null;

const NativeInset: ComponentType<ViewProps & WebViewInsetProps> | null = WEB_VIEW_INSET_SUPPORTED
  ? requireNativeView<ViewProps & WebViewInsetProps>('ContentScroll', 'WebViewInsetView')
  : null;

// à poser à côté d'une WebView : hauteur recouverte par la barre d'onglets
export function WebViewInset({ obscuredBottom }: WebViewInsetProps) {
  if (!NativeInset) return null;
  return (
    <NativeInset
      obscuredBottom={obscuredBottom}
      pointerEvents="none"
      style={{ position: 'absolute', width: 0, height: 0 }}
    />
  );
}
