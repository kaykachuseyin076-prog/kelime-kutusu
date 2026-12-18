// Kelime Kutusu — ortak veri tipleri. Tüm modüller bu sözleşmeyi kullanır.

export type Direction = 'en-tr' | 'tr-en';

/** Leitner kutuları. 'new' = henüz tanışılmadı. */
export type Box = 'new' | 'day' | 'week' | 'month' | 'learned';

export const BOX_ORDER: Box[] = ['new', 'day', 'week', 'month', 'learned'];

export const BOX_LABELS: Record<Box, string> = {
  new: 'Yeni',
  day: '1 Gün',
  week: '1 Hafta',
  month: '1 Ay',
  learned: 'Öğrenildi',
};

export interface Folder {
  id: string;
  name: string;
  createdAt: number;
}

export interface Deck {
  id: string;
  name: string;
  description?: string;
  folderId?: string | null;
  /** Günlük çalışmaya (Bugün ekranı) dahil mi? */
  inDaily: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Bir kelime/kalıp kaydı. Her kayıttan iki kart (yön başına bir) üretilir. */
export interface Entry {
  id: string;
  deckId: string;
  /** İngilizce taraf, ör. "give up" */
  en: string;
  /** Türkçe taraf, ör. "vazgeçmek, bırakmak" */
  tr: string;
  /** İsteğe bağlı örnek cümle (genelde İngilizce) */
  example?: string;
  /** İsteğe bağlı not */
  note?: string;
  starred: boolean;
  /** Set içindeki sıra (0'dan başlar) */
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** Bir kaydın bir yöndeki Leitner durumu. id = `${entryId}:${dir}` */
export interface Card {
  id: string;
  entryId: string;
  deckId: string;
  dir: Direction;
  box: Box;
  /** Gün numarası (bkz. srs/day.ts dayNumber). box==='new' iken null. */
  due: number | null;
  /** İlk tanışma günü (gün numarası) */
  introducedDay?: number | null;
  lastReviewedDay?: number | null;
  reviews: number;
  lapses: number;
  /** Ayarlarda bu yön kapatılırsa true olur; silinmez. */
  suspended: boolean;
  /** Yeni kart sırası için: deck oluşturma zamanı * 1e6 + entry.order*2 + (dir==='tr-en'?1:0) */
  sortKey: number;
}

export type ReviewKind = 'learn' | 'review';
export type ReviewResult = 'correct' | 'wrong';

export interface ReviewLog {
  id?: number;
  cardId: string;
  entryId: string;
  deckId: string;
  ts: number;
  day: number;
  kind: ReviewKind;
  result: ReviewResult;
  fromBox: Box;
  toBox: Box;
}

export type AnswerMode = 'flip' | 'choice' | 'type' | 'mixed';
export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  key: 'app';
  /** Günlük yeni kart sayısı (kart bazında; bir kelime iki karttır) */
  dailyNewLimit: number;
  /** Yeni kart oturumundaki tur sayısı (1. tur tanışma, 2. tur kontrol, 3+ pekiştirme). Min 2. */
  learnRounds: number;
  /** Kontrol/tekrar sırasında cevap biçimi */
  answerMode: AnswerMode;
  /** Kutu aralıkları (gün) */
  intervals: { day: number; week: number; month: number };
  /** Öğrenildi kutusundaki kartlar kaç günde bir kontrol edilsin? null = hiç */
  learnedRecheckDays: number | null;
  /** Hangi yönler çalışılsın */
  directions: 'both' | 'en-tr' | 'tr-en';
  /** Bir kelimenin iki yönü arasında en az kaç gün olsun (yeni kart tanıştırmada) */
  siblingSpacingDays: number;
  newCardOrder: 'inOrder' | 'random';
  /** Gün değişim saati (0-23). 4 => gece 04:00'e kadar önceki gün sayılır */
  dayStartHour: number;
  /** Günlük tekrar üst sınırı; null = sınırsız */
  maxReviewsPerDay: number | null;
  /** Kart açılınca İngilizceyi otomatik seslendir */
  autoSpeak: boolean;
  speechRate: number;
  theme: Theme;
  reminderEnabled: boolean;
  /** "HH:MM" */
  reminderTime: string;
}

export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  dailyNewLimit: 20,
  learnRounds: 3,
  answerMode: 'flip',
  intervals: { day: 1, week: 7, month: 30 },
  learnedRecheckDays: 90,
  directions: 'both',
  siblingSpacingDays: 1,
  newCardOrder: 'inOrder',
  dayStartHour: 4,
  maxReviewsPerDay: null,
  autoSpeak: false,
  speechRate: 0.9,
  theme: 'system',
  reminderEnabled: false,
  reminderTime: '20:00',
};

/** Yarıda kalan oturumu kaydetmek için (uygulama kapanırsa devam edilir) */
export interface SavedSession {
  key: 'learn' | 'review';
  day: number;
  /** Oturum modülünün (srs/session.ts) serileştirdiği durum */
  state: unknown;
  updatedAt: number;
}

export interface MetaRow {
  key: string;
  value: unknown;
}
