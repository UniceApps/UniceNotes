import { useCallback, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ActivityIndicator, Button, Icon, IconButton, Text } from 'react-native-paper';

import { Banner } from '@/src/components/ui/Banner';
import { Sheet } from '@/src/components/ui/Sheet';
import { signCourse, sowesignErrorMessage, verifyCourseCode } from '@/src/hooks/useSoWeSign';
import type { SoWeSignCourse } from '@/src/services/sowesign';
import { useAppTheme } from '@/src/theme';
import { formatClock } from '@/src/utils/date';
import { haptics } from '@/src/utils/haptics';

import { SIGNATURE_HEIGHT, SignaturePad, signatureToPng, type Point } from './SignaturePad';

export interface SignHandle {
  open: (course: SoWeSignCourse) => void;
}

type Step = 'scan' | 'checking' | 'sign' | 'sending' | 'done';

const SCANNER_HEIGHT = 300;

// objectifs façon appareil photo apple ; 0,5 = ultra grand-angle (ios), 2 = zoom sur la caméra principale
type Lens = 'ultra' | 'wide' | 'zoom';
const ULTRA_WIDE = 'AVCaptureDeviceTypeBuiltInUltraWideCamera';
// zoom en fraction du zoom max (logarithmique sur ios, linéaire sur android) : environ ×2
const ZOOM_2X = Platform.OS === 'ios' ? 0.17 : 0.2;

// émargement : qr code de la séance (confirmation de présence), signature au doigt puis envoi à sowesign
export function SignSheet({ ref }: { ref: Ref<SignHandle> }) {
  const theme = useAppTheme();
  const sheetRef = useRef<BottomSheetModal>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [course, setCourse] = useState<SoWeSignCourse | null>(null);
  const [step, setStep] = useState<Step>('scan');
  // contenu du qr scanné en cours : indispensable, vérifié côté serveur avant l'envoi
  const [code, setCode] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [width, setWidth] = useState(0);
  // remonté pour effacer la signature
  const [padKey, setPadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // un qr lu une seule fois par ouverture
  const scanned = useRef(false);
  // dernier qr en échec : pas renvoyé en boucle tant qu'il reste devant l'appareil photo
  const failed = useRef<string | null>(null);

  useImperativeHandle(ref, () => ({
    open(next) {
      haptics('medium');
      scanned.current = false;
      failed.current = null;
      setCourse(next);
      setStep('scan');
      setCode(null);
      setStrokes([]);
      setPadKey((key) => key + 1);
      setError(null);
      sheetRef.current?.present();
      if (permission && !permission.granted && permission.canAskAgain) requestPermission();
    },
  }));

  // le qr affiché en cours prouve la présence : obligatoire, pas d'émargement sans
  async function onScanned(data: string) {
    if (scanned.current || !data || !course || data === failed.current) return;
    scanned.current = true;
    setStep('checking');
    setError(null);
    try {
      await verifyCourseCode(course, data);
      haptics('success');
      setCode(data);
      setStep('sign');
    } catch (e) {
      haptics('error');
      setError(sowesignErrorMessage(e));
      failed.current = data;
      scanned.current = false;
      setStep('scan');
    }
  }

  const onChange = useCallback((next: Point[][]) => setStrokes(next), []);

  function clear() {
    haptics('light');
    setPadKey((key) => key + 1);
  }

  async function send() {
    if (!course || !code || strokes.length === 0) return;
    setStep('sending');
    setError(null);
    try {
      await signCourse(course, signatureToPng(strokes, width, SIGNATURE_HEIGHT), code);
      haptics('success');
      setStep('done');
    } catch (e) {
      haptics('error');
      setError(sowesignErrorMessage(e));
      // qr refusé : on rescanne, pas de signature envoyée
      const refused = e instanceof Error && /QR/i.test(e.message);
      setStep(refused ? 'scan' : 'sign');
      if (refused) {
        failed.current = code;
        scanned.current = false;
        setCode(null);
      }
    }
  }

  function rescan() {
    haptics('light');
    scanned.current = false;
    failed.current = null;
    setCode(null);
    setError(null);
    setStep('scan');
  }

  const details = course
    ? `${course.title} · ${formatClock(new Date(course.start))}–${formatClock(new Date(course.end))}`
    : '';

  return (
    <Sheet sheetRef={sheetRef} locked={step === 'sign'}>
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text variant="titleLarge">
              {step === 'scan' || step === 'checking'
                ? 'Scanne le QR code'
                : step === 'done'
                  ? 'Présence enregistrée'
                  : 'Signe ta présence'}
            </Text>
            <Text variant="bodyMedium" numberOfLines={1} style={{ color: theme.colors.onSurfaceVariant }}>
              {details}
            </Text>
          </View>
          {step === 'sign' && (
            <IconButton
              icon="qrcode-scan"
              mode="contained-tonal"
              accessibilityLabel="Scanner à nouveau"
              style={{ margin: 0 }}
              onPress={rescan}
            />
          )}
        </View>

        {error && <Banner tone="error" icon="alert-circle-outline" text={error} />}

        {step === 'checking' && (
          <View style={{ height: SCANNER_HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <ActivityIndicator />
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              Vérification du QR code…
            </Text>
          </View>
        )}

        {step === 'scan' && (
          <Scanner
            granted={!!permission?.granted}
            canAsk={permission?.canAskAgain ?? true}
            onAsk={requestPermission}
            onScanned={onScanned}
          />
        )}

        {(step === 'sign' || step === 'sending') && (
          <>
            <SignaturePad key={padKey} onChange={onChange} onWidth={setWidth} />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Button mode="outlined" icon="eraser" style={{ flex: 1 }} disabled={step === 'sending'} onPress={clear}>
                Effacer
              </Button>
              <Button
                mode="contained"
                icon="send"
                style={{ flex: 1 }}
                loading={step === 'sending'}
                disabled={strokes.length === 0 || step === 'sending'}
                onPress={send}
              >
                Envoyer
              </Button>
            </View>
          </>
        )}

        {step === 'done' && (
          <View style={{ alignItems: 'center', gap: 12, paddingVertical: 16 }}>
            <Icon source="check-decagram" size={64} color={theme.colors.primary} />
            <Text variant="bodyMedium" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
              Ta signature a été envoyée à SoWeSign.
            </Text>
            <Button mode="contained-tonal" onPress={() => sheetRef.current?.dismiss()}>
              Fermer
            </Button>
          </View>
        )}
      </View>
    </Sheet>
  );
}

function Scanner({
  granted,
  canAsk,
  onAsk,
  onScanned,
}: {
  granted: boolean;
  canAsk: boolean;
  onAsk: () => void;
  onScanned: (data: string) => void;
}) {
  const theme = useAppTheme();
  const [lens, setLens] = useState<Lens>('wide');
  // le 0,5 n'apparaît que si l'appareil a un ultra grand-angle (ios)
  const [hasUltraWide, setHasUltraWide] = useState(false);

  if (!granted) {
    return (
      <View
        style={{
          height: SCANNER_HEIGHT,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 24,
          backgroundColor: theme.colors.elevation.level1,
        }}
      >
        <Icon source="camera-off-outline" size={40} color={theme.colors.onSurfaceVariant} />
        <Text variant="bodyMedium" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
          Le QR code affiché en cours est obligatoire pour émarger.
        </Text>
        <Button mode="contained" icon="camera" onPress={canAsk ? onAsk : () => Linking.openSettings()}>
          {canAsk ? "Autoriser l'appareil photo" : 'Ouvrir les réglages'}
        </Button>
      </View>
    );
  }

  const lenses: Lens[] = hasUltraWide ? ['ultra', 'wide', 'zoom'] : ['wide', 'zoom'];

  function pick(next: Lens) {
    if (next === lens) return;
    haptics('selection');
    setLens(next);
  }

  return (
    <View style={{ height: SCANNER_HEIGHT, borderRadius: 24, overflow: 'hidden', backgroundColor: '#000' }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        // caméra par défaut pour 1 et 2 : elle bascule seule en macro de près
        selectedLens={lens === 'ultra' ? ULTRA_WIDE : undefined}
        zoom={lens === 'zoom' ? ZOOM_2X : 0}
        onAvailableLensesChanged={({ lenses: available }) =>
          setHasUltraWide(available.some((item) => item.deviceType === ULTRA_WIDE))
        }
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => onScanned(data)}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          alignSelf: 'center',
          // remonté pour laisser la place aux boutons de zoom
          top: SCANNER_HEIGHT / 2 - 124,
          width: 200,
          height: 200,
          borderRadius: 24,
          borderWidth: 3,
          borderColor: '#ffffff',
          opacity: 0.8,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 12,
          alignSelf: 'center',
          flexDirection: 'row',
          gap: 4,
          padding: 4,
          borderRadius: 999,
          backgroundColor: 'rgba(0, 0, 0, 0.35)',
        }}
      >
        {lenses.map((item) => {
          const active = item === lens;
          const label = LENS_LABELS[item];
          return (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityLabel={`Zoom ${label}`}
              accessibilityState={{ selected: active }}
              onPress={() => pick(item)}
              style={{
                width: active ? 38 : 30,
                height: active ? 38 : 30,
                margin: active ? 0 : 4,
                borderRadius: 999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(0, 0, 0, 0.55)',
              }}
            >
              <Text
                style={{
                  color: active ? '#ffd60a' : '#ffffff',
                  fontSize: active ? 13 : 11,
                  fontWeight: '600',
                }}
              >
                {active ? `${label}×` : label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const LENS_LABELS: Record<Lens, string> = { ultra: '0,5', wide: '1', zoom: '2' };
