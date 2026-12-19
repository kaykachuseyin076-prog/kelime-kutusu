// Test modu: soru üretimi ve puanlama (saf fonksiyonlar; arayüzden bağımsız, birim testli).
// Test, Leitner kutularını DEĞİŞTİRMEZ; burada veritabanı erişimi yok.
import type { Direction, Entry } from '../db/types';
import { facesFor, type Lang } from '../study/cardFaces';
import { pickChoices } from '../study/distractors';
import { checkAnswer } from '../study/answerCheck';

export type QType = 'written' | 'choice' | 'tf' | 'match';
export type DirMode = Direction | 'mixed';

/** Bölümlerin sırası (kolaydan zora). */
export const QTYPE_ORDER: QType[] = ['tf', 'choice', 'match', 'written'];

export const QTYPE_LABEL: Record<QType, string> = {
  written: 'Yazılı',
  choice: 'Çoktan seçmeli',
  tf: 'Doğru / Yanlış',
  match: 'Eşleştirme',
};

export interface TestConfig {
  /** Sorulacak kelime sayısı (eşleştirmedeki her kelime bir soru sayılır) */
  count: number;
  types: QType[];
  dir: DirMode;
}

interface QBase {
  /** Soru kimliği: "q0", "q1"… */
  id: string;
  dir: Direction;
}
export interface WrittenQ extends QBase { kind: 'written'; entry: Entry }
export interface ChoiceQ extends QBase { kind: 'choice'; entry: Entry; choices: string[] }
export interface TfQ extends QBase { kind: 'tf'; entry: Entry; /** Gösterilen anlam */ shown: string; isTrue: boolean }
export interface MatchQ extends QBase {
  kind: 'match';
  entries: Entry[];
  /** Karışık sıradaki seçenekler (kayıtların arka yüzleri). Aynı metin iki kez olabilir; dizinle seçilir. */
  options: string[];
}
export type Question = WrittenQ | ChoiceQ | TfQ | MatchQ;

/** Kullanıcının cevapları, soru kimliğine göre. */
export interface Answers {
  written: Record<string, string>;
  choice: Record<string, string>;
  tf: Record<string, boolean>;
  /** qid → (entryId → seçenek dizini) */
  match: Record<string, Record<string, number>>;
}

export function emptyAnswers(): Answers {
  return { written: {}, choice: {}, tf: {}, match: {} };
}

// ---------------------------------------------------------------- yardımcılar

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** "(bir şeyi) ertelemek, to put off" → {"ertelemek", "put off"} — doğru/yanlış sorusunda örtüşme kontrolü için. */
export function meaningSet(text: string, lang: Lang): Set<string> {
  const out = new Set<string>();
  for (const part of text.split(/[,;/]/)) {
    let p = part.replace(/\([^)]*\)/g, ' ').toLocaleLowerCase(lang === 'tr' ? 'tr' : 'en');
    p = p.replace(/[.!?'"’]/g, '').replace(/\s+/g, ' ').trim();
    if (lang === 'en') p = p.replace(/^(to|a|an|the) /, '');
    if (p) out.add(p);
  }
  return out;
}

function overlaps(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) if (b.has(x)) return true;
  return false;
}

/** Doğru/Yanlış sorusu için kaydın anlamıyla hiç örtüşmeyen başka bir anlam (yoksa null). */
export function pickFalseMeaning(entry: Entry, pool: Entry[], side: Lang, rng: () => number = Math.random): string | null {
  const right = entry[side];
  const rightSet = meaningSet(right, side);
  const candidates = pool.filter((p) => p.id !== entry.id && p[side].trim() && !overlaps(meaningSet(p[side], side), rightSet));
  if (!candidates.length) return null;
  // Agent D'nin çeldirici seçicisi benzer (daha zor) anlamları tercih eder.
  const viaDistractor = pickChoices(entry, candidates, side, 2).find((c) => c !== right);
  if (viaDistractor && !overlaps(meaningSet(viaDistractor, side), rightSet)) return viaDistractor;
  return candidates[Math.floor(rng() * candidates.length)][side];
}

/**
 * n soruyu seçili tiplere olabildiğince eşit böler.
 * Eşleştirme en az 3 kelimelik blok ister; yer yoksa (n küçükse) diğer tiplere dağıtılır.
 */
export function allocate(n: number, types: QType[]): Record<QType, number> {
  const res: Record<QType, number> = { written: 0, choice: 0, tf: 0, match: 0 };
  let active = QTYPE_ORDER.filter((t) => types.includes(t));
  if (!active.length || n <= 0) return res;
  if (active.includes('match')) {
    const others = active.length - 1;
    if (others > 0 && n < 3 + others) active = active.filter((t) => t !== 'match');
    else if (others === 0 && n < 2) active = ['written'];
  }
  const k = active.length;
  const base = Math.floor(n / k);
  let rem = n % k;
  // Artanı önce yazılı/çoktan seçmeliye ver (eşleştirme blok olarak sonra ayarlanır).
  const remOrder: QType[] = ['written', 'choice', 'tf', 'match'].filter((t) => active.includes(t as QType)) as QType[];
  for (const t of active) res[t] = base;
  for (const t of remOrder) {
    if (rem <= 0) break;
    res[t]++;
    rem--;
  }
  if (active.includes('match') && active.length > 1 && res.match < 3) {
    let need = 3 - res.match;
    while (need > 0) {
      const donor = active.filter((t) => t !== 'match' && res[t] > 1).sort((a, b) => res[b] - res[a])[0];
      if (!donor) break;
      res[donor]--;
      res.match++;
      need--;
    }
  }
  return res;
}

/** Eşleştirme kelimelerini bloklara böler: en fazla 6'lık tek blok, fazlası 4–5'lik bloklar. */
export function splitBlocks(m: number): number[] {
  if (m <= 0) return [];
  if (m <= 6) return [m];
  const b = Math.ceil(m / 5);
  const base = Math.floor(m / b);
  const rem = m % b;
  return Array.from({ length: b }, (_, i) => base + (i < rem ? 1 : 0));
}

/**
 * Test üretir. entries: sorulacak adaylar (ör. yalnızca yıldızlılar); pool: çeldiriciler için tüm set.
 * Her kelime testte bir kez geçer. Sorular bölüm sırasına göre (QTYPE_ORDER) dizilir.
 */
export function generateTest(entries: Entry[], pool: Entry[], cfg: TestConfig, rng: () => number = Math.random): Question[] {
  const fullPool = pool.length ? pool : entries;
  const picked = shuffle(entries, rng).slice(0, Math.max(0, Math.min(cfg.count, entries.length)));
  const alloc = allocate(picked.length, cfg.types);
  const pickDir = (): Direction => (cfg.dir === 'mixed' ? (rng() < 0.5 ? 'en-tr' : 'tr-en') : cfg.dir);

  const out: Question[] = [];
  const written: WrittenQ[] = [];
  let next = 0;
  const take = (k: number) => {
    const s = picked.slice(next, next + k);
    next += k;
    return s;
  };
  const qid = () => `q${out.length + written.length}`;

  for (const type of QTYPE_ORDER) {
    const group = take(alloc[type]);
    if (!group.length) continue;
    if (type === 'tf') {
      for (const entry of group) {
        const dir = pickDir();
        const side = facesFor(entry, dir).backLang;
        let isTrue = rng() < 0.5;
        let shown = entry[side];
        if (!isTrue) {
          const wrong = pickFalseMeaning(entry, fullPool, side, rng);
          if (wrong) shown = wrong;
          else isTrue = true;
        }
        out.push({ kind: 'tf', id: qid(), dir, entry, shown, isTrue });
      }
    } else if (type === 'choice') {
      for (const entry of group) {
        const dir = pickDir();
        const choices = pickChoices(entry, fullPool, facesFor(entry, dir).backLang, 4);
        if (choices.length < 2) written.push({ kind: 'written', id: qid(), dir, entry });
        else out.push({ kind: 'choice', id: qid(), dir, entry, choices });
      }
    } else if (type === 'match') {
      let i = 0;
      for (const size of splitBlocks(group.length)) {
        const block = group.slice(i, i + size);
        i += size;
        const dir = pickDir();
        const options = shuffle(block.map((e) => facesFor(e, dir).back), rng);
        out.push({ kind: 'match', id: qid(), dir, entries: block, options });
      }
    } else {
      for (const entry of group) written.push({ kind: 'written', id: qid(), dir: pickDir(), entry });
    }
  }
  // Yazılı sorular (ve şıkkı çıkmayan çoktan seçmeliler) en sonda.
  return [...out, ...written].map((q, i) => ({ ...q, id: `q${i}` }));
}

/** Testteki puanlanan madde sayısı (eşleştirmedeki her kelime bir madde). */
export function itemCount(questions: Question[]): number {
  return questions.reduce((n, q) => n + (q.kind === 'match' ? q.entries.length : 1), 0);
}

/** Cevaplanmış madde sayısı. */
export function answeredCount(questions: Question[], a: Answers): number {
  let n = 0;
  for (const q of questions) {
    if (q.kind === 'written') n += a.written[q.id]?.trim() ? 1 : 0;
    else if (q.kind === 'choice') n += a.choice[q.id] != null ? 1 : 0;
    else if (q.kind === 'tf') n += a.tf[q.id] != null ? 1 : 0;
    else n += Object.keys(a.match[q.id] ?? {}).filter((id) => q.entries.some((e) => e.id === id)).length;
  }
  return n;
}

// ---------------------------------------------------------------- puanlama

export type ItemVerdict = 'correct' | 'almost' | 'wrong' | 'blank';

export interface GradedItem {
  /** Benzersiz anahtar: yazılı/çoktan/dy için qid, eşleştirmede `${qid}:${entryId}` */
  key: string;
  qid: string;
  kind: QType;
  /** Testteki sıra numarası (1'den) */
  num: number;
  entry: Entry;
  dir: Direction;
  /** Soru (ön yüz) */
  prompt: string;
  promptLang: Lang;
  /** Doğru cevap (kartın arka yüzü) */
  expected: string;
  expectedLang: Lang;
  /** Kullanıcının cevabı (boşsa null). Doğru/yanlışta "Doğru"/"Yanlış". */
  given: string | null;
  verdict: ItemVerdict;
  /** Sayılan sonuç (almost → yanlış sayılır, "Doğru say" ile doğru) */
  counted: boolean;
  /** Yazılıda kontrol notu ("Küçük yazım hatası" vb.) */
  note?: string;
  /** Doğru/yanlış sorusunda gösterilen anlam ve gerçek durum */
  tfShown?: string;
  tfIsTrue?: boolean;
  /** "Doğru say" ile düzeltildi mi */
  overridden?: boolean;
}

export interface TestResult {
  items: GradedItem[];
  correct: number;
  total: number;
  /** 0–100 */
  pct: number;
}

/** Testi puanlar. overrides: kullanıcının "Doğru say" dediği madde anahtarları. */
export function gradeTest(questions: Question[], a: Answers, overrides: ReadonlySet<string> = new Set()): TestResult {
  const items: GradedItem[] = [];
  let num = 0;
  for (const q of questions) {
    if (q.kind === 'match') {
      const picks = a.match[q.id] ?? {};
      for (const entry of q.entries) {
        num++;
        const f = facesFor(entry, q.dir);
        const idx = picks[entry.id];
        const given = idx != null ? (q.options[idx] ?? null) : null;
        const ok = given != null && given === f.back;
        items.push(item(`${q.id}:${entry.id}`, q, num, entry, given, given == null ? 'blank' : ok ? 'correct' : 'wrong', overrides));
      }
      continue;
    }
    num++;
    const entry = q.entry;
    const f = facesFor(entry, q.dir);
    if (q.kind === 'written') {
      const raw = a.written[q.id] ?? '';
      if (!raw.trim()) {
        items.push(item(q.id, q, num, entry, null, 'blank', overrides));
      } else {
        const r = checkAnswer(raw, f.back, f.backLang);
        items.push({ ...item(q.id, q, num, entry, raw.trim(), r.verdict, overrides), note: r.note });
      }
    } else if (q.kind === 'choice') {
      const given = a.choice[q.id] ?? null;
      items.push(item(q.id, q, num, entry, given, given == null ? 'blank' : given === f.back ? 'correct' : 'wrong', overrides));
    } else {
      const g = a.tf[q.id];
      const given = g == null ? null : g ? 'Doğru' : 'Yanlış';
      const verdict: ItemVerdict = g == null ? 'blank' : g === q.isTrue ? 'correct' : 'wrong';
      items.push({ ...item(q.id, q, num, entry, given, verdict, overrides), tfShown: q.shown, tfIsTrue: q.isTrue });
    }
  }
  const correct = items.filter((i) => i.counted).length;
  const total = items.length;
  return { items, correct, total, pct: total ? Math.round((correct / total) * 100) : 0 };
}

function item(key: string, q: Question, num: number, entry: Entry, given: string | null, verdict: ItemVerdict, overrides: ReadonlySet<string>): GradedItem {
  const f = facesFor(entry, q.dir);
  // "Doğru say" yalnızca yazılı sorularda (neredeyse/yanlış) geçerli.
  const canOverride = q.kind === 'written' && (verdict === 'almost' || verdict === 'wrong');
  const overridden = canOverride && overrides.has(key);
  return {
    key,
    qid: q.id,
    kind: q.kind,
    num,
    entry,
    dir: q.dir,
    prompt: f.front,
    promptLang: f.frontLang,
    expected: f.back,
    expectedLang: f.backLang,
    given,
    verdict,
    counted: verdict === 'correct' || overridden,
    overridden: overridden || undefined,
  };
}

/** Yanlış (veya boş) maddelerin kayıtları — "Yanlışları tekrar test et" için, tekrarsız. */
export function wrongEntries(result: TestResult): Entry[] {
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const i of result.items) {
    if (i.counted || seen.has(i.entry.id)) continue;
    seen.add(i.entry.id);
    out.push(i.entry);
  }
  return out;
}

/** Puana göre kısa Türkçe değerlendirme. */
export function scoreMessage(pct: number): string {
  if (pct === 100) return 'Kusursuz! Hepsini bildin.';
  if (pct >= 90) return 'Harika iş!';
  if (pct >= 75) return 'Çok iyi gidiyorsun.';
  if (pct >= 50) return 'Fena değil, biraz daha tekrar.';
  return 'Bu kelimeleri biraz daha çalışalım.';
}
