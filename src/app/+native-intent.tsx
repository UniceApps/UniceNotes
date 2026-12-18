import { emitDeepLink, isDeepLinkUrl, parseDeepLink } from '@/src/utils/deeplink';

// seuls nos liens sont suivis : un site ne peut pas ouvrir un autre écran (izly?link=…, unica-login…)
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (!isDeepLinkUrl(path)) return '/';
    const link = parseDeepLink(path);
    if (link) emitDeepLink(link);
    return null;
  } catch {
    return null;
  }
}
