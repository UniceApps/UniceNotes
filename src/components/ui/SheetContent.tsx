import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Text } from 'react-native-paper';

import { useAppTheme, type Tone } from '@/src/theme';

import { IconBadge } from './IconBadge';

interface SheetContentProps {
  icon: string;
  tone?: Tone;
  title: string;
  text?: string;
  // boutons, empilés en pleine largeur
  children: ReactNode;
}

// icône, titre, texte puis actions d'une feuille
export function SheetContent({ icon, tone, title, text, children }: SheetContentProps) {
  const theme = useAppTheme();
  return (
    <View style={{ gap: 8 }}>
      <IconBadge icon={icon} tone={tone} size={48} />
      <Text variant="headlineSmall" style={{ marginTop: 8 }}>
        {title}
      </Text>
      {text ? (
        <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
          {text}
        </Text>
      ) : null}
      <View style={{ gap: 8, marginTop: 8 }}>{children}</View>
    </View>
  );
}
