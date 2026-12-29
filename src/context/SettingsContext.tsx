import { createContext, useContext, useState, type ReactNode } from 'react';

import { OOBE_VERSION } from '@/src/constants/config';
import { resetExams } from '@/src/hooks/useExams';
import { logoutIzly } from '@/src/hooks/useIzly';
import { resetHomeWidgets } from '@/src/hooks/useHomeWidgets';
import { logoutSoWeSign } from '@/src/hooks/useSoWeSign';
import { resetPinnedApps } from '@/src/hooks/usePinnedApps';
import { signOutUnica } from '@/src/hooks/useUnica';
import { clearCalendarCache } from '@/src/services/calendar-cache';
import { resetTheme } from '@/src/theme';
import { setHapticsEnabled } from '@/src/utils/haptics';
import { secureStorage, storage } from '@/src/utils/storage';

export interface Settings {
  // numéro étudiant ou cursus (suffixe -VET), null tant que l'edt n'est pas configuré
  adeid: string | null;
  haptics: boolean;
  holidays: boolean;
  // tuile izly (qr code ou invitation) sur l'accueil
  izlyHome: boolean;
  liveActivities: boolean;
  notifications: boolean;
  // configuration initiale faite dans sa version actuelle (OOBE_VERSION)
  oobeCompleted: boolean;
  // onglet salles libres à la place des notes (hors polytech)
  roomsTab: boolean;
  // raccourci d'émargement (ou invitation) sowesign sur l'accueil
  sowesignHome: boolean;
}

interface SettingsContextValue extends Settings {
  setAdeid: (adeid: string) => void;
  setHaptics: (on: boolean) => void;
  setHolidays: (on: boolean) => void;
  setIzlyHome: (on: boolean) => void;
  setLiveActivities: (on: boolean) => void;
  setNotifications: (on: boolean) => void;
  setOobeCompleted: (done: boolean) => void;
  setRoomsTab: (on: boolean) => void;
  setSowesignHome: (on: boolean) => void;
  clearAllData: () => Promise<void>;
}

const DEFAULT_SETTINGS: Settings = {
  adeid: null,
  haptics: true,
  holidays: true,
  izlyHome: true,
  liveActivities: true,
  notifications: true,
  oobeCompleted: false,
  roomsTab: false,
  sowesignHome: true,
};

// lu hors de React par l'ouverture des services de l'ENT : un onglet masqué ne s'ouvre pas
let roomsTabEnabled = false;
export const isGradesTabHidden = () => roomsTabEnabled;

const SettingsContext = createContext<SettingsContextValue | null>(null);

// lu une seule fois, avant le premier rendu (voir app/_layout.tsx)
export async function loadSettings(): Promise<Settings> {
  const [adeid, haptics, holidays, izlyHome, liveActivities, notifications, oobeCompleted, roomsTab, sowesignHome] =
    await Promise.all([
      // trousseau illisible : l'app s'ouvre quand même, l'edt est à reconfigurer
      secureStorage.get('adeid').catch(() => null),
      storage.get('haptics'),
      storage.get('holidays'),
      storage.get('izlyHome'),
      storage.get('liveActivities'),
      storage.get('notifications'),
      storage.get('oobeCompleted'),
      storage.get('roomsTab'),
      storage.get('sowesignHome'),
    ]);

  // "demo" : ancien marqueur « non configuré » des versions < 3.4
  const code = adeid && adeid !== 'demo' ? adeid : null;
  setHapticsEnabled(haptics !== 'false');
  roomsTabEnabled = roomsTab === 'true';
  // "true" : version 1, d'avant le numéro de version
  const oobeVersion = oobeCompleted === 'true' ? 1 : Number(oobeCompleted) || 0;

  return {
    adeid: code,
    haptics: haptics !== 'false',
    holidays: holidays !== 'false',
    izlyHome: izlyHome !== 'false',
    liveActivities: liveActivities !== 'false',
    notifications: notifications !== 'false',
    oobeCompleted: oobeVersion >= OOBE_VERSION,
    roomsTab: roomsTabEnabled,
    sowesignHome: sowesignHome !== 'false',
  };
}

// chaque réglage est enregistré dès qu'il change
export function SettingsProvider({ initial, children }: { initial: Settings; children: ReactNode }) {
  const [settings, setSettings] = useState(initial);

  const update = (patch: Partial<Settings>) => setSettings((current) => ({ ...current, ...patch }));

  const value: SettingsContextValue = {
    ...settings,

    setAdeid(adeid) {
      update({ adeid });
      secureStorage.set('adeid', adeid);
    },

    setHaptics(on) {
      update({ haptics: on });
      setHapticsEnabled(on);
      storage.set('haptics', String(on));
    },

    setHolidays(on) {
      update({ holidays: on });
      storage.set('holidays', String(on));
    },

    setIzlyHome(on) {
      update({ izlyHome: on });
      storage.set('izlyHome', String(on));
    },

    setSowesignHome(on) {
      update({ sowesignHome: on });
      storage.set('sowesignHome', String(on));
    },

    setLiveActivities(on) {
      update({ liveActivities: on });
      storage.set('liveActivities', String(on));
    },

    setNotifications(on) {
      update({ notifications: on });
      storage.set('notifications', String(on));
    },

    setOobeCompleted(done) {
      update({ oobeCompleted: done });
      if (done) storage.set('oobeCompleted', String(OOBE_VERSION));
      else storage.remove('oobeCompleted');
    },

    setRoomsTab(on) {
      update({ roomsTab: on });
      roomsTabEnabled = on;
      storage.set('roomsTab', String(on));
    },

    async clearAllData() {
      // connexions aux services de l'ENT comprises
      const results = await Promise.allSettled([
        secureStorage.remove('adeid'),
        storage.clear(),
        logoutIzly(),
        logoutSoWeSign(),
        signOutUnica(),
      ]);
      clearCalendarCache();
      resetTheme();
      resetPinnedApps();
      resetHomeWidgets();
      resetExams();
      setHapticsEnabled(true);
      roomsTabEnabled = false;
      setSettings(DEFAULT_SETTINGS);
      // un échec n'empêche pas le reste, mais il est signalé
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
    },
  };

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used within SettingsProvider');
  return context;
}
