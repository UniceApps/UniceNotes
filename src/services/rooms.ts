import { File, Paths } from 'expo-file-system';

import type { AdeRoom, RoomsSnapshot } from '@/src/types';
import { parseBookings, parseRooms } from '@/src/utils/ade-xml';
import { withTimeout } from '@/src/utils/network';
import { getParisClock } from '@/src/utils/rooms';

import { adeRequest, closeSession, getCurrentProject, openSession } from './ade';

// ADE ne compresse pas ses réponses : les événements d'une journée pèsent environ 2 Mo
const ROOMS_TIMEOUT_MS = 20000;

// l'arbre des salles change rarement : gardé en mémoire et une semaine sur l'appareil
let roomsCache: { projectId: string; rooms: AdeRoom[] } | null = null;
const ROOMS_FILE = new File(Paths.document, 'rooms.json');
const ROOMS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

async function readSavedRooms(projectId: string): Promise<AdeRoom[] | null> {
  try {
    const saved = JSON.parse(await ROOMS_FILE.text());
    const fresh = saved?.projectId === projectId && Date.now() - saved.savedAt < ROOMS_MAX_AGE_MS;
    return fresh && Array.isArray(saved.rooms) && saved.rooms.length > 0 ? saved.rooms : null;
  } catch {
    return null;
  }
}

function saveRooms(projectId: string, rooms: AdeRoom[]): void {
  try {
    ROOMS_FILE.write(JSON.stringify({ projectId, savedAt: Date.now(), rooms }));
  } catch {
    // stockage plein : retéléchargé au prochain lancement
  }
}

async function fetchSnapshot(projectId: string, signal: AbortSignal): Promise<RoomsSnapshot | null> {
  const sessionId = await openSession(signal);
  if (!sessionId) return null;

  try {
    const clock = getParisClock();

    // getResources et getEvents ne répondent qu'une fois le projet choisi pour la session
    const project = await adeRequest(sessionId, { function: 'setProject', projectId }, signal);
    if (!project.includes('<setProject')) return null;

    let rooms = roomsCache?.projectId === projectId ? roomsCache.rooms : await readSavedRooms(projectId);
    if (rooms) roomsCache = { projectId, rooms };
    else {
      // detail=4 : ajoute isGroup, qui distingue les dossiers (campus, bâtiments) des salles
      const resources = await adeRequest(
        sessionId,
        { function: 'getResources', category: 'classroom', detail: '4' },
        signal,
      );
      rooms = parseRooms(resources);
      if (rooms.length === 0) return null;
      roomsCache = { projectId, rooms };
      saveRooms(projectId, rooms);
    }

    // toutes les réservations du jour en une requête
    const events = await adeRequest(sessionId, { function: 'getEvents', date: clock.apiDate, detail: '8' }, signal);
    const bookings = parseBookings(events, clock.eventDate);
    return { rooms, bookings, date: clock.eventDate, fetchedAt: Date.now() };
  } finally {
    closeSession(sessionId);
  }
}

// null si ADE est indisponible ou renvoie des données inexploitables
export async function loadRoomsSnapshot(): Promise<RoomsSnapshot | null> {
  const project = await getCurrentProject();
  if (!project) return null;
  return withTimeout(ROOMS_TIMEOUT_MS, (signal) => fetchSnapshot(project.id, signal));
}
