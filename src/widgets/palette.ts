import type { ColorProp } from 'react-native-android-widget';

// couleurs des widgets Android
export interface Palette {
  background: ColorProp;
  panel: ColorProp;
  text: ColorProp;
  secondary: ColorProp;
  accent: ColorProp;
}

export const LIGHT: Palette = {
  background: '#FFFFFF',
  panel: '#F1F3F4',
  text: '#1B1B1F',
  secondary: '#5F6368',
  accent: '#00629F',
};

export const DARK: Palette = {
  background: '#1E1F22',
  panel: '#2A2B2F',
  text: '#E3E2E6',
  secondary: '#A8ABB0',
  accent: '#9BCBFF',
};

// à partir de cette largeur, un widget Android passe sur deux colonnes
export const WIDE_MIN_DP = 230;
