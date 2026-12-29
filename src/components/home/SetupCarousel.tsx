import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';

import { IconButton, Text } from 'react-native-paper';
import { useReducedMotion } from 'react-native-reanimated';

import { PressableScale } from '@/src/components/ui/PressableScale';
import { useAppTheme } from '@/src/theme';
import { haptics } from '@/src/utils/haptics';
import { storage } from '@/src/utils/storage';

export type SetupId = 'edt' | 'pronote' | 'sowesign';

const GAP = 12;
const AUTO_MS = 5000;

// invitations fermées (edt, pronotecampus, sowesign) ; izly garde la sienne
export function useDismissedSetups(): { dismissed: SetupId[] | null; dismiss: (id: SetupId) => void } {
  // null tant que le stockage n'a pas été lu
  const [dismissed, setDismissed] = useState<SetupId[] | null>(null);

  useEffect(() => {
    storage.get('setupInvitesDismissed').then(
      (raw) => {
        try {
          const value = JSON.parse(raw ?? '[]');
          setDismissed(Array.isArray(value) ? value : []);
        } catch {
          setDismissed([]);
        }
      },
      () => setDismissed([]),
    );
  }, []);

  function dismiss(id: SetupId) {
    haptics('selection');
    const next = [...(dismissed ?? []), id];
    setDismissed(next);
    storage.set('setupInvitesDismissed', JSON.stringify(next));
  }

  return { dismissed, dismiss };
}

export interface SetupInvite {
  id: string;
  badge: ReactNode;
  title: string;
  text: string;
  // error : un service connecté demande une reconnexion
  tone?: 'error';
  onOpen: () => void;
  onDismiss: () => void;
}

// une invitation par service à configurer, qui défilent seules jusqu'au premier geste
export function SetupCarousel({ invites }: { invites: SetupInvite[] }) {
  const theme = useAppTheme();
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  // touché une fois : plus de défilement automatique
  const touched = useRef(false);
  const count = invites.length;
  const step = width + GAP;

  useEffect(() => {
    if (count < 2 || width === 0 || reduceMotion) return;
    const timer = setInterval(() => {
      if (touched.current) return;
      scrollRef.current?.scrollTo({ x: ((indexRef.current + 1) % count) * step, animated: true });
    }, AUTO_MS);
    return () => clearInterval(timer);
  }, [count, width, step, reduceMotion]);

  // une invitation fermée : on reste dans les limites
  useEffect(() => {
    if (count > 0 && indexRef.current >= count) scrollRef.current?.scrollTo({ x: (count - 1) * step, animated: true });
  }, [count, step]);

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (step <= GAP) return;
    const next = Math.max(0, Math.min(count - 1, Math.round(event.nativeEvent.contentOffset.x / step)));
    if (next === indexRef.current) return;
    indexRef.current = next;
    setIndex(next);
  }

  if (count === 0) return null;

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {/* largeur mesurée d'abord : sans elle, le texte des cartes ne revient pas à la ligne */}
      {width > 0 && (
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          decelerationRate="fast"
          disableIntervalMomentum
          scrollEnabled={count > 1}
          scrollEventThrottle={32}
          onScroll={onScroll}
          onScrollBeginDrag={() => (touched.current = true)}
          // déborde de la marge de la page pour défiler jusqu'au bord de l'écran
          style={{ marginHorizontal: -20 }}
          contentContainerStyle={{ gap: GAP, paddingHorizontal: 20 }}
        >
          {invites.map((invite) => (
            <InviteCard key={invite.id} invite={invite} width={width} />
          ))}
        </ScrollView>
      )}

      {count > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 }}>
          {invites.map((invite, i) => (
            <View
              key={invite.id}
              style={{
                width: i === index ? 16 : 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: i === index ? theme.colors.primary : theme.colors.outlineVariant,
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function InviteCard({ invite, width }: { invite: SetupInvite; width: number }) {
  const theme = useAppTheme();
  const error = invite.tone === 'error';
  const color = error ? theme.colors.onErrorContainer : theme.colors.onSecondaryContainer;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${invite.title}. ${invite.text}`}
      accessibilityHint={error ? 'Ouvre la reconnexion' : 'Ouvre la configuration'}
      style={{
        width,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingVertical: 14,
        paddingLeft: 16,
        paddingRight: 4,
        borderRadius: 24,
        backgroundColor: error ? theme.colors.errorContainer : theme.colors.secondaryContainer,
      }}
      onPress={() => {
        haptics('light');
        invite.onOpen();
      }}
    >
      {invite.badge}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="titleSmall" numberOfLines={1} style={{ color }}>
          {invite.title}
        </Text>
        <Text variant="bodySmall" numberOfLines={2} style={{ color, opacity: 0.85 }}>
          {invite.text}
        </Text>
      </View>
      <IconButton
        icon="close"
        size={20}
        iconColor={color}
        accessibilityLabel={`Masquer : ${invite.title}`}
        style={{ margin: 0, alignSelf: 'flex-start' }}
        onPress={invite.onDismiss}
      />
    </PressableScale>
  );
}
