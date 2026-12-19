// Yarıda kalan günlük oturumların db.sessions'a kaydı (uygulama kapanırsa kaldığı yerden devam).
import { db } from '../db/schema';
import type { SavedSession } from '../db/types';
import { isLearnState, type LearnState } from './learnSession';
import { isReviewState, type ReviewState } from './reviewSession';

export type SessionKind = 'learn' | 'review';
type StateOf<K extends SessionKind> = K extends 'learn' ? LearnState : ReviewState;

export async function saveSession(state: LearnState | ReviewState, now: number = Date.now()): Promise<void> {
  const row: SavedSession = { key: state.kind, day: state.day, state, updatedAt: now };
  await db.sessions.put(row);
}

export async function clearSession(kind: SessionKind): Promise<void> {
  await db.sessions.delete(kind);
}

function validFor<K extends SessionKind>(kind: K, row: SavedSession | undefined, today: number): StateOf<K> | null {
  if (!row || row.day !== today) return null;
  const st = row.state;
  if (kind === 'learn' ? isLearnState(st) : isReviewState(st)) {
    const s = st as StateOf<K>;
    return s.day === today ? s : null;
  }
  return null;
}

/**
 * Bugüne ait kayıtlı oturumu getirir. Başka güne ait ya da bozuk kayıt silinir
 * (eski günün planı geçersizdir; kartlar yerinde kalır, yeniden seçilir).
 */
export async function loadSession<K extends SessionKind>(kind: K, today: number): Promise<StateOf<K> | null> {
  const row = await db.sessions.get(kind);
  const s = validFor(kind, row, today);
  if (!s && row) await db.sessions.delete(kind);
  return s;
}

/** Salt okunur (liveQuery içinde kullanılabilir): bugüne ait geçerli kayıtlı oturum varsa döndürür. */
export async function peekSession<K extends SessionKind>(kind: K, today: number): Promise<StateOf<K> | null> {
  return validFor(kind, await db.sessions.get(kind), today);
}
