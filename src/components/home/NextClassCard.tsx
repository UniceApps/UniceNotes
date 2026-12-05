import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Icon, Text } from 'react-native-paper';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { IconBadge } from '@/src/components/ui/IconBadge';
import { PressableScale } from '@/src/components/ui/PressableScale';
import { Bone, Skeleton } from '@/src/components/ui/Skeleton';
import { Watermark } from '@/src/components/ui/Watermark';
import type { AgendaState } from '@/src/hooks/useAgenda';
import { usePulse } from '@/src/hooks/usePulse';
import { getCourseColors, getToneColors, useAppTheme } from '@/src/theme';
import { getClassStatus, type AgendaClass } from '@/src/utils/agenda';
import { withAlpha } from '@/src/utils/color';
import { formatClock, formatDay, formatDuration } from '@/src/utils/date';

interface NextClassCardProps {
  agenda: AgendaState;
  onOpen: () => void;
  onSetup: () => void;
  onRetry: () => void;
}

// carte principale : la journée du prochain cours, ou un message
export function NextClassCard({ agenda, onOpen, onSetup, onRetry }: NextClassCardProps) {
  // sans emploi du temps, l'invitation est dans le carrousel de l'accueil
  if (!agenda.configured) return null;

  if (agenda.classes.length === 0) {
    if (agenda.loading) return <LoadingCard />;
    if (agenda.offline) {
      return (
        <MessageCard
          error
          icon="wifi-off"
          title="ADE indisponible"
          text="Impossible de récupérer ton emploi du temps pour le moment."
          action={{ label: 'Réessayer', icon: 'refresh', onPress: onRetry }}
        />
      );
    }
    return (
      <MessageCard
        icon="calendar-search"
        title="Aucun cours trouvé"
        text="Ton emploi du temps est vide : vérifie ton numéro étudiant ou ton cursus."
        action={{ label: 'Vérifier', icon: 'arrow-right', onPress: onSetup }}
      />
    );
  }

  if (!agenda.next) {
    return <MessageCard icon="beach" title="Aucun cours à venir" text="La chance… Profites-en !" onPress={onOpen} />;
  }

  return <DayCard agenda={agenda} onPress={onOpen} />;
}

const MAX_ROWS = 4;

// la journée du prochain cours : une frise, le premier cours avec son statut
function DayCard({ agenda, onPress }: { agenda: AgendaState; onPress: () => void }) {
  const theme = useAppTheme();
  const c = theme.colors;
  const next = agenda.next as AgendaClass;
  const { now } = agenda;
  const items = [next, ...agenda.later];
  const hidden = items.length - MAX_ROWS;
  const day = formatDay(next.start, now);
  const end = agenda.dayEnd ?? next.end;
  const summary = `${items.length} cours · fin à ${formatClock(end)}`;
  const status = getClassStatus(next, now);

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${day}, ${summary}. ${status.label} : ${next.title}, ${next.room || 'salle non précisée'}`}
      accessibilityHint="Ouvre l'emploi du temps"
      style={[styles.card, { gap: 14, backgroundColor: c.elevation.level1 }]}
      onPress={onPress}
    >
      <View style={styles.row}>
        <Icon source="calendar-blank-outline" size={22} color={c.primary} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text variant="titleMedium">{day}</Text>
          <Text variant="bodySmall" style={{ color: c.onSurfaceVariant }}>
            {summary}
          </Text>
        </View>
        <View style={[styles.more, { borderColor: c.outlineVariant }]}>
          <Text variant="labelLarge" style={{ color: c.onSurfaceVariant }}>
            EDT
          </Text>
          <Icon source="arrow-top-right" size={16} color={c.onSurfaceVariant} />
        </View>
      </View>

      {items.slice(0, MAX_ROWS).map((item, index) => (
        <ClassRow key={`${item.id}-${index}`} item={item} status={index === 0 ? status : null} day={day} />
      ))}

      {hidden > 0 && (
        <Text variant="labelLarge" style={{ color: c.primary, marginLeft: 58 }}>
          + {hidden} {hidden > 1 ? 'autres cours' : 'autre cours'}
        </Text>
      )}
    </PressableScale>
  );
}

interface ClassRowProps {
  item: AgendaClass;
  // statut du premier cours seulement
  status: ReturnType<typeof getClassStatus> | null;
  day: string;
}

function ClassRow({ item, status, day }: ClassRowProps) {
  const theme = useAppTheme();
  const colors = getCourseColors(theme, item.title);
  const length = Math.round((item.end.getTime() - item.start.getTime()) / 60000);
  // « demain » est déjà dans l'en-tête
  const label = status && (status.ongoing || status.label !== day) ? status.label : null;

  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ width: 46, paddingTop: 12 }}>
        <Text variant="titleSmall">{formatClock(item.start)}</Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {formatClock(item.end)}
        </Text>
      </View>
      <View style={[styles.course, { backgroundColor: colors.container }]}>
        <View style={{ width: 4, borderRadius: 2, backgroundColor: colors.accent }} />
        <View style={{ flex: 1, gap: 2 }}>
          {label && (
            <View style={[styles.row, { justifyContent: 'flex-start', gap: 6 }]}>
              {status?.ongoing && <LiveDot color={colors.accent} />}
              <Text variant="labelMedium" style={{ color: colors.accent }}>
                {label}
              </Text>
            </View>
          )}
          <Text variant="titleSmall" numberOfLines={2} style={{ color: colors.onContainer }}>
            {item.title}
          </Text>
          <Text variant="bodySmall" numberOfLines={1} style={{ color: colors.onContainer, opacity: 0.8 }}>
            {item.room || 'Salle non précisée'} · {formatDuration(length)}
          </Text>
          {status?.ongoing && (
            <View style={[styles.row, { marginTop: 8, gap: 10 }]}>
              <ProgressTrack
                progress={status.progress}
                color={colors.accent}
                track={withAlpha(colors.onContainer, 0.14)}
              />
              <Text variant="labelMedium" style={{ color: colors.onContainer }}>
                {status.remaining}
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

interface MessageCardProps {
  icon: string;
  title: string;
  text: string;
  error?: boolean;
  action?: { label: string; icon: string; onPress: () => void };
  onPress?: () => void;
}

function MessageCard({ icon, title, text, error, action, onPress }: MessageCardProps) {
  const theme = useAppTheme();
  const { container, onContainer, accent, onAccent } = getToneColors(theme, error ? 'error' : 'primary');

  return (
    <PressableScale
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={[styles.card, { backgroundColor: container }]}
      onPress={onPress}
    >
      <Watermark color={onContainer} />
      <IconBadge icon={icon} tone={error ? 'error' : 'primary'} size={48} filled />
      <Text variant="headlineSmall" style={{ color: onContainer, marginTop: 16 }}>
        {title}
      </Text>
      <Text variant="bodyLarge" style={{ color: onContainer, marginTop: 4, opacity: 0.85 }}>
        {text}
      </Text>
      {action && (
        <Button
          mode="contained"
          icon={action.icon}
          buttonColor={accent}
          textColor={onAccent}
          style={{ alignSelf: 'flex-start', marginTop: 16 }}
          contentStyle={{ flexDirection: 'row-reverse' }}
          onPress={action.onPress}
        >
          {action.label}
        </Button>
      )}
    </PressableScale>
  );
}

// squelette pendant le premier téléchargement
function LoadingCard() {
  const theme = useAppTheme();
  const color = theme.colors.onSurface;

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}>
      <Skeleton label="Chargement du prochain cours">
        <Bone width="40%" height={22} color={color} />
        <Bone width="30%" color={color} marginTop={8} />
        {[0, 1].map((index) => (
          <View key={index} style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
            <Bone width={46} height={36} color={color} />
            <View style={{ flex: 1 }}>
              <Bone width="100%" height={72} radius={16} color={color} />
            </View>
          </View>
        ))}
      </Skeleton>
    </View>
  );
}

function ProgressTrack({ progress, color, track }: { progress: number; color: string; track: string }) {
  const [width, setWidth] = useState(0);
  const fill = useSharedValue(0);

  useEffect(() => {
    fill.set(withTiming(progress * width, { duration: 700 }));
  }, [fill, progress, width]);

  const fillStyle = useAnimatedStyle(() => ({ width: fill.value }));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
      style={[styles.track, { backgroundColor: track }]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View style={[styles.fill, { backgroundColor: color }, fillStyle]} />
    </View>
  );
}

function LiveDot({ color }: { color: string }) {
  const pulse = usePulse(0.25, 900);
  return <Animated.View style={[styles.dot, { backgroundColor: color }, pulse]} />;
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, padding: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 6,
  },
  course: { flex: 1, flexDirection: 'row', gap: 10, padding: 12, borderRadius: 16 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});
