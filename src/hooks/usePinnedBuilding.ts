import { useEffect, useState } from 'react';

import { storage } from '@/src/utils/storage';

// un seul niveau de l'arbre des salles épinglé : en tête de liste et ouvert par défaut
export function usePinnedBuilding() {
  // undefined tant que le stockage n'est pas lu
  const [key, setKey] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    storage
      .get('pinnedBuilding')
      .then(setKey)
      .catch(() => setKey(null));
  }, []);

  // true si épinglé ; en épingler un autre remplace le précédent
  function toggle(next: string): boolean {
    const pinned = key !== next;
    setKey(pinned ? next : null);
    if (pinned) storage.set('pinnedBuilding', next);
    else storage.remove('pinnedBuilding');
    return pinned;
  }

  return { key, toggle };
}
