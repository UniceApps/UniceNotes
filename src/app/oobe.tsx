import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import LottieView from 'lottie-react-native';
import { Button, Icon, IconButton, Text } from 'react-native-paper';
import Animated, {
  cancelAnimation,
  FadeInRight,
  FadeOutLeft,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openUnicaLogin } from '@/src/components/unica/UnicaConsent';
import darkBackground from '@/src/assets/lottie/background_login_dark.json';
import lightBackground from '@/src/assets/lottie/background_login_light.json';
import { IconPicker, ThemePicker } from '@/src/components/appearance/AppearancePickers';
import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { IconBadge } from '@/src/components/ui/IconBadge';
import { PressableScale } from '@/src/components/ui/PressableScale';
import { APP_VERSION, LINKS } from '@/src/constants/config';
import { getEntApp } from '@/src/constants/ent';
import { useSettings } from '@/src/context/SettingsContext';
import { useIzly } from '@/src/hooks/useIzly';
import { useSoWeSign } from '@/src/hooks/useSoWeSign';
import { useUnica } from '@/src/hooks/useUnica';
import { hasReminderPermission, NOTIFICATIONS_SUPPORTED, requestReminderPermission } from '@/src/services/reminders';
import { useAppTheme, type Tone } from '@/src/theme';
import { openURL } from '@/src/utils/browser';
import { haptics } from '@/src/utils/haptics';
import { storage } from '@/src/utils/storage';

type Service = 'unica' | 'edt' | 'izly' | 'sowesign';
type Step = 'welcome' | 'services' | Service | 'notifications' | 'appearance';

interface ServiceOption {
  id: Service;
  title: string;
  text: string;
}

const SERVICES: ServiceOption[] = [
  { id: 'unica', title: 'PronoteCampus', text: 'Notes' },
  { id: 'edt', title: 'EDT', text: 'Cours et widgets' },
  { id: 'izly', title: 'Izly', text: 'Paiement CROUS' },
  { id: 'sowesign', title: 'SoWeSign', text: 'Émargement' },
];

const DEFAULT_SERVICES: Service[] = ['unica', 'edt'];

// étapes choisies dans l'ordre de la liste ; les rappels de DS une fois l'edt configuré
function stepsFor(selected: Service[], withEdt: boolean): Step[] {
  return [
    'welcome',
    'services',
    ...SERVICES.map((s) => s.id).filter((id) => selected.includes(id)),
    ...(NOTIFICATIONS_SUPPORTED && withEdt ? (['notifications'] as const) : []),
    'appearance',
  ];
}

// logo du service, repris en haut à droite de son étape
function StepBadge({ step, size = 44 }: { step: Step; size?: number }) {
  const app = getEntApp(BADGE_APPS[step] ?? null);
  if (app) return <EntAppIcon app={app} size={size} />;
  const icon = BADGE_ICONS[step];
  return icon ? <IconBadge icon={icon.icon} tone={icon.tone} size={size} /> : null;
}

const BADGE_APPS: Partial<Record<Step, string>> = { unica: 'pronote', izly: 'izly', sowesign: 'sowesign' };
const BADGE_ICONS: Partial<Record<Step, { icon: string; tone: Tone }>> = {
  edt: { icon: 'calendar-month', tone: 'primary' },
  notifications: { icon: 'bell-ring-outline', tone: 'secondary' },
  appearance: { icon: 'palette-outline', tone: 'tertiary' },
};

// marge intérieure du panneau, que le sélecteur d'icônes déborde
const PANEL_PADDING = 24;

export default function OobeScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { adeid, setOobeCompleted } = useSettings();
  const [step, setStep] = useState<Step>('welcome');
  const [selected, setSelected] = useState<Service[]>(DEFAULT_SERVICES);
  const steps = stepsFor(selected, adeid !== null);

  function goTo(next: Step) {
    haptics('light');
    setStep(next);
  }

  // étape suivante parmi les services choisis
  function next() {
    const following = steps[steps.indexOf(step) + 1];
    if (following) goTo(following);
  }

  function toggle(id: Service) {
    haptics('selection');
    setSelected((current) => (current.includes(id) ? current.filter((s) => s !== id) : [...current, id]));
  }

  async function finish() {
    // un nouvel utilisateur n'a pas besoin des nouveautés de cette version
    await storage.set('releaseNotesVersion', APP_VERSION);
    haptics('success');
    setOobeCompleted(true);
    router.replace('/home');
  }

  const label = `Étape ${steps.indexOf(step)} sur ${steps.length - 1}`;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <LottieView
        autoPlay
        loop
        resizeMode="cover"
        source={theme.dark ? darkBackground : lightBackground}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: insets.top }}>
        <SpinningLogo dark={theme.dark} />
      </View>

      <Animated.View
        layout={LinearTransition.duration(250)}
        style={{
          marginHorizontal: 12,
          marginBottom: insets.bottom + 12,
          padding: PANEL_PADDING,
          borderRadius: 32,
          overflow: 'hidden',
          backgroundColor: theme.colors.background,
        }}
      >
        <StepDots steps={steps} step={step} />
        <Animated.View key={step} entering={FadeInRight.duration(300)} exiting={FadeOutLeft.duration(200)}>
          {step === 'welcome' && (
            <Welcome onNext={() => goTo('services')} onSettings={() => router.push('/oobe/settings')} />
          )}
          {step === 'services' && <ServicesStep label={label} selected={selected} onToggle={toggle} onNext={next} />}
          {step === 'unica' && <UnicaStep label={label} onSignIn={openUnicaLogin} onNext={next} />}
          {step === 'edt' && (
            <EdtStep label={label} adeid={adeid} onConfigure={() => router.push('/edt-config')} onNext={next} />
          )}
          {step === 'izly' && <IzlyStep label={label} onConnect={() => router.push('/izly')} onNext={next} />}
          {step === 'sowesign' && (
            <SoWeSignStep label={label} onConnect={() => router.push('/sowesign-login')} onNext={next} />
          )}
          {step === 'notifications' && <NotificationsStep label={label} onNext={next} />}
          {step === 'appearance' && <AppearanceStep label={label} onFinish={finish} />}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

// grille de logos à cocher, puis une étape par service
function ServicesStep({
  label,
  selected,
  onToggle,
  onNext,
}: {
  label: string;
  selected: Service[];
  onToggle: (id: Service) => void;
  onNext: () => void;
}) {
  const theme = useAppTheme();
  const c = theme.colors;
  return (
    <StepContent label={label} title="Tes services" text="Touche ceux que tu utilises.">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {SERVICES.map((service) => {
          const on = selected.includes(service.id);
          return (
            <PressableScale
              key={service.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${service.title}, ${service.text}`}
              style={{
                flexGrow: 1,
                width: '40%',
                alignItems: 'center',
                gap: 8,
                paddingVertical: 16,
                paddingHorizontal: 8,
                borderRadius: 24,
                borderWidth: 2,
                borderColor: on ? c.primary : 'transparent',
                backgroundColor: on ? c.primaryContainer : c.elevation.level2,
              }}
              onPress={() => onToggle(service.id)}
            >
              <View style={{ opacity: on ? 1 : 0.55 }}>
                <StepBadge step={service.id} size={48} />
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text variant="titleSmall" style={{ color: on ? c.onPrimaryContainer : c.onSurface }}>
                  {service.title}
                </Text>
                <Text variant="bodySmall" style={{ color: on ? c.onPrimaryContainer : c.onSurfaceVariant }}>
                  {service.text}
                </Text>
              </View>
              <View style={{ position: 'absolute', top: 10, right: 10 }}>
                <Icon source={on ? 'check-circle' : 'circle-outline'} size={20} color={on ? c.primary : c.outline} />
              </View>
            </PressableScale>
          );
        })}
      </View>
      <Button mode="contained" icon="arrow-right" contentStyle={{ flexDirection: 'row-reverse' }} onPress={onNext}>
        {selected.length > 0 ? 'Suivant' : 'Passer'}
      </Button>
    </StepContent>
  );
}

// étape d'un service : déjà fait, ou bouton de connexion et « plus tard »
function ServiceStep({
  label,
  badge,
  title,
  text,
  done,
  action,
  icon,
  onAction,
  onNext,
}: {
  label: string;
  badge: Step;
  title: string;
  text: string;
  done: string | null;
  action: string;
  icon: string;
  onAction: () => void;
  onNext: () => void;
}) {
  return (
    <StepContent label={label} badge={badge} title={title} text={text}>
      {done ? (
        <>
          <Done text={done} />
          <Button mode="contained" icon="arrow-right" contentStyle={{ flexDirection: 'row-reverse' }} onPress={onNext}>
            Suivant
          </Button>
        </>
      ) : (
        <>
          <Button mode="contained" icon={icon} onPress={onAction}>
            {action}
          </Button>
          <Button mode="text" onPress={onNext}>
            Plus tard
          </Button>
        </>
      )}
    </StepContent>
  );
}

function IzlyStep({ label, onConnect, onNext }: { label: string; onConnect: () => void; onNext: () => void }) {
  const izly = useIzly();
  const name = izly.session ? `${izly.session.firstName} ${izly.session.lastName}`.trim() : '';
  return (
    <ServiceStep
      label={label}
      badge="izly"
      title="Izly"
      text="Ton solde et le QR code de paiement du CROUS, directement sur l'accueil."
      done={izly.session ? (name ? `Connecté · ${name}` : 'Compte connecté') : null}
      action="Connecter Izly"
      icon="cash-multiple"
      onAction={onConnect}
      onNext={onNext}
    />
  );
}

function SoWeSignStep({ label, onConnect, onNext }: { label: string; onConnect: () => void; onNext: () => void }) {
  const sowesign = useSoWeSign();
  return (
    <ServiceStep
      label={label}
      badge="sowesign"
      title="SoWeSign"
      text="Quand un cours est ouvert à l'émargement, scanne le QR code et signe depuis l'accueil."
      done={
        sowesign.session ? (sowesign.session.name ? `Connecté · ${sowesign.session.name}` : 'Compte connecté') : null
      }
      action="Connecter SoWeSign"
      icon="draw-pen"
      onAction={onConnect}
      onNext={onNext}
    />
  );
}

function Welcome({ onNext, onSettings }: { onNext: () => void; onSettings: () => void }) {
  const theme = useAppTheme();
  return (
    <StepContent
      title="UniceNotes"
      text="Délaisse les vieux intranets : ton emploi du temps, tes notes, Izly et l'émargement, réunis dans une seule app."
    >
      <Button mode="contained" icon="arrow-right" contentStyle={{ flexDirection: 'row-reverse' }} onPress={onNext}>
        Commencer
      </Button>
      <Text variant="bodySmall" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
        En continuant, tu acceptes les conditions d&apos;utilisation et la politique de confidentialité.
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        <IconButton
          icon="license"
          mode="contained-tonal"
          accessibilityLabel="Mentions légales"
          onPress={() => openURL(LINKS.credits)}
        />
        <IconButton
          icon="source-branch"
          mode="contained-tonal"
          accessibilityLabel="Code source"
          onPress={() => openURL(LINKS.source)}
        />
        <IconButton icon="cog-outline" mode="contained-tonal" accessibilityLabel="Paramètres" onPress={onSettings} />
      </View>
    </StepContent>
  );
}

// le compte unica configure aussi l'edt individuel : mis en avant avant l'étape edt
function UnicaStep({ label, onSignIn, onNext }: { label: string; onSignIn: () => void; onNext: () => void }) {
  const unica = useUnica();
  const name = unica.profile?.name ?? unica.name;
  const connected = unica.profile !== null || unica.pronote;

  return (
    <StepContent
      label={label}
      badge="unica"
      title="Ton compte UniCA"
      text="Connecte-toi avec tes identifiants de l'université : ton emploi du temps se configure tout seul et tes notes s'affichent dans l'app."
    >
      {connected ? (
        <>
          <Done text={name ? `Connecté · ${name}` : 'Compte connecté'} />
          <Button mode="contained" icon="arrow-right" contentStyle={{ flexDirection: 'row-reverse' }} onPress={onNext}>
            Suivant
          </Button>
        </>
      ) : (
        <>
          <Button mode="contained" icon="account-school-outline" onPress={onSignIn}>
            Se connecter avec UniCA
          </Button>
          <Button mode="text" onPress={onNext}>
            Plus tard
          </Button>
        </>
      )}
    </StepContent>
  );
}

// étape déjà faite
function Done({ text }: { text: string }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 16,
        backgroundColor: theme.colors.primaryContainer,
      }}
    >
      <Icon source="check-circle" size={24} color={theme.colors.primary} />
      <Text variant="titleMedium" style={{ flex: 1, color: theme.colors.onPrimaryContainer }}>
        {text}
      </Text>
    </View>
  );
}

function EdtStep({
  label,
  adeid,
  onConfigure,
  onNext,
}: {
  label: string;
  adeid: string | null;
  onConfigure: () => void;
  onNext: () => void;
}) {
  return (
    <StepContent
      label={label}
      badge="edt"
      title="Ton emploi du temps"
      text="Configure ton emploi du temps ADE pour retrouver ton prochain cours à l'accueil et sur tes widgets."
    >
      {adeid ? (
        <>
          <Done text={`Connecté avec ${adeid}`} />
          <Button mode="contained" icon="arrow-right" contentStyle={{ flexDirection: 'row-reverse' }} onPress={onNext}>
            Suivant
          </Button>
        </>
      ) : (
        <>
          <Button mode="contained" icon="calendar-edit" onPress={onConfigure}>
            Configurer
          </Button>
          <Button mode="text" onPress={onNext}>
            Plus tard
          </Button>
        </>
      )}
    </StepContent>
  );
}

function NotificationsStep({ label, onNext }: { label: string; onNext: () => void }) {
  const { setNotifications } = useSettings();
  const [granted, setGranted] = useState(false);

  useEffect(() => {
    hasReminderPermission().then(setGranted);
  }, []);

  // un refus n'empêche pas de continuer, la permission sera redemandée au premier DS marqué
  async function enable() {
    const allowed = await requestReminderPermission();
    if (allowed) setNotifications(true);
    onNext();
  }

  return (
    <StepContent
      label={label}
      badge="notifications"
      title="Reste informé"
      text="Reçois un rappel la veille de tes DS et évaluations pour ne jamais être pris de court."
    >
      {granted ? (
        <>
          <Done text="Notifications activées" />
          <Button mode="contained" icon="arrow-right" contentStyle={{ flexDirection: 'row-reverse' }} onPress={onNext}>
            Suivant
          </Button>
        </>
      ) : (
        <>
          <Button mode="contained" icon="bell-ring-outline" onPress={enable}>
            Activer les notifications
          </Button>
          <Button mode="text" onPress={onNext}>
            Plus tard
          </Button>
        </>
      )}
    </StepContent>
  );
}

function AppearanceStep({ label, onFinish }: { label: string; onFinish: () => void }) {
  const theme = useAppTheme();
  return (
    <StepContent label={label} badge="appearance" title="À ton style">
      <ThemePicker />
      <IconPicker compact bleed={PANEL_PADDING} />
      <Text variant="bodySmall" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
        Tu pourras changer d&apos;avis à tout moment dans Paramètres › Apparence.
      </Text>
      <Button mode="contained" icon="check" onPress={onFinish}>
        C&apos;est parti !
      </Button>
    </StepContent>
  );
}

function StepContent({
  label,
  title,
  text,
  badge,
  children,
}: {
  label?: string;
  title: string;
  text?: string;
  // étape d'un service : son logo en haut à droite
  badge?: Step;
  children: ReactNode;
}) {
  const theme = useAppTheme();
  return (
    <View style={{ gap: 12 }}>
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
          <View style={{ flex: 1 }}>
            {label && (
              <Text variant="labelLarge" style={{ color: theme.colors.primary }}>
                {label}
              </Text>
            )}
            <Text variant="headlineLarge">{title}</Text>
          </View>
          {badge && <StepBadge step={badge} />}
        </View>
        {text && (
          <Text variant="titleMedium" style={{ marginTop: 4, color: theme.colors.onSurfaceVariant }}>
            {text}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

function StepDots({ steps, step }: { steps: Step[]; step: Step }) {
  const theme = useAppTheme();
  const index = steps.indexOf(step);
  return (
    <View style={{ flexDirection: 'row', gap: 6, marginBottom: 16 }}>
      {steps.map((item, i) => (
        <View
          key={item}
          style={{
            width: i === index ? 24 : 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: i <= index ? theme.colors.primary : theme.colors.surfaceVariant,
          }}
        />
      ))}
    </View>
  );
}

// tour complet avec rebond, en boucle
function SpinningLogo({ dark }: { dark: boolean }) {
  const rotation = useSharedValue(0);

  useEffect(() => {
    const spring = { damping: 2, stiffness: 15 };
    rotation.set(withRepeat(withSequence(withSpring(0, spring), withSpring(360, spring)), -1, false));
    return () => cancelAnimation(rotation);
  }, [rotation]);

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));

  return (
    <Animated.View style={style}>
      <Image
        source={dark ? require('../assets/white.png') : require('../assets/color.png')}
        style={{ width: 180, height: 180 }}
      />
    </Animated.View>
  );
}
