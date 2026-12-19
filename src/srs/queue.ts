// Günlük kuyruklar: bugün tanıştırılacak yeni kartlar ve vadesi gelen tekrarlar (SPEC §3.1, §3.2).
// Seçim mantığı saf fonksiyonlardadır (pickNewCards / pickDueCards); select* fonksiyonları yalnızca
// gereken kartları veritabanından okuyup onları çağırır. Bugün paneli tüm kartları tek seferde okuyup
// aynı saf fonksiyonları kullanır (bkz. stats.ts).
import { db } from '../db/schema';
import type { Card, Direction, ReviewLog, Settings } from '../db/types';

export function siblingDir(dir: Direction): Direction {
  return dir === 'en-tr' ? 'tr-en' : 'en-tr';
}

/** Aynı kaydın diğer yöndeki kartının id'si. */
export function siblingCardId(card: Pick<Card, 'entryId' | 'dir'>): string {
  return `${card.entryId}:${siblingDir(card.dir)}`;
}

/** Günlük çalışmaya dahil setlerin id'leri. */
export async function dailyDeckIds(): Promise<Set<string>> {
  const decks = await db.decks.toArray();
  return new Set(decks.filter((d) => d.inDaily !== false).map((d) => d.id));
}

/** Kardeş kuralı için etkin aralık: iki yön asla aynı gün tanıştırılmaz (en az 1 gün). */
export function effectiveSiblingSpacing(settings: Pick<Settings, 'siblingSpacingDays'>): number {
  const s = Math.round(settings.siblingSpacingDays ?? 1);
  return Number.isFinite(s) ? Math.max(1, s) : 1;
}

export function dailyNewLimit(settings: Pick<Settings, 'dailyNewLimit'>): number {
  const n = Math.floor(settings.dailyNewLimit ?? 0);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/** Kart verilen gün tanıştırıldı mı (ve hâlâ tanışılmış durumda mı)? */
export function introducedOn(c: Card, day: number): boolean {
  return c.box !== 'new' && c.introducedDay === day;
}

/** Bugün (verilen gün) tanıştırılmış kart sayısı. */
export async function countIntroducedOn(day: number): Promise<number> {
  return db.cards
    .where('box')
    .anyOf(['day', 'week', 'month', 'learned'])
    .filter((c) => c.introducedDay === day)
    .count();
}

/** Bugün kaç yeni kart hakkı kaldı (dailyNewLimit − bugün tanışılan). */
export async function remainingNewToday(settings: Pick<Settings, 'dailyNewLimit'>, today: number): Promise<number> {
  return Math.max(0, dailyNewLimit(settings) - (await countIntroducedOn(today)));
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

type CardLookup = (id: string) => Card | undefined;

/**
 * Saf seçim: yeni kart adaylarından (box='new') bugün tanıştırılacakları seçer.
 * Askıdaki / günlük dışı adaylar burada da elenir.
 */
export function pickNewCards(
  candidates: Card[],
  sibling: CardLookup,
  opts: { settings: Settings; today: number; remaining: number; dailyDecks: Set<string>; rng?: () => number },
): Card[] {
  const { settings, today, remaining, dailyDecks } = opts;
  if (remaining <= 0) return [];
  const pool = candidates.filter((c) => c.box === 'new' && !c.suspended && dailyDecks.has(c.deckId));
  const ordered =
    settings.newCardOrder === 'random'
      ? shuffleInPlace(pool, opts.rng ?? Math.random)
      : pool.sort((a, b) => a.sortKey - b.sortKey || a.id.localeCompare(b.id));
  const spacing = effectiveSiblingSpacing(settings);
  const picked: Card[] = [];
  const pickedEntries = new Set<string>();
  for (const c of ordered) {
    if (picked.length >= remaining) break;
    if (pickedEntries.has(c.entryId)) continue; // iki yön aynı gün olmaz
    const s = sibling(siblingCardId(c));
    if (s && !s.suspended && s.box !== 'new') {
      const introduced = s.introducedDay ?? s.lastReviewedDay ?? null;
      if (introduced != null && today - introduced < spacing) continue;
    }
    picked.push(c);
    pickedEntries.add(c.entryId);
  }
  return picked;
}

/**
 * Bugün tanıştırılacak yeni kartlar (SPEC §3.1).
 * - Sayı = dailyNewLimit − bugün zaten tanışılan.
 * - Aday: box='new', askıda değil, seti inDaily.
 * - Sıra: sortKey (inOrder) veya rastgele.
 * - Kardeş kuralı: bir kaydın iki yönü aynı gün seçilmez; diğer yön tanıştırılmışsa
 *   üzerinden en az max(1, siblingSpacingDays) gün geçmiş olmalı.
 */
export async function selectNewCards(
  settings: Settings,
  today: number,
  opts: { rng?: () => number } = {},
): Promise<Card[]> {
  const remaining = await remainingNewToday(settings, today);
  if (remaining === 0) return [];
  const dailyDecks = await dailyDeckIds();
  const candidates = (await db.cards.where('box').equals('new').toArray()).filter((c) => !c.suspended && dailyDecks.has(c.deckId));
  if (!candidates.length) return [];
  const sibs = await db.cards.bulkGet(candidates.map(siblingCardId));
  const byId = new Map<string, Card>();
  for (const s of sibs) if (s) byId.set(s.id, s);
  return pickNewCards(candidates, (id) => byId.get(id), { settings, today, remaining, dailyDecks, rng: opts.rng });
}

/** Tekrar kuyruğunda sayılan kart mı (kutusu, askı, set, öğrenildi-kontrol ayarı)? */
export function isReviewable(c: Card, dailyDecks: Set<string>, settings: Pick<Settings, 'learnedRecheckDays'>): boolean {
  if (c.suspended || c.box === 'new' || !dailyDecks.has(c.deckId)) return false;
  if (c.box === 'learned' && settings.learnedRecheckDays == null) return false;
  return true;
}

/**
 * Kartın etkin vadesi. Normalde `due`. Öğrenildi kutusunda due=null olan kartlar
 * (kontrol kapalıyken öğrenilmiş, sonra kontrol açılmış) son tekrar + learnedRecheckDays'te gelir.
 */
export function effectiveDue(c: Card, settings: Pick<Settings, 'learnedRecheckDays'>): number | null {
  if (c.due != null) return c.due;
  if (c.box === 'learned' && settings.learnedRecheckDays != null) {
    const base = c.lastReviewedDay ?? c.introducedDay;
    return base == null ? null : base + Math.max(1, Math.round(settings.learnedRecheckDays));
  }
  return null;
}

/** Bugün tekrar oturumunda cevaplanmış (ReviewLog kind='review') farklı kart sayısı. */
export function countReviewLogs(logs: ReviewLog[]): number {
  return new Set(logs.filter((r) => r.kind === 'review').map((r) => r.cardId)).size;
}

export async function countReviewedOn(day: number): Promise<number> {
  return countReviewLogs(await db.reviews.where('day').equals(day).toArray());
}

export interface DueSelection {
  /** Bugün sorulacak kartlar (gömme ve üst sınır uygulanmış) */
  cards: Card[];
  /** Vadesi gelmiş toplam (gömmeden önce) */
  dueTotal: number;
  /** Kardeşi yüzünden yarına kalanlar */
  buried: number;
  /** Üst sınır yüzünden kalanlar */
  capped: number;
}

/**
 * Saf seçim: vadesi gelmiş (etkin vade ≤ bugün) ve tekrar edilebilir kartlardan bugünün kuyruğu.
 * `due` listesi önceden süzülmüş olmalı (bkz. selectDueDetailed); burada sıralama, kardeş gömme
 * ve üst sınır uygulanır.
 */
export function pickDueCards(
  due: Card[],
  sibling: CardLookup,
  opts: { settings: Settings; today: number; reviewedToday: number },
): DueSelection {
  const { settings, today } = opts;
  const dueTotal = due.length;
  if (!dueTotal) return { cards: [], dueTotal: 0, buried: 0, capped: 0 };
  const sorted = [...due].sort(
    (a, b) => (effectiveDue(a, settings) ?? 0) - (effectiveDue(b, settings) ?? 0) || a.sortKey - b.sortKey || a.id.localeCompare(b.id),
  );
  const seenEntries = new Set<string>();
  const out: Card[] = [];
  let buried = 0;
  for (const c of sorted) {
    if (seenEntries.has(c.entryId)) {
      buried++;
      continue;
    }
    const s = sibling(siblingCardId(c));
    if (s && !s.suspended && s.box !== 'new' && s.lastReviewedDay === today && s.introducedDay !== today) {
      buried++;
      continue;
    }
    seenEntries.add(c.entryId);
    out.push(c);
  }
  let cards = out;
  let capped = 0;
  if (settings.maxReviewsPerDay != null) {
    const room = Math.max(0, Math.floor(settings.maxReviewsPerDay) - opts.reviewedToday);
    if (out.length > room) {
      capped = out.length - room;
      cards = out.slice(0, room);
    }
  }
  return { cards, dueTotal, buried, capped };
}

/**
 * Vadesi gelen kartlar ayrıntılı (SPEC §3.2).
 * - due ≤ bugün, box≠new, askıda değil, seti inDaily; en eski vade önce (eşitse sortKey).
 * - Kardeş gömme (durumsuz, veritabanına yazmaz): bir kaydın iki yönü bugün vadeliyse yalnızca
 *   öndeki (daha eski vadeli / küçük sortKey) sorulur; diğeri bugün HARİÇ tutulur ve vadesi
 *   olduğu gibi kalır, böylece yarın en eski vade olarak otomatik öne geçer. Kardeşi bugün
 *   tekrar oturumunda zaten cevaplandıysa (lastReviewedDay=bugün, bugün tanışılmadıysa) kart
 *   yine gömülür — oturum kaydedildikten sonra "1 kart daha" çıkmaz. Bu yöntem oturum yarıda
 *   kalsa, uygulama kapansa veya oturum hiç kaydedilmese de tutarlıdır.
 * - maxReviewsPerDay varsa bugün yapılan tekrarlar düşülerek sınırlanır.
 */
export async function selectDueDetailed(settings: Settings, today: number): Promise<DueSelection> {
  const dailyDecks = await dailyDeckIds();
  const due = (await db.cards.where('due').belowOrEqual(today).toArray()).filter((c) => isReviewable(c, dailyDecks, settings));
  if (settings.learnedRecheckDays != null) {
    const extra = await db.cards
      .where('box')
      .equals('learned')
      .filter((c) => c.due == null)
      .toArray();
    for (const c of extra) {
      const e = effectiveDue(c, settings);
      if (e != null && e <= today && isReviewable(c, dailyDecks, settings)) due.push(c);
    }
  }
  if (!due.length) return { cards: [], dueTotal: 0, buried: 0, capped: 0 };
  const sibs = await db.cards.bulkGet(due.map(siblingCardId));
  const byId = new Map<string, Card>();
  for (const s of sibs) if (s) byId.set(s.id, s);
  const reviewedToday = settings.maxReviewsPerDay != null ? await countReviewedOn(today) : 0;
  return pickDueCards(due, (id) => byId.get(id), { settings, today, reviewedToday });
}

/** Bugün sorulacak tekrar kartları (bkz. selectDueDetailed). */
export async function selectDueCards(settings: Settings, today: number): Promise<Card[]> {
  return (await selectDueDetailed(settings, today)).cards;
}

/** Saf: bugünden sonraki ilk vade günü ve o gün gelecek kayıt sayısı. */
export function findNextDue(
  cards: Card[],
  opts: { settings: Settings; today: number; dailyDecks: Set<string> },
): { day: number; count: number } | null {
  let min = Infinity;
  const entriesAt = new Map<number, Set<string>>();
  for (const c of cards) {
    if (!isReviewable(c, opts.dailyDecks, opts.settings)) continue;
    const e = effectiveDue(c, opts.settings);
    if (e == null || e <= opts.today || e > min) continue;
    min = e;
    let set = entriesAt.get(e);
    if (!set) entriesAt.set(e, (set = new Set()));
    set.add(c.entryId); // kardeşler aynı gün gelirse biri gömülür: kayıt bazında say
  }
  return min === Infinity ? null : { day: min, count: entriesAt.get(min)!.size };
}

/** Bugünden sonraki ilk vade günü ve o gün gelecek kayıt sayısı (yoksa null). */
export async function nextDueAfter(settings: Settings, today: number): Promise<{ day: number; count: number } | null> {
  const dailyDecks = await dailyDeckIds();
  const upcoming = await db.cards.where('due').above(today).toArray();
  if (settings.learnedRecheckDays != null) {
    upcoming.push(...(await db.cards.where('box').equals('learned').filter((c) => c.due == null).toArray()));
  }
  return findNextDue(upcoming, { settings, today, dailyDecks });
}
