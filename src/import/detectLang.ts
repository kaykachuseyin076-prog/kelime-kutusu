// Bir metin parçasının Türkçe mi İngilizce mi olduğunu puanlar.
// Etiket yerine sayısal kanıt döner: score > 0 Türkçe, score < 0 İngilizce.
// Kararı (satırı ters çevirme vb.) parse.ts verir; burada yalnızca kanıt toplanır.
import { EN_DIACRITIC_WORDS, EN_WEAK_WORDS, EN_WORDS, PARTICLES, TR_WEAK_WORDS, TR_WORDS } from './lexicon';

export type Lang = 'en' | 'tr';

export interface LangScore {
  /** > 0 Türkçe, < 0 İngilizce, 0 kanıt yok */
  score: number;
  /** Türkçe kanıt puanı (≥ 0) */
  tr: number;
  /** İngilizce kanıt puanı (≥ 0) */
  en: number;
  /** 0..1 arası güven */
  confidence: number;
  lang: Lang | 'unknown';
}

/** Kanıt bu eşiği geçerse parça o dilde kabul edilir. */
export const LANG_THRESHOLD = 1.5;

const TR_LETTER_RE = /[çğışöü]/g;
const CIRCUMFLEX_RE = /[âîû]/;
const EN_LETTER_RE = /[qwx]/;
const VOWELS = 'aeıioöuüâîû';

/** "-e rağmen", "-den kaçınmak" gibi Türkçe ek gösterimleri */
const TR_SUFFIX_MARKERS = new Set([
  'a', 'e', 'ı', 'i', 'u', 'ü', 'ya', 'ye', 'yı', 'yi', 'yu', 'yü', 'da', 'de', 'ta', 'te', 'dan', 'den', 'tan',
  'ten', 'la', 'le', 'yla', 'yle', 'ın', 'in', 'un', 'ün', 'nın', 'nin', 'nun', 'nün', 'ki', 'ca', 'ce', 'lı',
  'li', 'lu', 'lü', 'sız', 'siz', 'suz', 'süz', 'lık', 'lik', 'luk', 'lük', 'mak', 'mek', 'ma', 'me', 'dır', 'dir',
  'nı', 'ni', 'nu', 'nü', 'na', 'ne',
]);

type Pattern = [RegExp, number, number]; // desen, puan, en az sözcük uzunluğu

const TR_SUFFIXES: Pattern[] = [
  [/(?:mak|mek)$/, 4, 5],
  [/(?:maktan|mekten|makta|mekte|maya|meye|mayı|meyi|ması|mesi|masını|mesini|maları|meleri)$/, 4, 5],
  [/(?:lık|lik|luk|lük|lığı|liği|luğu|lüğü|lığa|liğe)$/, 3, 5],
  [/(?:sız|siz|suz|süz)$/, 3, 5],
  [/(?:[ıiuü]yor|[ıiuü]yordu|[ıiuü]yorum)$/, 3, 5],
  [/(?:acak|ecek|acağ|eceğ)/, 3, 5],
  [/(?:mış|miş|muş|müş)$/, 2, 5],
  [/(?:dır|dir|dur|dür|tır|tir|tur|tür)$/, 1.5, 5],
  [/(?:ları|leri|lara|lere|larda|lerde|lardan|lerden|ların|lerin|larla|lerle)$/, 3, 6],
  [/(?:lar|ler)$/, 0.8, 5],
  [/(?:nın|nin|nun|nün)$/, 2, 5],
  [/(?:sını|sini|sunu|sünü|sına|sine|suna|süne|sında|sinde)$/, 2.5, 6],
  [/(?:ıyla|iyle|uyla|üyle|yla|yle)$/, 2, 5],
  [/(?:abil|ebil)/, 2, 6],
  [/(?:maz|mez)$/, 2, 5],
  [/(?:arak|erek)$/, 2.5, 6],
  [/(?:daki|deki|taki|teki)$/, 2.5, 6],
  [/(?:mamak|memek|mama|meme)$/, 2, 6],
  [/(?:ğı|ği|ğu|ğü)$/, 1, 4],
  [/(?:sal|sel)$/, 1, 6],
];

const EN_SUFFIXES: Pattern[] = [
  [/ing$/, 3, 5],
  [/(?:tion|sion)s?$/, 4, 5],
  [/ness$/, 4, 6],
  [/ly$/, 2.5, 4],
  [/ed$/, 2, 4],
  [/ments?$/, 2.5, 6],
  [/(?:able|ible)$/, 3, 5],
  [/ous$/, 3, 5],
  [/(?:ful|less)$/, 3, 5],
  [/(?:ity|ities)$/, 2.5, 5],
  [/(?:ize|ized|izing|ization|ise|ised)$/, 2.5, 5],
  [/(?:ship|hood|ward|wards|wise)$/, 3, 6],
  [/ture$/, 2.5, 5],
  [/(?:ance|ence|ancy|ency)$/, 2, 5],
  [/ive$/, 1.5, 5],
  [/(?:ism|ist|ists)$/, 1.5, 5],
  [/[bcdfghjklmnprstvz]y$/, 2.5, 3],
  [/[bcdfgkpstz]le$/, 1.5, 4],
  [/age$/, 1, 5],
];

/** Kelime içi yazım ipuçları (İngilizceye özgü harf grupları), her biri bir kez sayılır. */
const EN_ORTHO: [RegExp, number][] = [
  [/(?:th|sh|ch|ph|ck|gh)/, 1.5],
  [/(?:ght|tch|dge)/, 1.5],
  [/(?:ee|oo|ou|oa|ea|ie|ue|ui|au|ei)/, 1.2],
  [/(?:ll|ss|ff|zz|tt|pp|dd|bb|gg|nn|mm|rr|cc)$/, 1.5],
  [/^(?:str|spr|scr|spl|thr|shr|squ|sch|chr|phr)/, 2],
  [/^(?:[bcdfgkpt][lr]|s[cklmnptw]|kn|wr|gn|ps|tw|dw)/, 0.8],
  [/[bcdfghjklmnprstvz]y[bcdfghjklmnprstvz]/, 2],
  [/['’](?:s|t|re|ve|ll|d|m)$/, 3],
];

// ---------- Karakter üçlüsü (trigram) modeli: sözlükte olmayan, ipucu taşımayan sözcükler için zayıf kanıt ----------
interface TriModel { counts: Map<string, number>; total: number }

function trigrams(w: string): string[] {
  const s = `^${w}$`;
  const out: string[] = [];
  for (let i = 0; i + 3 <= s.length; i++) out.push(s.slice(i, i + 3));
  return out;
}

function buildModel(words: Iterable<string>): TriModel {
  const counts = new Map<string, number>();
  let total = 0;
  for (const w of words) {
    if (w.includes("'") || w.length < 2) continue;
    for (const t of trigrams(w)) {
      counts.set(t, (counts.get(t) ?? 0) + 1);
      total++;
    }
  }
  return { counts, total };
}

const TR_MODEL = buildModel([...TR_WORDS, ...TR_WEAK_WORDS]);
const EN_MODEL = buildModel([...EN_WORDS, ...EN_WEAK_WORDS]);
const VOCAB = new Set([...TR_MODEL.counts.keys(), ...EN_MODEL.counts.keys()]).size;

/** Ortalama log-olabilirlik oranı (> 0 Türkçeye yakın). */
export function trigramLLR(w: string): number {
  const ts = trigrams(w);
  if (!ts.length) return 0;
  const a = 0.5;
  let sum = 0;
  for (const t of ts) {
    const pt = ((TR_MODEL.counts.get(t) ?? 0) + a) / (TR_MODEL.total + a * VOCAB);
    const pe = ((EN_MODEL.counts.get(t) ?? 0) + a) / (EN_MODEL.total + a * VOCAB);
    sum += Math.log(pt / pe);
  }
  return sum / ts.length;
}

// ---------- Sözcük düzeyi ----------
function lower(s: string): string {
  return s.replace(/İ/g, 'i').replace(/I/g, 'i').toLowerCase().replace(/\u0307/g, '').replace(/’/g, "'");
}

// "-e" gibi ek gösterimleri yalnızca başta/boşluktan sonra gelen tireyle yakalanır ("well-known" değil).
const TOKEN_RE = /(?:(?<=^|[\s(\[/,;])-)?[\p{L}]+(?:['’][\p{L}]+)*/gu;

interface Ev { tr: number; en: number }

function wordEvidence(token: string, rawToken: string, pos: number, total: number): Ev {
  const ev: Ev = { tr: 0, en: 0 };
  if (token.startsWith('-')) {
    const w = token.slice(1);
    ev.tr += TR_SUFFIX_MARKERS.has(w) ? 4 : /[çğışöü]/.test(w) || /(?:mak|mek)$/.test(w) ? 3 : 0.5;
    return ev;
  }
  const w = token;
  const trLetters = (w.match(TR_LETTER_RE)?.length ?? 0) + (rawToken.includes('İ') ? 1 : 0);
  const diacriticEn = EN_DIACRITIC_WORDS.has(w);
  if (diacriticEn) {
    ev.en += 3;
    return ev;
  }
  if (trLetters > 0) ev.tr += Math.min(7, 5 + 0.5 * (trLetters - 1));
  if (CIRCUMFLEX_RE.test(w)) ev.tr += 2;
  const hasEnLetter = EN_LETTER_RE.test(w);
  if (hasEnLetter) ev.en += 3.5;

  let lex = false;
  if (w === 'to' && pos === 0 && total > 1) {
    ev.en += 4;
    lex = true;
  } else if ((w === 'on' || w === 'at') && pos > 0) {
    ev.en += 2.5; // "carry on", "look at" — tek başına "on" (Türkçe 10) belirsiz
    lex = true;
  } else if (EN_WORDS.has(w)) {
    ev.en += 3;
    if (PARTICLES.has(w) && pos > 0) ev.en += 1;
    lex = true;
  } else if (EN_WEAK_WORDS.has(w)) {
    ev.en += 1.5;
    lex = true;
  } else if (TR_WORDS.has(w)) {
    ev.tr += 3;
    lex = true;
  } else if (TR_WEAK_WORDS.has(w)) {
    ev.tr += 1.5;
    lex = true;
  }
  if (lex) return ev;

  // Biçimbilim: her dil için en güçlü eşleşen ek
  let trSuf = 0;
  for (const [re, pts, min] of TR_SUFFIXES) if (w.length >= min && re.test(w)) trSuf = Math.max(trSuf, pts);
  let enSuf = 0;
  for (const [re, pts, min] of EN_SUFFIXES) if (w.length >= min && re.test(w)) enSuf = Math.max(enSuf, pts);
  ev.tr += trSuf;
  ev.en += enSuf;
  if (trLetters === 0) {
    let ortho = 0;
    for (const [re, pts] of EN_ORTHO) if (re.test(w)) ortho += pts;
    ev.en += Math.min(ortho, 3.5);
  }
  // Hiç ipucu yoksa (veya azsa) trigram modeli
  if (trLetters === 0 && !hasEnLetter && w.length >= 3) {
    const llr = trigramLLR(w);
    const v = Math.max(-1.5, Math.min(1.5, llr * 1.2));
    if (v > 0) ev.tr += v;
    else ev.en += -v;
  }
  // Ünlü uyumu: tüm ünlüler kalın (a ı o u) ya da tümü ince (e i ö ü) — Türkçe yerli sözcükler için zayıf ipucu
  if (trLetters === 0 && w.length >= 4) {
    const vs = [...w].filter((c) => VOWELS.includes(c));
    if (vs.length >= 2) {
      const back = vs.every((c) => 'aıou'.includes(c));
      const front = vs.every((c) => 'eiöü'.includes(c));
      if (back || front) ev.tr += 0.4;
    }
  }
  return ev;
}

function scorePlain(text: string): Ev {
  const ev: Ev = { tr: 0, en: 0 };
  const raw = text.replace(/’/g, "'");
  const tokens = [...raw.matchAll(TOKEN_RE)].map((m) => m[0]);
  const total = tokens.length;
  tokens.forEach((t, i) => {
    const e = wordEvidence(lower(t), t, i, total);
    ev.tr += e.tr;
    ev.en += e.en;
  });
  return ev;
}

/** Bir metin parçasını puanlar. Parantez içi kısımlar yarım ağırlıkla sayılır. */
export function scoreLang(text: string): LangScore {
  const parens: string[] = [];
  const main = text.replace(/\(([^)]*)\)|\[([^\]]*)\]/g, (_m, a: string | undefined, b: string | undefined) => {
    parens.push(a ?? b ?? '');
    return ' ';
  });
  const m = scorePlain(main);
  let tr = m.tr;
  let en = m.en;
  if (parens.length) {
    const p = scorePlain(parens.join(' '));
    const w = main.trim() ? 0.5 : 1;
    tr += p.tr * w;
    en += p.en * w;
  }
  const score = tr - en;
  return {
    score,
    tr,
    en,
    confidence: 1 - Math.exp(-Math.abs(score) / 2.5),
    lang: score >= LANG_THRESHOLD ? 'tr' : score <= -LANG_THRESHOLD ? 'en' : 'unknown',
  };
}

export function detectLang(text: string): Lang | 'unknown' {
  return scoreLang(text).lang;
}

/** Sözcük sayısı */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Örnek cümleye benziyor mu? (en az 4 sözcük; noktalama ile biter ya da büyük harfle başlar) */
export function isSentenceLike(text: string): boolean {
  const t = text.trim();
  const n = wordCount(t);
  if (n < 4) return false;
  if (/[.!?…]["'”’)]?$/.test(t)) return true;
  return n >= 5 && /^["“'‘(]?\p{Lu}/u.test(t);
}
