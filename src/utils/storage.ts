import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';

// toutes les clés utilisées par l'app, voir .docs/DATA.md
export type StorageKey =
  | 'theme'
  | 'themeSeason'
  | 'themeBeforeSeason'
  | 'haptics'
  | 'holidays'
  | 'liveActivities'
  | 'liveActivityEnded'
  | 'notifications'
  | 'oobeCompleted'
  | 'releaseNotesVersion'
  | 'adeProjectOverride'
  | 'adeProjects'
  | 'favoriteRooms'
  | 'pinnedBuilding'
  | 'pinnedApps'
  | 'homeWidgets'
  | 'exams'
  | 'androidWidgetTimeline'
  | 'averageHistory'
  | 'androidAverageWidget'
  | 'izlyInviteDismissed'
  | 'setupInvitesDismissed'
  | 'pronoteUnavailable'
  | 'pronotePeriod'
  | 'izlyHome'
  | 'sowesignHome'
  | 'roomsTab'
  | 'secureStorageVersion'
  // mode bêta uniquement
  | 'pronoteJournal';

export type SecureKey = 'adeid' | 'izly' | 'pronote' | 'sowesign' | 'unica';

const SECURE_KEYS: SecureKey[] = ['adeid', 'izly', 'pronote', 'sowesign', 'unica'];

// 1 : trousseau limité à l'appareil (ni sauvegarde ni transfert)
const SECURE_STORAGE_VERSION = '1';

export const storage = {
  get: (key: StorageKey) => AsyncStorage.getItem(key),
  set: (key: StorageKey, value: string) => AsyncStorage.setItem(key, value),
  remove: (key: StorageKey) => AsyncStorage.removeItem(key),
  // le trousseau est vidé à part : pas de purge au prochain lancement
  clear: async () => {
    await AsyncStorage.clear();
    await AsyncStorage.setItem('secureStorageVersion', SECURE_STORAGE_VERSION);
  },
};

function nextActive(): Promise<void> {
  return new Promise((resolve) => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      subscription.remove();
      resolve();
    });
  });
}

const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

// trousseau iOS / keystore Android
export const secureStorage = {
  // trousseau illisible si iOS pré-lance l'app appareil verrouillé : on relit au premier plan
  get: (key: SecureKey) =>
    SecureStore.getItemAsync(key).catch(async (error) => {
      if (AppState.currentState === 'active') throw error;
      await nextActive();
      return SecureStore.getItemAsync(key);
    }),
  set: (key: SecureKey, value: string) => SecureStore.setItemAsync(key, value, SECURE_OPTIONS),
  remove: (key: SecureKey) => SecureStore.deleteItemAsync(key),
};

// le trousseau iOS survit à la désinstallation : purgé à la première ouverture, sinon réécrit pour rester sur l'appareil
export async function prepareSecureStorage(): Promise<void> {
  if ((await storage.get('secureStorageVersion')) === SECURE_STORAGE_VERSION) return;
  const firstLaunch = (await AsyncStorage.getAllKeys()).length === 0;
  await Promise.all(
    SECURE_KEYS.map(async (key) => {
      if (firstLaunch) return secureStorage.remove(key);
      const value = await secureStorage.get(key);
      if (value !== null) await secureStorage.set(key, value);
    }),
  );
  await storage.set('secureStorageVersion', SECURE_STORAGE_VERSION);
}
