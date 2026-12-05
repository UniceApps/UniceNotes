import { View } from 'react-native';

import { Text } from 'react-native-paper';

import { HeaderButton } from '@/src/components/ui/ScreenHeader';
import { useAppTheme } from '@/src/theme';
import { formatLongDate } from '@/src/utils/date';

// salutation selon l'heure, avant 5 h on reste sur le soir
const GREETINGS = [
  { from: 18, title: '🌙 Bonsoir !' },
  { from: 12, title: 'Salut ! 👋' },
  { from: 5, title: '☀️ Bonjour !' },
];

function getGreeting(date: Date): string {
  const hour = date.getHours();
  return (GREETINGS.find((g) => hour >= g.from) ?? GREETINGS[0]).title;
}

interface HomeHeaderProps {
  now: Date;
  onEditEdt: () => void;
  onSettings: () => void;
}

// salutation et date sur deux lignes, les boutons à droite
export function HomeHeader({ now, onEditEdt, onSettings }: HomeHeaderProps) {
  const theme = useAppTheme();

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text variant="headlineMedium" numberOfLines={1}>
          {getGreeting(now)}
        </Text>
        <Text variant="titleSmall" numberOfLines={1} style={{ color: theme.colors.primary }}>
          {formatLongDate(now)}
        </Text>
      </View>
      <HeaderButton icon="calendar-edit" label="Configurer l'emploi du temps" onPress={onEditEdt} />
      <HeaderButton icon="cog-outline" label="Paramètres" onPress={onSettings} />
    </View>
  );
}
