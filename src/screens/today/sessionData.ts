// Oturum ekranları için kayıt içeriği ve çeldirici havuzları.
import { db } from '../../db/schema';
import type { Entry } from '../../db/types';
import type { SessionCardRef } from '../../srs/sessionTypes';

export interface SessionData {
  entries: Map<string, Entry>;
  /** Çoktan seçmeli şıklar için havuz: aynı set (en az 4 kayıt varsa), yoksa tüm setler */
  poolFor: (deckId: string) => Entry[];
  /** Kaydı silinmiş kartlar */
  missing: string[];
}

export async function loadSessionData(refs: SessionCardRef[]): Promise<SessionData> {
  const all = await db.entries.toArray();
  const byId = new Map(all.map((e) => [e.id, e]));
  const byDeck = new Map<string, Entry[]>();
  for (const e of all) {
    const list = byDeck.get(e.deckId);
    if (list) list.push(e);
    else byDeck.set(e.deckId, [e]);
  }
  return {
    entries: byId,
    poolFor: (deckId) => {
      const own = byDeck.get(deckId) ?? [];
      return own.length >= 4 ? own : all;
    },
    missing: refs.filter((r) => !byId.has(r.entryId)).map((r) => r.cardId),
  };
}
