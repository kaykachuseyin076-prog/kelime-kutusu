import type { Direction, Entry } from '../db/types';

export type Lang = 'en' | 'tr';

export interface CardFaces {
  front: string;
  back: string;
  frontLang: Lang;
  backLang: Lang;
}

/** Bir kaydın verilen yöndeki ön/arka yüzü. en-tr: önde İngilizce. */
export function facesFor(entry: Pick<Entry, 'en' | 'tr'>, dir: Direction): CardFaces {
  return dir === 'en-tr'
    ? { front: entry.en, back: entry.tr, frontLang: 'en', backLang: 'tr' }
    : { front: entry.tr, back: entry.en, frontLang: 'tr', backLang: 'en' };
}

export const LANG_LABEL: Record<Lang, string> = { en: 'İNGİLİZCE', tr: 'TÜRKÇE' };
