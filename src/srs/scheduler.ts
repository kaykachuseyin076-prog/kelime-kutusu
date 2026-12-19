// Leitner kutu geçişleri (SPEC §3 tablosu). Saf fonksiyonlar; veritabanına dokunmaz.
import type { Box, Card, ReviewResult, Settings } from '../db/types';

/** Tanışılmış kartların kutuları ('new' dışındakiler). */
export type StudyBox = Exclude<Box, 'new'>;

export const STUDY_BOXES: StudyBox[] = ['day', 'week', 'month', 'learned'];

export type IntervalSettings = Pick<Settings, 'intervals' | 'learnedRecheckDays'>;

/** Bildi → bir üst kutu. learned en üsttür. 'new' (yedek durum) → week. */
export function promoteBox(box: Box): StudyBox {
  switch (box) {
    case 'new':
      return 'week';
    case 'day':
      return 'week';
    case 'week':
      return 'month';
    case 'month':
    case 'learned':
      return 'learned';
  }
}

/** Kutunun tekrar aralığı (gün). learned için learnedRecheckDays; null = bir daha sorulmaz. En az 1 gün. */
export function intervalFor(box: StudyBox, settings: IntervalSettings): number | null {
  const raw = box === 'learned' ? settings.learnedRecheckDays : settings.intervals[box];
  if (raw == null) return null;
  if (!Number.isFinite(raw)) return box === 'learned' ? null : 1;
  return Math.max(1, Math.round(raw));
}

/** Kart bu kutuya konursa vadesi (gün numarası) ne olur? */
export function dueFor(box: StudyBox, settings: IntervalSettings, today: number): number | null {
  const iv = intervalFor(box, settings);
  return iv == null ? null : today + iv;
}

/** Yeni kart oturumunda kontrol turu sonucu → önerilen kutu (bildi → 1 Hafta, bilemedi → 1 Gün). */
export function boxForLearnResult(result: ReviewResult): StudyBox {
  return result === 'correct' ? 'week' : 'day';
}

/** Tekrar oturumunda ilk cevaba göre önerilen kutu (tablo). */
export function boxForReviewResult(fromBox: Box, result: ReviewResult): StudyBox {
  return result === 'correct' ? promoteBox(fromBox) : 'day';
}

export interface ReviewTransition {
  box: StudyBox;
  due: number | null;
  lapses: number;
}

/**
 * Tekrar cevabına göre kartın yeni durumu (SPEC §3 tablosu):
 *  day→week(+7) / week→month(+30) / month→learned(+90|null) / learned→learned(+90|null);
 *  bilemedi → day (+1), lapses++.
 */
export function nextBoxAfterReview(
  card: Pick<Card, 'box' | 'lapses'>,
  result: ReviewResult,
  settings: IntervalSettings,
  today: number,
): ReviewTransition {
  const box = boxForReviewResult(card.box, result);
  return {
    box,
    due: dueFor(box, settings, today),
    lapses: (card.lapses ?? 0) + (result === 'wrong' ? 1 : 0),
  };
}

/** Kısa açıklama: "Yarın", "7 gün sonra", "Bir daha sorulmaz". */
export function intervalLabel(box: StudyBox, settings: IntervalSettings): string {
  const iv = intervalFor(box, settings);
  if (iv == null) return 'Bir daha sorulmaz';
  if (iv === 1) return 'Yarın tekrar';
  return `${iv} gün sonra tekrar`;
}
