import { requireOptionalNativeModule } from 'expo';

const WebData = requireOptionalNativeModule<{ clear(): Promise<void> }>('WebData');

// sessions des services ouverts dans l'app (cas, outlook, moodle…), absent d'un build sans le module
export function clearWebData(): Promise<void> {
  return WebData?.clear().catch(() => {}) ?? Promise.resolve();
}
