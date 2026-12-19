// İstatistik ekranının saf hesapları: günlük toplamlar, seri, ısı haritası, son 7 gün,
// gelecek 7 gün tahmini, kutu dağılımı ve en çok zorlanılan kelimeler. Birim testli.
import { BOX_ORDER, type Box, type Card, type ReviewLog } from '../db/types';

export const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export const MONTHS_LONG = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
/** Pazartesiden başlayarak */
export const WEEKDAYS_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export const WEEKDAYS_LONG = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

const MS_PER_DAY = 86_400_000;

/** Gün numarasının haftadaki yeri, Pazartesi = 0 … Pazar = 6. (Gün 0 = 1 Ocak 1970, Perşembe.) */
export function weekdayMonFirst(day: number): number {
  return (((day + 3) % 7) + 7) % 7;
}

function utc(day: number): Date {
  return new Date(day * MS_PER_DAY);
}

export function monthOf(day: number): number {
  return utc(day).getUTCMonth();
}

/** "18 Aralık Cuma" */
export function dayLabel(day: number): string {
  const d = utc(day);
  return `${d.getUTCDate()} ${MONTHS_LONG[d.getUTCMonth()]} ${WEEKDAYS_LONG[weekdayMonFirst(day)]}`;
}

// ---------------------------------------------------------------- günlük toplamlar

export interface DayStat {
  total: number;
  correct: number;
  wrong: number;
  /** Yeni kart oturumunda tanışılan (kind='learn') */
  learn: number;
}

export interface ReviewAgg {
  byDay: Map<number, DayStat>;
  /** Kayıt başına yanlış cevap sayısı */
  wrongByEntry: Map<string, number>;
  /** Kayıt başına toplam cevap */
  totalByEntry: Map<string, number>;
  totalAnswers: number;
}

type LogLike = Pick<ReviewLog, 'day' | 'result' | 'kind' | 'entryId'>;

export function aggregateReviews(reviews: Iterable<LogLike>): ReviewAgg {
  const byDay = new Map<number, DayStat>();
  const wrongByEntry = new Map<string, number>();
  const totalByEntry = new Map<string, number>();
  let totalAnswers = 0;
  for (const r of reviews) {
    totalAnswers++;
    let d = byDay.get(r.day);
    if (!d) {
      d = { total: 0, correct: 0, wrong: 0, learn: 0 };
      byDay.set(r.day, d);
    }
    d.total++;
    if (r.result === 'correct') d.correct++;
    else d.wrong++;
    if (r.kind === 'learn') d.learn++;
    totalByEntry.set(r.entryId, (totalByEntry.get(r.entryId) ?? 0) + 1);
    if (r.result === 'wrong') wrongByEntry.set(r.entryId, (wrongByEntry.get(r.entryId) ?? 0) + 1);
  }
  return { byDay, wrongByEntry, totalByEntry, totalAnswers };
}

// ---------------------------------------------------------------- seri

export interface Streaks {
  /** Bugün çalışıldıysa bugün dahil, değilse dünden geriye (srs/stats getStreak ile aynı kural) */
  current: number;
  longest: number;
  /** Çalışılan toplam gün */
  totalDays: number;
  /** Bugün çalışıldı mı */
  today: boolean;
}

export function computeStreaks(days: Iterable<number>, today: number): Streaks {
  const set = new Set<number>();
  for (const d of days) if (d <= today) set.add(d);
  let current = 0;
  for (let d = set.has(today) ? today : today - 1; set.has(d); d--) current++;
  let longest = 0;
  for (const d of set) {
    if (set.has(d - 1)) continue; // serinin başı değil
    let n = 0;
    while (set.has(d + n)) n++;
    if (n > longest) longest = n;
  }
  return { current, longest: Math.max(longest, current), totalDays: set.size, today: set.has(today) };
}

// ---------------------------------------------------------------- ısı haritası

export interface HeatCell {
  day: number;
  count: number;
  /** 0 = hiç, 1–4 = az→çok */
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
}

export interface Heatmap {
  /** Sütunlar (haftalar) eskiden yeniye; her sütun Pazartesi→Pazar 7 hücre */
  weeks: HeatCell[][];
  /** Ay etiketleri: sütun dizini + kısa ay adı */
  months: { col: number; label: string }[];
  max: number;
  total: number;
  activeDays: number;
}

export function levelFor(count: number, max: number): HeatCell['level'] {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) as HeatCell['level'];
}

/** GitHub tarzı, Pazartesi başlangıçlı ısı haritası; son sütun bugünün haftası. */
export function buildHeatmap(countOf: (day: number) => number, today: number, weeks = 12): Heatmap {
  const start = today - weekdayMonFirst(today) - 7 * (weeks - 1);
  let max = 0;
  let total = 0;
  let activeDays = 0;
  const raw: { day: number; count: number }[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: { day: number; count: number }[] = [];
    for (let i = 0; i < 7; i++) {
      const day = start + w * 7 + i;
      const count = day <= today ? countOf(day) : 0;
      if (count > max) max = count;
      total += count;
      if (count > 0) activeDays++;
      col.push({ day, count });
    }
    raw.push(col);
  }
  const weeksOut = raw.map((col) => col.map((c) => ({ ...c, level: levelFor(c.count, max), future: c.day > today })));

  // Ay etiketi: ayın 1'ini içeren sütunda. İlk etiket 3. sütundan sonraysa ilk sütuna o ayın adı.
  const months: { col: number; label: string }[] = [];
  raw.forEach((col, i) => {
    const first = col.find((c) => utc(c.day).getUTCDate() === 1);
    if (first) months.push({ col: i, label: MONTHS_SHORT[monthOf(first.day)] });
  });
  if (!months.length || months[0].col > 2) months.unshift({ col: 0, label: MONTHS_SHORT[monthOf(start)] });
  return { weeks: weeksOut, months, max, total, activeDays };
}

// ---------------------------------------------------------------- son günler / gelecek günler

export interface DayBar {
  day: number;
  correct: number;
  wrong: number;
  total: number;
}

export function lastDays(byDay: Map<number, DayStat>, today: number, n = 7): DayBar[] {
  const out: DayBar[] = [];
  for (let d = today - n + 1; d <= today; d++) {
    const s = byDay.get(d);
    out.push({ day: d, correct: s?.correct ?? 0, wrong: s?.wrong ?? 0, total: s?.total ?? 0 });
  }
  return out;
}

export interface ForecastDay {
  day: number;
  count: number;
  /** Yalnızca bugün: vadesi geçmiş (birikmiş) kart sayısı, count'a dahildir */
  overdue: number;
}

type CardLike = Pick<Card, 'box' | 'due' | 'suspended' | 'deckId'>;

/**
 * Önümüzdeki günlerde vadesi gelecek tekrar sayısı. Bugün = vadesi bugün olan + birikmişler.
 * includeDeck verilirse yalnızca o setler (ör. günlük çalışmaya dahil olanlar).
 */
export function forecast(cards: Iterable<CardLike>, today: number, days = 7, includeDeck?: (deckId: string) => boolean): ForecastDay[] {
  const out: ForecastDay[] = Array.from({ length: days }, (_, i) => ({ day: today + i, count: 0, overdue: 0 }));
  for (const c of cards) {
    if (c.suspended || c.box === 'new' || c.due == null) continue;
    if (includeDeck && !includeDeck(c.deckId)) continue;
    const i = c.due - today;
    if (i < 0) {
      out[0].count++;
      out[0].overdue++;
    } else if (i < days) out[i].count++;
  }
  return out;
}

export interface BoxShare {
  box: Box;
  count: number;
  /** Toplam içindeki yüzde (tam sayı) */
  pct: number;
}

/** Kutulara dağılım (askıdaki kartlar hariç). */
export function boxDistribution(cards: Iterable<Pick<Card, 'box' | 'suspended'>>): { boxes: BoxShare[]; total: number } {
  const counts: Record<Box, number> = { new: 0, day: 0, week: 0, month: 0, learned: 0 };
  let total = 0;
  for (const c of cards) {
    if (c.suspended) continue;
    counts[c.box] = (counts[c.box] ?? 0) + 1;
    total++;
  }
  return { boxes: BOX_ORDER.map((box) => ({ box, count: counts[box], pct: total ? Math.round((counts[box] / total) * 100) : 0 })), total };
}

// ---------------------------------------------------------------- en çok zorlanılanlar

export interface HardEntry {
  entryId: string;
  /** Yanlış cevap sayısı (geçmişte kayıt yoksa kartların lapses toplamı) */
  wrong: number;
  total: number;
}

/**
 * Kayıtları zorluğa göre sıralar: puan = max(yanlış cevap, lapses toplamı); eşitlikte yanlış oranı yüksek olan önce.
 */
export function hardestEntries(
  wrongByEntry: Map<string, number>,
  totalByEntry: Map<string, number>,
  lapsesByEntry: Map<string, number>,
  n = 10,
): HardEntry[] {
  const ids = new Set<string>([...wrongByEntry.keys(), ...lapsesByEntry.keys()]);
  const list: HardEntry[] = [];
  for (const id of ids) {
    const wrong = Math.max(wrongByEntry.get(id) ?? 0, lapsesByEntry.get(id) ?? 0);
    if (wrong <= 0) continue;
    list.push({ entryId: id, wrong, total: Math.max(totalByEntry.get(id) ?? 0, wrong) });
  }
  list.sort((a, b) => b.wrong - a.wrong || b.wrong / b.total - a.wrong / a.total || a.entryId.localeCompare(b.entryId));
  return list.slice(0, n);
}

/** Çubuk grafikler için "güzel" üst sınır: 7 → 8, 23 → 25, 140 → 150. */
export function niceMax(v: number): number {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
