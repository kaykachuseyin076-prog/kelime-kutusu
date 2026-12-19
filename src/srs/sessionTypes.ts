// Oturumların ortak tipleri ve yardımcıları. Durumlar düz JSON'dur (db.sessions'a yazılır).
import type { Card, Direction } from '../db/types';

/** Oturumdaki bir kartın referansı. İçerik (en/tr) ekranda güncel olarak okunur. */
export interface SessionCardRef {
  cardId: string;
  entryId: string;
  deckId: string;
  dir: Direction;
}

export function toCardRef(c: Pick<Card, 'id' | 'entryId' | 'deckId' | 'dir'>): SessionCardRef {
  return { cardId: c.id, entryId: c.entryId, deckId: c.deckId, dir: c.dir };
}

export type Rng = () => number;

/** Fisher–Yates; yeni dizi döndürür. */
export function shuffled<T>(arr: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Karıştırır; ilk eleman `avoidFirst` ise (ve başka seçenek varsa) onu öne koymaz — art arda aynı kart gelmesin. */
export function shuffledAvoiding(ids: readonly string[], avoidFirst: string | null | undefined, rng: Rng = Math.random): string[] {
  const out = shuffled(ids, rng);
  if (avoidFirst != null && out.length > 1 && out[0] === avoidFirst) {
    const j = 1 + Math.floor(rng() * (out.length - 1));
    [out[0], out[j]] = [out[j], out[0]];
  }
  return out;
}

export interface SessionProgress {
  /** İlerleme çubuğu için */
  done: number;
  total: number;
  /** Üst çubuktaki etiket, ör. "Tur 2/3 · Kontrol" */
  label: string;
  /** Sağdaki sayaç, ör. "5/20" */
  counter: string;
}
