// Yazılı cevap kontrolünün çekirdeği (SPEC §5). Dışarıya answerCheck.ts üzerinden açılır; distractors de bunu kullanır.
//
// Kurallar:
// - Büyük/küçük harf yok sayılır (Türkçe için 'tr' locale: İ→i, I→ı). Noktalama, tırnak, fazla boşluk yok sayılır.
// - Beklenen cevap `,` `;` `/` (ve uygun yerde " or " / " veya " / " ya da ") ile ayrılmış birden çok anlam
//   içerebilir; herhangi biri ya da birkaçı (herhangi sırada) doğru. İfade içindeki boşluksuz eğik çizgi
//   kelime düzeyindedir: "get on/off the bus" → "get on the bus" | "get off the bus".
// - Parantez/köşeli parantez içi isteğe bağlı: "(bir şeyi) ertelemek" ↔ "ertelemek" ↔ "bir şeyi ertelemek".
// - İngilizcede baştaki "to " ve a/an/the isteğe bağlı. sb/sth/someone/something eşdeğer ve isteğe bağlı;
//   yerlerine zamir yazılabilir ("put it off" = "put sth off"); one's ↔ my/your/his…; oneself ↔ myself/yourself….
// - Türkçede "-e rağmen" gibi baştaki ek ipucu ve birini/bir şeyi gibi yer tutucular isteğe bağlı.
// - Türkçe karakter eksikliği (vazgecmek ↔ vazgeçmek) doğru sayılır, not ile. Yanlış özel harf (i→ı) → neredeyse.
// - Küçük yazım hatası (Damerau-Levenshtein; ≤4 harf: 0, 5–8: 1, 9+: 2) → 'almost'. Anlamı değiştiren farklar
//   (get on ↔ get in gibi edat değişimi, -ma/-me olumsuzluk eki, un-/ir-/dis- ön ekleri) yazım hatası sayılmaz.
// - Boş cevap asla kabul edilmez.
import type { Lang } from './cardFaces';

export type CheckVerdict = 'correct' | 'almost' | 'wrong';

export interface CheckResult {
  verdict: CheckVerdict;
  /** Eşleşen kabul edilebilir cevap (varsa) */
  matched?: string;
  /** Kullanıcıya kısa açıklama, ör. "Küçük yazım hatası" */
  note?: string;
}

/** checkAnswer + fark gösterimi için eşleşen biçim (parantez/eğik çizgi açılmış hali). */
export interface DetailedCheckResult extends CheckResult {
  target?: string;
}

export const NOTE_TURKISH_CHARS = 'Türkçe karakterlere dikkat';
export const NOTE_TYPO = 'Küçük bir yazım hatası';

/** input: kullanıcının yazdığı; expected: kartın arka yüzü (virgül/; / ile ayrılmış alternatifler olabilir). */
export function checkAnswer(input: string, expected: string, lang: Lang): CheckResult {
  const { verdict, matched, note } = checkAnswerDetailed(input, expected, lang);
  const out: CheckResult = { verdict };
  if (matched !== undefined) out.matched = matched;
  if (note !== undefined) out.note = note;
  return out;
}

/** checkAnswer ile aynı karar; ek olarak `target`: eşleşen biçim (fark gösterimi için). */
export function checkAnswerDetailed(input: string, expected: string, lang: Lang): DetailedCheckResult {
  if (!hasContent(input) || !hasContent(expected)) return { verdict: 'wrong' };
  const exp = expectedVariants(expected, lang);
  if (!exp.length) return { verdict: 'wrong' };

  const whole = evaluate(inputVariants(input, lang), exp, lang);
  if (whole.rank === RANK_CORRECT) return toResult(whole);

  // Birden çok anlam yazıldıysa ("bırakmak, vazgeçmek"): her parça bir anlamla eşleşmeli.
  const parts = splitAlternatives(basicClean(input), lang);
  if (parts.length > 1) {
    const singles = exp.filter((v) => !v.whole);
    const results = parts.map((p) => evaluate(inputVariants(p, lang), singles, lang));
    if (results.every((r) => r.rank > RANK_WRONG)) {
      const worst = results.reduce((a, b) => (b.rank < a.rank ? b : a));
      const combined: Best = {
        rank: worst.rank,
        note: worst.note ?? results.find((r) => r.note)?.note,
        matched: expected.trim(),
        target: results.map((r) => r.target).join(', '),
      };
      if (combined.rank > whole.rank) return toResult(combined);
    }
  }
  return toResult(whole);
}

// ------------------------------------------------------------------ dışa açık yardımcılar

/** Karşılaştırma için sadeleştirilmiş metin: küçük harf, noktalama/fazla boşluk temiz (Türkçe harfler korunur). */
export function normalizeAnswer(text: string, lang: Lang): string {
  return stripPunct(lower(basicClean(text), lang));
}

/** Türkçe harfleri ASCII karşılığına indirger (ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u). Küçük harfli metin bekler. */
export function foldTurkish(s: string): string {
  return s.replace(/[çğıöşü]/g, (c) => FOLD[c] ?? c);
}

/** Bir metnin anlamları (üst düzey alternatifler), ham haliyle. */
export function splitMeanings(text: string, lang: Lang): string[] {
  return splitAlternatives(mergePlaceholderGroups(basicClean(text), lang), lang);
}

/**
 * Anlam anahtarları: her alternatifin isteğe bağlı kısımları atılmış, katlanmış hali.
 * İki metin bir anahtarı paylaşıyorsa aynı anlamı taşıyor sayılır (çeldirici seçimi için).
 */
export function meaningKeys(text: string, lang: Lang): Set<string> {
  const keys = new Set<string>();
  for (const alt of splitMeanings(text, lang)) {
    const minimal = stripLeadingHint(removeParens(alt), lang);
    const toks = stripLeading(canonTokens(minimal, lang), lang).filter((t) => !isPlaceholder(t));
    const key = foldTurkish(toks.join(' '));
    if (key) keys.add(key);
  }
  return keys;
}

/** Optimal string alignment (Damerau-Levenshtein): ekleme, silme, değiştirme, yan yana yer değiştirme = 1. */
export function editDistance(a: string, b: string): number {
  const A = Array.from(a);
  const B = Array.from(b);
  const n = A.length;
  const m = B.length;
  if (!n) return m;
  if (!m) return n;
  let prev2: number[] = new Array(m + 1).fill(0);
  let prev: number[] = Array.from({ length: m + 1 }, (_, j) => j);
  let cur: number[] = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    for (let j = 1; j <= m; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
    }
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[m];
}

/** SPEC §5: ≤4 harf → 0, 5–8 → 1, 9+ → 2 hata hakkı. */
export function typoTolerance(letters: number): number {
  if (letters <= 4) return 0;
  if (letters <= 8) return 1;
  return 2;
}

// ------------------------------------------------------------------ iç yapı

const RANK_WRONG = 0;
const RANK_ALMOST = 2;
const RANK_CORRECT_NOTE = 3;
const RANK_CORRECT = 4;

interface Best {
  rank: number;
  matched?: string;
  note?: string;
  target?: string;
}

interface Variant {
  tokens: string[];
  /** Gösterilebilir biçim (parantez/eğik çizgi açılmış) */
  display: string;
  /** Kaynak alternatif (ham) */
  source: string;
  /** Tüm anlamlar birleşik tek parça */
  whole?: boolean;
}

const PH = '§'; // nesne: sb / sth / someone / something / birini / bir şeyi
const PH_POSS = '§p'; // one's
const PH_REFL = '§r'; // oneself

const FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

const OBJ_WORDS = new Set(['me', 'you', 'him', 'her', 'it', 'us', 'them', 'this', 'that', 'one', 'someone', 'somebody', 'something', PH]);
const POSS_WORDS = new Set(['my', 'your', 'his', 'her', 'its', 'our', 'their', 'ones', PH_POSS]);
const REFL_WORDS = new Set(['myself', 'yourself', 'himself', 'herself', 'itself', 'ourselves', 'yourselves', 'themselves', PH_REFL]);

/** Her konumda yer tutucu sayılan kısaltmalar */
const EN_PH_ABBR = new Set(['sb', 'sth', 'smb', 'smth', 'sby', 'sthg', 'smbd']);
/** Yalnızca ilk kelime değilse yer tutucu ("something else" gerçek içeriktir) */
const EN_PH_WORDS = new Set(['someone', 'somebody', 'something']);

const TR_PH_PHRASES = [
  'birini', 'birine', 'birinden', 'biriyle', 'birinin', 'birisini', 'birisine', 'birisinden', 'birisiyle',
  'bir kimseyi', 'bir kimseye', 'bir kimseden', 'bir kimseyle',
  'bir şeyi', 'bir şeye', 'bir şeyden', 'bir şeyle', 'bir şeyin', 'birşeyi', 'birşeye', 'birşeyden', 'birşeyle',
  'bir seyi', 'bir seye', 'bir seyden', 'bir seyle', 'bir seyin', 'birseyi', 'birseye', 'birseyden', 'birseyle',
  'bir yeri', 'bir yere', 'bir yerden',
];
const TR_PH_ALT = TR_PH_PHRASES.map(escapeRe).sort((a, b) => b.length - a.length).join('|');
const TR_PH_RE = new RegExp(`(^| )(?:${TR_PH_ALT})(?= |$)`, 'g');

/** İngilizce edat/parçacıklar: phrasal verb'de bunların değişmesi anlamı değiştirir. */
const PARTICLES = new Set([
  'up', 'down', 'in', 'out', 'on', 'off', 'over', 'away', 'back', 'at', 'to', 'for', 'with', 'into', 'onto',
  'about', 'around', 'round', 'by', 'through', 'after', 'along', 'across', 'of', 'from', 'upon', 'under', 'apart', 'forward', 'ahead',
]);
const NEG_PREFIXES = ['un', 'in', 'im', 'il', 'ir', 'dis', 'non', 'mis'];

/** " or " / " ya da " bölünmemesi gereken kalıplar */
const EN_OR_IDIOM = /\b(sooner or later|more or less|whether or not|or so|or else|either\b.*\bor|give or take|now or never|sink or swim|do or die|rain or shine|or leave it|dead or alive|make or break|hit or miss|one way or another|all or nothing|true or false|yes or no|right or wrong|black or white|win or lose|or not|better or (for )?worse|hook or by crook|trick or treat|or two|or other)\b/i;
const TR_OR_IDIOM = /(er ya da geç|az ya da çok|öyle ya da böyle|şöyle ya da böyle|şu ya da bu|ya da başka|bir şekilde ya da|(^|\s)ya\s.+\sya da\s)/i;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasContent(s: string): boolean {
  return /[\p{L}\p{N}]/u.test(s);
}

/** Unicode biçimi, tırnak ve boşluk karakterlerini tek tipe getirir. */
function basicClean(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[\u2018\u2019\u201A\u201B\u0060\u00B4\u02BC\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, ' ');
}

/** Dile göre küçük harf + yabancı aksanları at. tr: ç ğ ö ş ü korunur (â î û sadeleşir); en: hepsi ASCII'ye. */
function lower(s: string, lang: Lang): string {
  if (lang === 'tr') {
    return s
      .toLocaleLowerCase('tr')
      .normalize('NFD')
      .replace(/(?![\u0306\u0308\u0327])[\u0300-\u036f]/g, '')
      .normalize('NFC');
  }
  return s.toLocaleLowerCase('en').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').normalize('NFC');
}

/** Noktalama: tire → boşluk, kesme ve nokta → silinir, diğerleri → boşluk. */
function stripPunct(s: string): string {
  return s
    .replace(/[-\u2010-\u2015_]/g, ' ')
    .replace(/['.]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Küçük harfli metinde, noktalama silinmeden önce tanınması gereken yer tutucular. */
function markPlaceholders(s: string, lang: Lang): string {
  if (lang !== 'en') return s;
  return s
    .replace(/\bs\.\s?[ob]\.(?=\s|$|[,;/)\]])/g, ' sb ')
    .replace(/\bs\.\s?th\.(?=\s|$|[,;/)\]])/g, ' sth ')
    .replace(/\b(one|someone|somebody|sb|smb|sby)'s\b/g, ' zzposs ')
    .replace(/\boneself\b/g, ' zzrefl ');
}

/** Metni karşılaştırma jetonlarına çevirir (yer tutucular PH* olur). */
function canonTokens(text: string, lang: Lang, lowerMode: Lang | 'en-upper' = lang): string[] {
  const lowered = lowerMode === 'en-upper' ? lower(text.replace(/I/g, 'i'), 'tr') : lower(text, lang);
  let s = stripPunct(markPlaceholders(lowered, lang));
  if (lang === 'tr') s = s.replace(TR_PH_RE, '$1zzobj');
  return s
    .split(' ')
    .filter(Boolean)
    .map((t, i) => {
      if (t === 'zzobj') return PH;
      if (t === 'zzposs') return PH_POSS;
      if (t === 'zzrefl') return PH_REFL;
      if (lang === 'en' && (EN_PH_ABBR.has(t) || (i > 0 && EN_PH_WORDS.has(t)))) return PH;
      return t;
    });
}

function isPlaceholder(t: string): boolean {
  return t === PH || t === PH_POSS || t === PH_REFL;
}

/** İngilizce: baştaki "to" ve a/an/the isteğe bağlı. */
function stripLeading(tokens: string[], lang: Lang): string[] {
  if (lang !== 'en') return tokens;
  let t = tokens;
  if (t.length > 1 && t[0] === 'to') t = t.slice(1);
  if (t.length > 1 && (t[0] === 'a' || t[0] === 'an' || t[0] === 'the')) t = t.slice(1);
  return t;
}

/** Türkçe: "-e rağmen", "-den beri" gibi baştaki ek ipucunu at. */
function stripLeadingHint(text: string, lang: Lang): string {
  if (lang !== 'tr') return text;
  const m = /^\s*[-\u2010-\u2015]\s*\p{L}{1,5}\s+(?=\S)/u.exec(text);
  return m ? text.slice(m[0].length) : text;
}

/** Parantez dışında, sepAt'in bulduğu ayraçlardan böler. */
function splitDepth(s: string, sepAt: (s: string, i: number) => number): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (depth === 0) {
      const len = sepAt(s, i);
      if (len > 0) {
        out.push(cur);
        cur = '';
        i += len;
        continue;
      }
    }
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    cur += c;
    i++;
  }
  out.push(cur);
  return out;
}

/** Anlam ayraçları: `,` `;` satır sonu, boşluklu " / ", tek kelimelik "a/b", uygun yerde " or " / " veya " / " ya da ". */
function splitAlternatives(s: string, lang: Lang): string[] {
  const out: string[] = [];
  const segs = splitDepth(s, (str, i) => (str[i] === ',' || str[i] === ';' || str[i] === '\n' ? 1 : 0));
  for (const seg of segs) {
    const pieces = splitDepth(seg, (str, i) => (str[i] === '/' && (/\s/.test(str[i - 1] ?? '') || /\s/.test(str[i + 1] ?? '')) ? 1 : 0));
    for (const piece of pieces) {
      const p = piece.trim();
      if (!p) continue;
      const sub = !/\s/.test(p) && p.includes('/') && !/[()[\]]/.test(p) ? p.split('/') : [p];
      for (const x of sub) out.push(...splitOr(x, lang));
    }
  }
  return out.map((x) => x.trim()).filter(hasContent);
}

function splitOr(s: string, lang: Lang): string[] {
  if ((lang === 'en' ? EN_OR_IDIOM : TR_OR_IDIOM).test(s)) return [s];
  const re = lang === 'en' ? /^\s+or\s+/i : /^\s+(?:veya|ya da|yahut)\s+/i;
  return splitDepth(s, (str, i) => {
    if (!/\s/.test(str[i])) return 0;
    const m = re.exec(str.slice(i));
    return m ? m[0].length : 0;
  });
}

/** "sb/sth", "someone or something", "birini/bir şeyi" → tek yer tutucu (anlam olarak bölünmesin). */
function mergePlaceholderGroups(s: string, lang: Lang): string {
  if (lang === 'en') {
    const w = "(?:sb|sth|smb|smth|someone|somebody|something|one)(?:'s)?";
    return s.replace(new RegExp(`\\b(${w})\\s*(?:/|\\bor\\b)\\s*${w}(?![\\w'])`, 'gi'), '$1');
  }
  const re = new RegExp(`(^|[\\s(\\[])(${TR_PH_ALT})\\s*(?:/|veya|ya da)\\s*(?:${TR_PH_ALT})(?=\\s|$|[,;)\\]])`, 'gi');
  return s.replace(re, '$1$2');
}

/** Üst düzey parantez gruplarını isteğe bağlı say: 2^k biçim (k ≤ 4). İlk eleman: hepsi atılmış. */
function expandParens(s: string): string[] {
  const groups: { start: number; end: number }[] = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') {
      if (depth === 0) start = i;
      depth++;
    } else if ((c === ')' || c === ']') && depth > 0) {
      depth--;
      if (depth === 0) groups.push({ start, end: i });
    }
  }
  if (!groups.length) return [s.replace(/[()[\]]/g, ' ')];
  const g = groups.slice(0, 4);
  const out: string[] = [];
  for (let mask = 0; mask < 1 << g.length; mask++) {
    let res = '';
    let pos = 0;
    g.forEach((grp, k) => {
      res += s.slice(pos, grp.start);
      res += mask & (1 << k) ? ` ${s.slice(grp.start + 1, grp.end)} ` : ' ';
      pos = grp.end + 1;
    });
    res += s.slice(pos);
    out.push(res.replace(/[()[\]]/g, ' '));
  }
  return out;
}

function removeParens(s: string): string {
  return expandParens(s)[0];
}

/** İfade içindeki "get on/off the bus" → "get on the bus", "get off the bus". */
function expandSlash(s: string): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  let acc: string[][] = [[]];
  for (const w of words) {
    const opts = w.includes('/') ? w.split('/').filter(Boolean) : [w];
    const next: string[][] = [];
    for (const a of acc) for (const o of opts) next.push([...a, o]);
    acc = next.slice(0, 32);
  }
  return acc.map((a) => a.join(' '));
}

function tidy(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
}

function expectedVariants(expected: string, lang: Lang): Variant[] {
  const raw = mergePlaceholderGroups(basicClean(expected), lang);
  const alts = splitAlternatives(raw, lang);
  const sources: { text: string; source: string; whole?: boolean }[] =
    alts.length === 1
      ? [{ text: alts[0], source: expected.trim() }]
      : [...alts.map((text) => ({ text, source: text })), { text: alts.join(' '), source: expected.trim(), whole: true }];

  const out: Variant[] = [];
  const seen = new Set<string>();
  const add = (tokens: string[], display: string, source: string, whole?: boolean) => {
    if (!tokens.length) return;
    const key = tokens.join(' ');
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ tokens, display, source, whole });
  };

  for (const src of sources) {
    for (const p of expandParens(src.text)) {
      const forms = lang === 'tr' ? uniq([p, stripLeadingHint(p, lang)]) : [p];
      for (const f of forms) {
        for (const sl of expandSlash(f)) {
          const display = tidy(sl);
          const toks = stripLeading(canonTokens(display, lang), lang);
          if (toks.every(isPlaceholder)) {
            // Cevabın kendisi "sth" / "bir şeyi" ise yer tutucu değil, gerçek kelimedir.
            add(stripPunct(lower(display, lang)).split(' ').filter(Boolean), display, src.source, src.whole);
            continue;
          }
          add(toks, display, src.source, src.whole);
          const bare = toks.filter((t) => !isPlaceholder(t));
          if (bare.length !== toks.length) add(bare, display, src.source, src.whole);
        }
      }
    }
    if (out.length > 400) break;
  }
  return out;
}

function inputVariants(input: string, lang: Lang): string[][] {
  const modes: (Lang | 'en-upper')[] = [lang];
  if (lang === 'tr' && /I/.test(input)) modes.push('en-upper'); // "I" İngilizce klavyeyle "i" niyetine yazılmış olabilir
  const out: string[][] = [];
  const seen = new Set<string>();
  for (const m of modes) {
    const toks = stripLeading(canonTokens(basicClean(input), lang, m), lang);
    const bare = toks.filter((t) => !isPlaceholder(t));
    for (const t of [toks, bare]) {
      const k = t.join(' ');
      if (t.length && !seen.has(k)) {
        seen.add(k);
        out.push(t);
      }
    }
  }
  return out;
}

/** Beklenen yer tutucunun yerine yazılan zamiri yer tutucuya çevir ("put it off" ↔ "put § off"). */
function align(exp: string[], inp: string[]): string[] {
  if (exp.length !== inp.length) return inp;
  return inp.map((t, i) => {
    const e = exp[i];
    if (e === PH && OBJ_WORDS.has(t)) return PH;
    if (e === PH_POSS && POSS_WORDS.has(t)) return PH_POSS;
    if (e === PH_REFL && REFL_WORDS.has(t)) return PH_REFL;
    return t;
  });
}

function letterCount(tokens: string[]): number {
  let n = 0;
  for (const t of tokens) if (!isPlaceholder(t)) n += (t.match(/[\p{L}\p{N}]/gu) ?? []).length;
  return n;
}

/** Yazım hatası gibi görünse de anlamı değiştiren farklar (aynı kelime sayısında, kelime kelime). */
function meaningChanged(exp: string[], inp: string[], lang: Lang): boolean {
  if (exp.length !== inp.length) return false;
  for (let i = 0; i < exp.length; i++) {
    const a = exp[i];
    const b = inp[i];
    if (a === b) continue;
    if (lang === 'en') {
      if (PARTICLES.has(a) && PARTICLES.has(b)) return true;
      for (const p of NEG_PREFIXES) if (a === p + b || b === p + a) return true;
    } else {
      // Olumsuzluk eki: gelmek ↔ gelmemek, anlaşılmak ↔ anlaşılmamak
      const fa = foldTurkish(a);
      const fb = foldTurkish(b);
      const positive = (x: string) => x.replace(/m[ae]m([ae])k$/, 'm$1k');
      if (fa !== fb && (positive(fa) === fb || positive(fb) === fa)) return true;
    }
  }
  return false;
}

function compare(exp: Variant, inp: string[], lang: Lang): Best {
  const a = align(exp.tokens, inp);
  const E = exp.tokens.join(' ');
  const A = a.join(' ');
  const base = { matched: exp.source, target: exp.display };
  if (E === A) return { rank: RANK_CORRECT, ...base };

  const fE = foldTurkish(E);
  const fA = foldTurkish(A);
  if (fE === fA) {
    // Fark yalnızca Türkçe harflerde: eksik özel harf (ç→c) doğru, yanlış özel harf (i→ı, u→ü) neredeyse.
    const ec = Array.from(E);
    const ac = Array.from(A);
    const onlyMissing = ec.every((c, i) => c === ac[i] || foldTurkish(c) === ac[i]);
    return { rank: onlyMissing ? RANK_CORRECT_NOTE : RANK_ALMOST, note: NOTE_TURKISH_CHARS, ...base };
  }

  const tol = typoTolerance(letterCount(exp.tokens));
  if (tol > 0 && Math.abs(fE.length - fA.length) <= tol && editDistance(fE, fA) <= tol && !meaningChanged(exp.tokens, a, lang)) {
    return { rank: RANK_ALMOST, note: NOTE_TYPO, ...base };
  }
  return { rank: RANK_WRONG };
}

function evaluate(inputs: string[][], exp: Variant[], lang: Lang): Best {
  let best: Best = { rank: RANK_WRONG };
  for (const v of exp) {
    for (const inp of inputs) {
      const r = compare(v, inp, lang);
      if (r.rank > best.rank) {
        best = r;
        if (best.rank === RANK_CORRECT) return best;
      }
    }
  }
  return best;
}

function toResult(b: Best): DetailedCheckResult {
  if (b.rank === RANK_WRONG) return { verdict: 'wrong' };
  const r: DetailedCheckResult = { verdict: b.rank >= RANK_CORRECT_NOTE ? 'correct' : 'almost' };
  if (b.matched) r.matched = b.matched;
  if (b.note) r.note = b.note;
  if (b.target) r.target = b.target;
  return r;
}

function uniq<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}
