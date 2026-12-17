import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BottomSheetModalProvider, type BottomSheetModal } from '@gorhom/bottom-sheet';
import { Button } from 'react-native-paper';

import { useAppTheme } from '@/src/theme';

import { Sheet } from './Sheet';
import { SheetContent } from './SheetContent';

export interface AlertButton {
  text: string;
  // cancel : bouton tonal en dernier ; destructive : bouton rouge
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface AlertOptions {
  title: string;
  message?: string;
  icon?: string;
  // contenu libre entre le texte et les boutons
  content?: ReactNode;
  // un seul bouton OK par défaut
  buttons?: AlertButton[];
  // alerte spontanée (pas après un appui) : s'empile sur une feuille déjà ouverte sans la fermer
  stack?: boolean;
}

// hôtes montés, le dernier (modale ouverte) affiche l'alerte
const hosts: ((options: AlertOptions) => void)[] = [];

// remplace Alert.alert : feuille du bas avec les mêmes boutons
export function showAlert(options: AlertOptions): void {
  const host = hosts.at(-1);
  if (host) host(options);
  else console.warn('showAlert sans AlertHost', options.title);
}

// à monter une fois sous BottomSheetModalProvider
export function AlertHost() {
  const theme = useAppTheme();
  const sheetRef = useRef<BottomSheetModal>(null);
  const [alert, setAlert] = useState<AlertOptions | null>(null);
  // bouton choisi, lancé une fois la feuille fermée pour ne pas ouvrir une feuille par-dessus
  const pressed = useRef<AlertButton | null>(null);

  useEffect(() => {
    const host = (options: AlertOptions) => setAlert(options);
    hosts.push(host);
    return () => {
      hosts.splice(hosts.indexOf(host), 1);
    };
  }, []);

  useEffect(() => {
    if (alert) sheetRef.current?.present();
  }, [alert]);

  const buttons: AlertButton[] = alert?.buttons?.length ? alert.buttons : [{ text: 'OK' }];

  function press(button: AlertButton) {
    pressed.current = button;
    sheetRef.current?.dismiss();
  }

  // feuille glissée vers le bas : bouton annuler, ou le seul bouton
  function closed() {
    const button =
      pressed.current ?? buttons.find((item) => item.style === 'cancel') ?? (buttons.length === 1 ? buttons[0] : null);
    pressed.current = null;
    button?.onPress?.();
  }

  const actions = buttons.filter((button) => button.style !== 'cancel');
  const cancels = buttons.filter((button) => button.style === 'cancel');
  const destructive = actions.some((button) => button.style === 'destructive');

  return (
    <Sheet sheetRef={sheetRef} onClose={closed} stack={alert?.stack}>
      {alert && (
        <SheetContent
          icon={alert.icon ?? (destructive ? 'alert-outline' : 'information-outline')}
          tone={destructive ? 'error' : 'primary'}
          title={alert.title}
          text={alert.message}
        >
          {alert.content}
          {actions.map((button, index) => (
            <Button
              key={button.text}
              mode={index === 0 ? 'contained' : 'contained-tonal'}
              buttonColor={button.style === 'destructive' ? theme.colors.error : undefined}
              textColor={button.style === 'destructive' ? theme.colors.onError : undefined}
              onPress={() => press(button)}
            >
              {button.text}
            </Button>
          ))}
          {cancels.map((button) => (
            <Button key={button.text} mode="contained-tonal" onPress={() => press(button)}>
              {button.text}
            </Button>
          ))}
        </SheetContent>
      )}
    </Sheet>
  );
}

// modale native iOS : les feuilles de la racine restent dessous, elle a son propre hôte (pas de GestureHandlerRootView : sur android il capte tous les appuis)
export function ModalAlertHost() {
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <BottomSheetModalProvider>
        <AlertHost />
      </BottomSheetModalProvider>
    </View>
  );
}
