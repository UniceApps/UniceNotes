import { createContext, useContext, useState, type ReactNode } from 'react';

import { resetExams } from '@/src/hooks/useExams';
import { logoutIzly } from '@/src/hooks/useIzly';
import { resetPinnedApps } from '@/src/hooks/usePinnedApps';
import { clearCalendarCache } from '@/src/services/calendar-cache';
import { clearWebSession } from '@/src/services/webSession';
import { resetTheme } from '@/src/theme';
import { setHapticsEnabled } from '@/src/utils/haptics';
import { secureStorage, storage } from '@/src/utils/storage';

export interface Settings {
  // numéro étudiant ou cursus (suffixe -VET), null tant que l'edt n'est pas configuré
  adeid: string | null;
  haptics: boolean;
  holidays: boolean;
  liveActivities: boolean;
  notifications: boolean;
  oobeCompleted: boolean;
}

interface SettingsContextValue extends Settings {
  setAdeid: (adeid: string) => void;
  setHaptics: (on: boolean) => void;
  setHolidays: (on: boolean) => void;
  setLiveActivities: (on: boolean) => void;
  setNotifications: (on: boolean) => void;
  setOobeCompleted: (done: boolean) => void;
  clearAllData: () => Promise<void>;
}

const DEFAULT_SETTINGS: Settings = {
  adeid: null,
  haptics: true,
  holidays: true,
  liveActivities: true,
  notifications: true,
  oobeCompleted: false,
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

// lu une seule fois, avant le premier rendu (voir app/_layout.tsx)
export async function loadSettings(): Promise<Settings> {
  const [adeid, haptics, holidays, liveActivities, notifications, oobeCompleted] = await Promise.all([
    secureStorage.get('adeid'),
    storage.get('haptics'),
    storage.get('holidays'),
    storage.get('liveActivities'),
    storage.get('notifications'),
    storage.get('oobeCompleted'),
  ]);

  // "demo" : ancien marqueur « non configuré » des versions < 3.4
  const code = adeid && adeid !== 'demo' ? adeid : null;
  setHapticsEnabled(haptics !== 'false');

  return {
    adeid: code,
    haptics: haptics !== 'false',
    holidays: holidays !== 'false',
    liveActivities: liveActivities !== 'false',
    notifications: notifications !== 'false',
    // un edt déjà configuré vient d'une version sans configuration initiale
    oobeCompleted: oobeCompleted === 'true' || code !== null,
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
      if (done) storage.set('oobeCompleted', 'true');
      else storage.remove('oobeCompleted');
    },

    async clearAllData() {
      // connexions aux services de l'ENT comprises
      await Promise.all([secureStorage.remove('adeid'), storage.clear(), clearWebSession(), logoutIzly()]);
      clearCalendarCache();
      resetTheme();
      resetPinnedApps();
      resetExams();
      setHapticsEnabled(true);
      setSettings(DEFAULT_SETTINGS);
    },
  };

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used within SettingsProvider');
  return context;
}
