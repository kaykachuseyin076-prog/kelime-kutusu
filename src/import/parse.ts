// Akıllı liste içe aktarma: dağınık bir İngilizce–Türkçe listeyi satırlara ayırır,
// ayracı ve biçimi kendisi bulur, ters girilmiş satırları dil tespitiyle düzeltir.
import { isSentenceLike, LANG_THRESHOLD, scoreLang, wordCount, type LangScore } from './detectLang';

// ---------------------------------------------------------------- Tipler

export type SeparatorId =
  | 'tab' | 'dash' | 'arrow' | 'equals' | 'pipe' | 'colon' | 'semicolon' | 'slash' | 'spaces' | 'comma' | 'hyphen';

export type ParseMode = 'pairs-per-line' | 'alternating-lines';

export interface RowFlags {
  /** Yön kararı zayıf kanıta dayanıyor */
  lowConf?: boolean;
  /** İki taraf da aynı dilde görünüyor */
  sameLang?: 'tr' | 'en';
  /** Bir taraf eksik */
  missing?: 'en' | 'tr' | 'side';
  /** Ayraç yoktu; dil sınırından bölündü */
  boundary?: boolean;
  /** Çok uzun taraf (iki satır birleşmiş olabilir) */
  long?: boolean;
  /** Kullanıcı düzenledi/onayladı */
  edited?: boolean;
}

export interface ParsedRow {
  id: string;
  /** Kaynak metindeki satır numarası (1'den başlar) */
  lineNo: number;
  /** Ham satır (dönüşümlü biçimde satırlar \n ile birleşik) */
  raw: string;
  en: string;
  tr: string;
  example?: string;
  note?: string;
  /** Sol taraf Türkçeydi, yer değiştirildi */
  swapped: boolean;
  confidence: 'high' | 'low';
  status: 'ok' | 'warning' | 'error';
  /** Kullanıcıya gösterilecek Türkçe açıklamalar */
  issues: string[];
  duplicate?: 'list' | 'deck';
  /** Listede tekrar ediyorsa ilk geçtiği satır */
  duplicateOf?: number;
  flags: RowFlags;
}

export interface ParseStats {
  total: number;
  ok: number;
  warnings: number;
  swapped: number;
  lowConfidence: number;
  errors: number;
  duplicates: number;
}

export interface SkippedLine {
  lineNo: number;
  raw: string;
  reason: 'header' | 'title' | 'junk';
}

export interface ParseResult {
  rows: ParsedRow[];
  /** Ana ayraç (dönüşümlü biçimde null) */
  separator: SeparatorId | null;
  mode: ParseMode;
  stats: ParseStats;
  skipped: SkippedLine[];
  /** Listenin genel yönü */
  orientation: 'en-left' | 'tr-left' | 'mixed';
}

export interface ParseOptions {
  separator?: SeparatorId | string | 'auto';
  mode?: 'auto' | ParseMode;
  /** Setteki mevcut kayıtlar (tekrar kontrolü) */
  existing?: { en: string; tr: string }[];
  /** CSV tırnaklamasını zorla (dosya .csv ise) */
  csv?: boolean;
}

export interface EntryDraft {
  en: string;
  tr: string;
  example?: string;
  note?: string;
}

// ---------------------------------------------------------------- Ayraçlar

export const SEPARATORS: { id: SeparatorId; label: string; sample: string }[] = [
  { id: 'tab', label: 'Sekme (Excel)', sample: 'give up ⇥ vazgeçmek' },
  { id: 'dash', label: 'Tire', sample: 'give up - vazgeçmek' },
  { id: 'equals', label: 'Eşittir', sample: 'give up = vazgeçmek' },
  { id: 'colon', label: 'İki nokta', sample: 'give up: vazgeçmek' },
  { id: 'semicolon', label: 'Noktalı virgül', sample: 'give up; vazgeçmek' },
  { id: 'comma', label: 'Virgül', sample: 'give up, vazgeçmek' },
  { id: 'pipe', label: 'Dikey çizgi', sample: 'give up | vazgeçmek' },
  { id: 'arrow', label: 'Ok', sample: 'give up -> vazgeçmek' },
  { id: 'slash', label: 'Eğik çizgi', sample: 'give up / vazgeçmek' },
  { id: 'spaces', label: 'Boşluklar', sample: 'give up     vazgeçmek' },
  { id: 'hyphen', label: 'Bitişik tire', sample: 'give up-vazgeçmek' },
];

export const SEPARATOR_LABELS: Record<SeparatorId, string> = Object.fromEntries(
  SEPARATORS.map((s) => [s.id, s.label]),
) as Record<SeparatorId, string>;

/** Algılama önceliği: listede önce gelen, eşitlikte kazanır. */
const ORDER: SeparatorId[] = ['tab', 'dash', 'arrow', 'equals', 'pipe', 'colon', 'semicolon', 'slash', 'spaces', 'comma', 'hyphen'];
const STRONG: SeparatorId[] = ['tab', 'dash', 'arrow', 'equals', 'pipe', 'colon', 'semicolon'];
/** Yedek olarak kullanılırken dil karşıtlığı şartı aranan zayıf ayraçlar */
const WEAK: SeparatorId[] = ['comma', 'spaces', 'hyphen', 'slash'];

const SEP_RE: Record<Exclude<SeparatorId, 'hyphen'>, RegExp> = {
  tab: /[ \u3000]*\t[\t ]*/g,
  dash: /\s+[-–—]+\s+|\s*[–—]+\s*/g,
  arrow: /\s*(?:<?-+>|<?=+>|[→⇒➔➜⟶⟹↔⇔➡])\s*/g,
  equals: /\s*(?<![<>!=])={1,2}(?![=>])\s*/g,
  pipe: /\s*[|¦│]\s*/g,
  colon: /\s*(?<!\d)[:：]\s*|\s*[:：](?!\d)\s*/g,
  semicolon: /\s*[;؛]\s*/g,
  slash: /\s+\/\s+/g,
  spaces: / {2,}/g,
  comma: /\s*[,，]\s*/g,
};

/** Kullanıcının verdiği ayraç metnini kimliğe çevirir ("\t" → tab, " - " → dash …). */
export function normalizeSeparator(s: string | undefined | null): SeparatorId | 'auto' {
  if (!s || s === 'auto') return 'auto';
  if ((ORDER as string[]).includes(s)) return s as SeparatorId;
  const t = s.trim();
  if (s === '\t' || s === '\\t') return 'tab';
  if (/^ {2,}$/.test(s)) return 'spaces';
  if (s !== t && /^[-–—]$/.test(t)) return 'dash';
  if (t === '–' || t === '—') return 'dash';
  if (t === '-') return 'hyphen';
  if (t === '=' || t === '==') return 'equals';
  if (/^(?:->|=>|→|⇒)$/.test(t)) return 'arrow';
  if (t === ':') return 'colon';
  if (t === ';') return 'semicolon';
  if (t === '|') return 'pipe';
  if (t === ',') return 'comma';
  if (t === '/') return 'slash';
  return 'auto';
}

// ---------------------------------------------------------------- Metin yardımcıları

/** Parantez, köşeli parantez ve tırnak içini maskeler (ayraç arama sırasında yok sayılır). */
function mask(s: string): string {
  const out = s.split('');
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', '“': '”', '«': '»' };
  let i = 0;
  while (i < s.length) {
    const open = s[i];
    const close = pairs[open];
    if (close) {
      const j = s.indexOf(close, i + 1);
      if (j > i) {
        for (let k = i + 1; k < j; k++) out[k] = '\u0001';
        i = j + 1;
        continue;
      }
    }
    i++;
  }
  return out.join('');
}

interface Split {
  parts: string[];
  delims: string[];
}

function splitRegex(re: RegExp, s: string): Split {
  const m = mask(s);
  const parts: string[] = [];
  const delims: string[] = [];
  let last = 0;
  re.lastIndex = 0;
  for (const x of m.matchAll(re)) {
    if (!x[0].length || x.index === undefined) continue;
    if (x.index === 0 && x[0].trim() === '') continue;
    parts.push(s.slice(last, x.index));
    delims.push(s.slice(x.index, x.index + x[0].length));
    last = x.index + x[0].length;
  }
  parts.push(s.slice(last));
  return { parts, delims };
}

const HYPHEN_RE = /[-–—]/g;

/** Bitişik tire: dil sınırına en uygun tireden böler ("well-known-iyi bilinen"). */
function splitHyphen(s: string, score: (t: string) => LangScore): Split | null {
  const m = mask(s);
  let best: { i: number; c: number; len: number } | null = null;
  HYPHEN_RE.lastIndex = 0;
  for (const x of m.matchAll(HYPHEN_RE)) {
    const i = x.index ?? 0;
    if (i === 0) continue;
    // "--" gibi ardışık tireleri tek ayraç say
    let j = i;
    while (j + 1 < s.length && /[-–—]/.test(s[j + 1])) j++;
    if (i > 0 && /[-–—]/.test(s[i - 1])) continue;
    const L = s.slice(0, i).trim();
    const R = s.slice(j + 1).trim();
    if (!L || !R) continue;
    const c = Math.abs(score(L).score - score(R).score);
    if (!best || c > best.c) best = { i, c, len: j - i + 1 };
  }
  if (!best) return null;
  return { parts: [s.slice(0, best.i), s.slice(best.i + best.len)], delims: [s.slice(best.i, best.i + best.len)] };
}

function splitWith(sep: SeparatorId, s: string, score: (t: string) => LangScore): Split | null {
  if (sep === 'hyphen') return splitHyphen(s, score);
  const r = splitRegex(SEP_RE[sep], s);
  return r.parts.length > 1 ? r : null;
}

/** Ayraç bu satırda geçiyor mu (hızlı kontrol) */
function hasSep(sep: SeparatorId, s: string): boolean {
  const m = mask(s);
  if (sep === 'hyphen') return /\S[-–—]|[-–—]\S/.test(m.replace(/^[-–—]+/, ''));
  const re = SEP_RE[sep];
  re.lastIndex = 0;
  for (const x of m.matchAll(re)) {
    if (!x.index && x[0].trim() === '') continue;
    const before = s.slice(0, x.index).trim();
    const after = s.slice((x.index ?? 0) + x[0].length).trim();
    if (before && after) return true;
  }
  return false;
}

const QUOTE_PAIRS: [string, string][] = [['"', '"'], ['“', '”'], ['„', '“'], ['«', '»'], ['‘', '’'], ["'", "'"]];

/** Bir parçayı temizler: tırnak, fazla boşluk, sondaki noktalama. */
export function cleanPart(p: string): string {
  let t = p.replace(/\s+/g, ' ').trim();
  for (let n = 0; n < 2; n++) {
    for (const [a, b] of QUOTE_PAIRS) {
      if (t.length >= 2 && t.startsWith(a) && t.endsWith(b)) {
        t = t.slice(a.length, t.length - b.length).trim();
        if (a === '"') t = t.replace(/""/g, '"');
      }
    }
  }
  // Tek taraflı kalmış çift tırnak
  if (/^["“”]/.test(t) && !/["“”].*["“”]/.test(t.slice(1))) t = t.slice(1).trim();
  if (/["“”]$/.test(t) && (t.match(/["“”]/g)?.length ?? 0) === 1) t = t.slice(0, -1).trim();
  t = t.replace(/[,;]+$/, '').trim();
  if (!/[\p{L}\p{N}]/u.test(t)) return '';
  // Kısa parçalarda sondaki nokta ("vazgeçmek.") — kısaltmalar ve cümleler korunur
  if (/[^.]\.$/.test(t) && wordCount(t) <= 3 && !/\.\S/.test(t.slice(0, -1)) && !/\b(?:sth|sb|smb|smth|etc|vs|vb|e\.g|i\.e|adj|adv|n|v)\.$/i.test(t)) {
    t = t.slice(0, -1).trim();
  }
  return t;
}

const POS_RE = /^\(?(?:n|v|vt|vi|adj|adv|prep|conj|pron|int|det|phr\.?\s?v|phrasal(?: verb)?|noun|verb|adjective|adverb|preposition|conjunction|pronoun|idiom|phrase|expression|isim|fiil|sıfat|zarf|edat|bağlaç|zamir|deyim|kalıp|ünlem)\.?\)?$/i;
const IPA_RE = /^[/[].*[/\]]$|[əˈˌʃʒθðŋɪʊæɑɔʌɜːɒ]/;
const NUMERIC_RE = /^[(#]?\d{1,4}[.)\]]?$/;

// ---------------------------------------------------------------- Satır hazırlama

interface Line {
  lineNo: number;
  raw: string;
  /** Numara/madde işareti temizlenmiş içerik */
  text: string;
  blank: boolean;
  /** Sol taraf boş olabilir: tire madde işareti ("- vazgeçmek") ya da boş ilk sütun ("\tvazgeçmek") */
  dashBullet: boolean;
  /** Satır sonunda sarkan ayraç vardı ("give up -"); kaldırılan ayraç */
  dangling: string;
  section: number;
}

const NUM_PREFIX_RE = /^(?:\(\d{1,4}\)|\[\d{1,4}\]|\d{1,4}[.)\]:](?!\d)|\d{1,4}\s*[-–—]\s+|\d{1,4}-(?=\p{L})|#\d{1,4}\s*|\d{1,4}\t)\s*/u;
const LETTER_PREFIX_RE = /^\(?[a-zA-Z]\)\s+/;
const BULLET_RE = /^(?:[•·●○◦▪▫■□►▸▹‣⁃∙➤➢✓✔☐☑✗✘*+>]+\s*|\[[ xX✓]?\]\s*)/;
const DASH_BULLET_RE = /^[-–—]+\s+/;
const PLAIN_NUM_RE = /^\d{1,4}\s+(?=\p{L})/u;
const LETTER_DOT_RE = /^[a-zA-Z]\.\s+/;
const DANGLING_RE = /\s*(?:[-–—=:;|,→]|->|=>)\s*$/;

function normalizeText(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/[\u00A0\u2007\u202F\u2009\u200A]/g, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/(^|\s)[:;=]-?[)(DPpOo]+(?=\s|$)/gm, '$1')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '');
}

function prepareLines(text: string, csv: boolean): Line[] {
  let rawLines = normalizeText(text).split('\n');
  // CSV: tırnak içinde satır sonu olan alanları birleştir
  if (csv) {
    const merged: string[] = [];
    let buf: string | null = null;
    for (const l of rawLines) {
      buf = buf === null ? l : `${buf} ${l}`;
      if ((buf.match(/"/g)?.length ?? 0) % 2 === 0) {
        merged.push(buf);
        buf = null;
      }
    }
    if (buf !== null) merged.push(buf);
    rawLines = merged;
  }
  const trimmed = rawLines.map((l) => l.replace(/^[ \u3000]+|[\s]+$/g, ''));
  const content = trimmed.filter((l) => l.trim());
  const plainNum = content.filter((l) => PLAIN_NUM_RE.test(l)).length >= Math.max(2, content.length * 0.5);
  const letterDot = content.filter((l) => LETTER_DOT_RE.test(l)).length >= Math.max(3, content.length * 0.5);

  return trimmed.map((l, i) => {
    let t = l.trim();
    let dashBullet = /^\t+\S/.test(l);
    for (let n = 0; n < 3; n++) {
      const before = t;
      t = t.replace(NUM_PREFIX_RE, '').replace(LETTER_PREFIX_RE, '').replace(BULLET_RE, '');
      if (plainNum) t = t.replace(PLAIN_NUM_RE, '');
      if (letterDot) t = t.replace(LETTER_DOT_RE, '');
      if (DASH_BULLET_RE.test(t)) {
        t = t.replace(DASH_BULLET_RE, '');
        dashBullet = true;
      }
      t = t.trim();
      if (t === before) break;
    }
    let dangling = '';
    const dm = DANGLING_RE.exec(t);
    if (dm && /\p{L}/u.test(t)) {
      const stripped = t.slice(0, dm.index);
      if (stripped && !/[-–—]$/.test(stripped)) {
        dangling = dm[0].trim();
        t = stripped.trim();
      }
    }
    return { lineNo: i + 1, raw: l, text: t, blank: !t, dashBullet, dangling, section: 0 };
  });
}

// ---------------------------------------------------------------- Başlık tespiti

type HeaderLang = 'en' | 'tr' | 'x';
const HEADER_WORDS = new Map<string, { c: string; l: HeaderLang }>();
function hw(concept: string, en: string, tr: string, x = '') {
  for (const w of en.split(' ').filter(Boolean)) HEADER_WORDS.set(w, { c: concept, l: 'en' });
  for (const w of tr.split(' ').filter(Boolean)) HEADER_WORDS.set(w, { c: concept, l: 'tr' });
  for (const w of x.split(' ').filter(Boolean)) HEADER_WORDS.set(w, { c: concept, l: 'x' });
}
hw('LANG_EN', 'english', 'ingilizce ingilizcesi', 'en eng ing');
hw('LANG_TR', 'turkish', 'türkçe turkce türkçesi', 'tr tur trk');
hw('TERM', 'term terms', 'terim terimler');
hw('DEF', 'definition definitions', 'tanım tanim tanımı tanımlar');
hw('WORD', 'word words vocabulary vocab', 'kelime kelimeler kelimesi sözcük sözcükler');
hw('MEANING', 'meaning meanings', 'anlam anlamı anlami anlamlar anlamları karşılık karşılığı karşılıkları');
hw('TRANS', 'translation translations', 'çeviri çevirisi tercüme');
hw('EX', 'example examples', 'örnek örnekler örneği');
hw('SENT', 'sentence sentences', 'cümle cümleler cümlesi');
hw('VERB', 'verb verbs', 'fiil fiiller');
hw('PHRASAL', 'phrasal', '');
hw('PHRASE', 'phrase phrases expressions expression', 'kalıp kalıplar kalıpları ifade ifadeler');
hw('IDIOM', 'idiom idioms', 'deyim deyimler');
hw('FRONT', 'front', 'ön');
hw('BACK', 'back', 'arka');
hw('Q', 'question questions', 'soru sorular');
hw('A', 'answer answers', 'cevap cevaplar yanıt');
hw('UNIT', 'unit', 'ünite unite');
hw('LESSON', 'lesson', 'ders');
hw('WEEK', 'week', 'hafta');
hw('DAY', 'day', 'gün');
hw('LIST', 'list', 'liste listesi');
hw('PART', 'part chapter section', 'bölüm kısım');
hw('PAGE', 'page', 'sayfa');
hw('NEW', 'new', 'yeni');
hw('AND', 'and', 've');
hw('NO', 'no nr num number', 'sıra numara');
hw('TYPE', 'type pos pronunciation', 'tür tip okunuş telaffuz');
hw('SET', 'set deck', 'deste');
hw('TEST', 'test quiz', 'sınav');
hw('NOTES', 'notes note', 'notlar not açıklama');
hw('MY', 'my', 'benim');

function headerWords(s: string): { c: string; l: HeaderLang }[] | null {
  // Büyük harfli başlıklar için iki küçültme de denenir: "UNIT" → unit, "KALIP" → kalıp
  const words = s.match(/[\p{L}]+/gu) ?? [];
  if (!words.length) return null;
  const out: { c: string; l: HeaderLang }[] = [];
  for (const w of words) {
    const h = HEADER_WORDS.get(w.toLocaleLowerCase('tr')) ?? HEADER_WORDS.get(w.replace(/İ/g, 'i').toLowerCase().replace(/\u0307/g, ''));
    if (!h) return null;
    out.push(h);
  }
  return out;
}

type ColumnKind = 'en' | 'tr' | 'example' | 'note' | 'skip';

interface HeaderInfo {
  kind: 'header' | 'title';
  orientation?: 'en-left' | 'tr-left';
  /** Sütun başlıkları tanındıysa: ayraç ve sütun eşlemesi (ör. "Set,İngilizce,Türkçe,Örnek cümle,Not") */
  columns?: { sep: SeparatorId; kinds: ColumnKind[] };
}

const COLUMN_OF: Record<string, ColumnKind> = {
  LANG_EN: 'en', TERM: 'en', WORD: 'en', FRONT: 'en', Q: 'en',
  LANG_TR: 'tr', DEF: 'tr', MEANING: 'tr', TRANS: 'tr', BACK: 'tr', A: 'tr',
  EX: 'example', SENT: 'example', NOTES: 'note',
};

/** Başlık satırından sütun eşlemesi çıkarır; İngilizce ve Türkçe sütunu bulunamazsa null. */
function headerColumns(t: string): HeaderInfo['columns'] | undefined {
  for (const sep of ['tab', 'comma', 'semicolon', 'pipe'] as SeparatorId[]) {
    const r = splitRegex(SEP_RE[sep as Exclude<SeparatorId, 'hyphen'>], t);
    if (r.parts.length < 2) continue;
    const kinds: ColumnKind[] = r.parts.map((p) => {
      const hs = headerWords(cleanPart(p).replace(/\d+/g, ' '));
      if (!hs) return 'skip';
      for (const h of hs) if (COLUMN_OF[h.c]) return COLUMN_OF[h.c];
      return 'skip';
    });
    // "Kelime, Anlam": ilk sütun İngilizce sayılır
    if (kinds.filter((k) => k === 'en').length === 1 && kinds.filter((k) => k === 'tr').length === 1) return { sep, kinds };
    return undefined;
  }
  return undefined;
}

const ANY_SEP_RE = /\t|\s+[-–—]+\s+|[–—=:;|,→]|->|=>/;

function detectHeader(line: string, isFirst: boolean, trailing = ''): HeaderInfo | null {
  const t = line.trim();
  if (/^#{1,6}\s/.test(t)) return { kind: 'title' };
  if (/^(?:note|not|nb|n\.b\.|dipnot)\s*:/i.test(t) && wordCount(t) >= 5) return { kind: 'title' };
  // Süslü başlık: "=== Unit 3 ===", "--- Kelimeler ---"
  if (/^[=\-–—*#~_]{2,}.*[=\-–—*#~_]{2,}$/.test(t) && /\p{L}/u.test(t)) return { kind: 'title' };
  const parts = t.split(/\t| {2,}|\s+[-–—/|]+\s+|[–—=:;|,→]|->|=>/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const hs = parts.map((p) => headerWords(p.replace(/\d+/g, ' ')));
    if (hs.some((h) => !h)) return null;
    const hh = hs as { c: string; l: HeaderLang }[][];
    // "word - kelime", "sentence - cümle" bir kayıttır, başlık değil
    if (hh.length === 2 && hh[0].length === 1 && hh[1].length === 1 && hh[0][0].c === hh[1][0].c && hh[0][0].l !== hh[1][0].l) return null;
    const first = hh[0].map((h) => h.c);
    const second = hh[1].map((h) => h.c);
    let orientation: HeaderInfo['orientation'];
    if (first.includes('LANG_EN') && second.includes('LANG_TR')) orientation = 'en-left';
    if (first.includes('LANG_TR') && second.includes('LANG_EN')) orientation = 'tr-left';
    const columns = hh.length > 2 || first.includes('SET') ? headerColumns(t) : undefined;
    return { kind: 'header', orientation, columns };
  }
  // Tek parçalı başlık satırları
  const noDigits = t.replace(/\d+/g, ' ');
  const hs = headerWords(noDigits);
  const hasDigit = /\d/.test(t);
  if (trailing === ':' && !ANY_SEP_RE.test(t)) {
    if (hs || wordCount(t) >= 4) return { kind: 'title' };
    return null;
  }
  if (!hs) return null;
  // "lesson ders" gibi aynı kavramın iki dildeki karşılığı bir kayıttır
  if (hs.length === 2 && hs[0].c === hs[1].c && hs[0].l !== hs[1].l) return null;
  const plural = /(?:s|ler|lar)$/i.test(t) && t.length >= 4;
  if (hs.length >= 2 || hasDigit || (isFirst && (plural || hs.some((h) => h.c === 'LANG_EN' || h.c === 'LANG_TR')))) {
    return { kind: 'title' };
  }
  return null;
}

// ---------------------------------------------------------------- Satır adayları

interface Piece {
  text: string;
  /** Temizlenmemiş hali */
  orig?: string;
  /** Önceki parçayla arasındaki ayraç metni */
  delim: string;
}

interface Cand {
  lineNo: number;
  /** Bölüm (boş satır ya da başlıkla ayrılan kısım) */
  section: number;
  raw: string;
  pieces: Piece[];
  sep: SeparatorId | null;
  example?: string;
  note?: string;
  pos?: string;
  missing?: 'left' | 'right' | 'single';
  /** Sütun başlığından gelen kesin eşleme */
  fixed?: { en: string; tr: string };
  boundary?: boolean;
  weakSplit?: boolean;
  // Hesaplananlar
  enLeft: { en: string; tr: string };
  trLeft: { en: string; tr: string };
  evidence: number;
  sL: LangScore;
  sR: LangScore;
}

const EXAMPLE_LINE_RE = /^(?:e\.\s?g\.?|eg\.?|ex\.?|example|örnek|ör\.?|örn\.?|sentence|cümle|i\.\s?e\.)\s*[:\-–—.)]\s*(.+)$/i;

function joinPieces(ps: Piece[], sep: SeparatorId | null): string {
  return ps
    .map((p, i) => {
      if (i === 0) return p.text;
      if (sep === 'hyphen') return p.delim + p.text;
      if (sep === 'semicolon') return '; ' + p.text;
      return ', ' + p.text;
    })
    .join('');
}

const T_CONF = 2.5;
const SAME_LANG = 3;

function evaluate(c: Cand, score: (t: string) => LangScore): void {
  if (c.fixed && !c.missing) {
    c.enLeft = c.trLeft = c.fixed;
    c.evidence = -100;
    c.sL = score(c.fixed.en);
    c.sR = score(c.fixed.tr);
    return;
  }
  const ps = c.pieces;
  if (ps.length < 2) {
    const only = ps[0]?.text ?? '';
    const s = score(only);
    c.sL = s;
    c.sR = score('');
    c.enLeft = c.trLeft = s.score >= LANG_THRESHOLD ? { en: '', tr: only } : { en: only, tr: '' };
    c.evidence = 0;
    return;
  }
  const s = ps.map((p) => score(p.text).score);
  const m = ps.length;
  let bestEN = { k: 1, obj: -Infinity };
  let bestTR = { k: 1, obj: -Infinity };
  for (let k = 1; k < m; k++) {
    let objEN = 0;
    for (let i = 0; i < m; i++) objEN += i < k ? -s[i] : s[i];
    const objTR = -objEN;
    // Eşitlikte Türkçe tarafı geniş tutulur (İngilizce tek anlam, Türkçe birden çok anlam olağandır)
    if (objEN > bestEN.obj + 1e-9) bestEN = { k, obj: objEN };
    if (objTR >= bestTR.obj - 1e-9) bestTR = { k, obj: objTR };
  }
  c.enLeft = { en: joinPieces(ps.slice(0, bestEN.k), c.sep), tr: joinPieces(ps.slice(bestEN.k), c.sep) };
  c.trLeft = { tr: joinPieces(ps.slice(0, bestTR.k), c.sep), en: joinPieces(ps.slice(bestTR.k), c.sep) };
  c.evidence = (bestTR.obj - bestEN.obj) / 2;
  const left = c.evidence > 0 ? c.trLeft.tr : c.enLeft.en;
  const right = c.evidence > 0 ? c.trLeft.en : c.enLeft.tr;
  c.sL = score(left);
  c.sR = score(right);
}

/** Parçalardan tür etiketi, okunuş, numara ve sondaki örnek cümleleri ayırır. */
function extractExtras(c: Cand, score: (t: string) => LangScore): void {
  const keep: Piece[] = [];
  for (const p of c.pieces) {
    if (NUMERIC_RE.test(p.text)) continue;
    if (POS_RE.test(p.text)) {
      c.pos = p.text.replace(/^\(|\)$/g, '');
      continue;
    }
    if (IPA_RE.test(p.text) && wordCount(p.text) <= 3 && /[/[\]ˈəː]/.test(p.text)) {
      c.note = c.note ? `${c.note} ${p.text}` : p.text;
      continue;
    }
    keep.push(p);
  }
  const put = (text: string, kind: 'auto' | 'short') => {
    const s = score(text).score;
    if (s >= LANG_THRESHOLD) c.note = c.note ? `${text} ${c.note}` : text;
    else if (kind === 'short' && wordCount(text) < 2 && !/[.!?]$/.test(text)) c.note = c.note ? `${text} ${c.note}` : text;
    else c.example = c.example ? `${text} ${c.example}` : text;
  };
  // Virgül/noktalı virgül: cümlenin kendisi ayraç içerebilir ("In spite of the rain, we went out.")
  if ((c.sep === 'comma' || c.sep === 'semicolon') && keep.length > 3) {
    for (let j = 2; j < keep.length - 1; j++) {
      const tail = keep.slice(j);
      if (!/^["“'‘(]?\p{Lu}/u.test(tail[0].text)) continue;
      const text = cleanPart(tail.map((p, i) => (i ? p.delim : '') + (p.orig ?? p.text)).join(''));
      if (isSentenceLike(text) && /[.!?…]["'”’)]?$/.test(text)) {
        keep.splice(j);
        put(text, 'auto');
        break;
      }
    }
  }
  // Sondaki cümleler: İngilizce → örnek, Türkçe → not (en az iki parça kalmalı)
  while (keep.length > 2) {
    const last = keep[keep.length - 1];
    if (isSentenceLike(last.text)) {
      keep.pop();
      put(last.text, 'auto');
      continue;
    }
    // "kelime ⇥ anlam ⇥ kısa örnek": ilk iki sütun karşıt dilde, son sütun ilk sütunun dilinde → ek bilgi
    const s0 = score(keep[0].text).score;
    const s1 = score(keep[1].text).score;
    const sl = score(last.text).score;
    if (Math.abs(s0 - s1) >= 3 && Math.sign(s0) !== Math.sign(s1) && Math.sign(sl) === Math.sign(s0) && Math.abs(sl) >= LANG_THRESHOLD) {
      keep.pop();
      put(last.text, 'short');
      continue;
    }
    break;
  }
  c.pieces = keep;
}

/** Ayraç yoksa sözcük sınırında dil değişimini arar ("give up vazgeçmek"). */
function boundarySplit(text: string, score: (t: string) => LangScore): Split | null {
  const words = text.split(/\s+/);
  if (words.length < 2 || words.length > 12) return null;
  let best: { k: number; c: number } | null = null;
  for (let k = 1; k < words.length; k++) {
    const a = score(words.slice(0, k).join(' ')).score;
    const b = score(words.slice(k).join(' ')).score;
    // Bir taraf kesin bir dilde, öbür taraf o dilde değil ("abandon terk etmek")
    const strongA = Math.abs(a) >= SAME_LANG && b * Math.sign(a) < 1;
    const strongB = Math.abs(b) >= SAME_LANG && a * Math.sign(b) < 1;
    const both = Math.sign(a) !== Math.sign(b) && Math.abs(a) >= LANG_THRESHOLD && Math.abs(b) >= LANG_THRESHOLD;
    if (!both && !strongA && !strongB) continue;
    const c = Math.abs(a - b);
    if (!best || c > best.c) best = { k, c };
  }
  if (!best || best.c < 5) return null;
  return { parts: [words.slice(0, best.k).join(' '), words.slice(best.k).join(' ')], delims: [' '] };
}

function piecesFrom(split: Split): Piece[] {
  return split.parts.map((p, i) => ({ text: p, delim: i === 0 ? '' : split.delims[i - 1] }));
}

function emptyCand(line: Line): Cand {
  const z = scoreLang('');
  return {
    lineNo: line.lineNo,
    section: line.section,
    raw: line.raw,
    pieces: [],
    sep: null,
    enLeft: { en: '', tr: '' },
    trLeft: { en: '', tr: '' },
    evidence: 0,
    sL: z,
    sR: z,
  };
}

function contrastOk(split: Split, score: (t: string) => LangScore): boolean {
  const ps = split.parts.map(cleanPart).filter(Boolean);
  if (ps.length < 2) return false;
  const a = score(ps[0]).score;
  const b = score(ps.slice(1).join(' ')).score;
  return Math.abs(a - b) >= 2 && !(Math.abs(a) >= SAME_LANG && Math.abs(b) >= SAME_LANG && Math.sign(a) === Math.sign(b));
}

function buildPairCand(
  line: Line,
  primary: SeparatorId | null,
  allowFallback: boolean,
  score: (t: string) => LangScore,
): Cand {
  const c = emptyCand(line);
  const text = line.text;
  let split: Split | null = primary ? splitWith(primary, text, score) : null;
  let sep = primary;
  if (split && primary && WEAK.includes(primary) && primary !== 'comma' && !contrastOk(split, score)) {
    // zayıf ana ayraç bu satırda anlamsız bölüyor olabilir; yedekleri de dene
    const alt = allowFallback ? tryFallback(text, primary, score) : null;
    if (alt) ({ split, sep } = alt);
  }
  if (!split && allowFallback) {
    const alt = tryFallback(text, primary, score);
    if (alt) {
      ({ split, sep } = alt);
      if (WEAK.includes(alt.sep)) c.weakSplit = true;
    }
  }
  if (!split && allowFallback && !line.dangling && !line.dashBullet) {
    split = boundarySplit(text, score);
    if (split) {
      c.boundary = true;
      sep = null;
    }
  }
  c.sep = sep;
  if (!split) {
    c.pieces = [{ text: cleanPart(text), delim: '' }];
    c.missing = line.dashBullet ? 'left' : line.dangling ? 'right' : 'single';
    return c;
  }
  const raw = piecesFrom(split).map((p) => ({ ...p, orig: p.text, text: cleanPart(p.text) }));
  const nonEmpty = raw.filter((p) => p.text);
  if (nonEmpty.length < 2) {
    c.pieces = nonEmpty.length ? nonEmpty : [{ text: '', delim: '' }];
    c.missing = raw[0]?.text ? 'right' : 'left';
    return c;
  }
  c.pieces = nonEmpty;
  extractExtras(c, score);
  if (c.pieces.length < 2) c.missing = 'single';
  return c;
}

function tryFallback(text: string, primary: SeparatorId | null, score: (t: string) => LangScore): { split: Split; sep: SeparatorId } | null {
  for (const id of ORDER) {
    if (id === primary) continue;
    if (!hasSep(id, text)) continue;
    const sp = splitWith(id, text, score);
    if (!sp) continue;
    // 3+ boşluk (PDF sütunu) bilinçli bir ayraçtır; diğer zayıf ayraçlarda dil karşıtlığı aranır
    const deliberate = id === 'spaces' && / {3,}/.test(text);
    if (WEAK.includes(id) && !deliberate && !contrastOk(sp, score)) continue;
    return { split: sp, sep: id };
  }
  return null;
}

// ---------------------------------------------------------------- Ana fonksiyon

export function parseList(text: string, opts: ParseOptions = {}): ParseResult {
  const memo = new Map<string, LangScore>();
  const score = (t: string): LangScore => {
    let v = memo.get(t);
    if (!v) {
      v = scoreLang(t);
      memo.set(t, v);
    }
    return v;
  };

  const csv = opts.csv ?? /^"[^"]*"\s*[,;]\s*"/m.test(text);
  const lines = prepareLines(text, csv);
  const skipped: SkippedLine[] = [];
  /** Bölüm başlığının belirttiği yön ("Türkçe ⇥ İngilizce") */
  const sectionHeader = new Map<number, 'en-left' | 'tr-left'>();
  const sectionColumns = new Map<number, NonNullable<HeaderInfo['columns']>>();

  // Başlıklar ve gereksiz satırlar; bölümlere ayırma
  const content: Line[] = [];
  let seenContent = 0;
  let section = 0;
  let sectionHasRows = false;
  const newSection = () => {
    section++;
    sectionHasRows = false;
  };
  for (const l of lines) {
    if (l.blank) {
      if (sectionHasRows) newSection();
      l.section = section;
      content.push(l);
      continue;
    }
    if (!/\p{L}/u.test(l.text)) {
      skipped.push({ lineNo: l.lineNo, raw: l.raw, reason: 'junk' });
      continue;
    }
    const cols = sectionColumns.get(section);
    const h = cols && hasSep(cols.sep, l.text) ? null : detectHeader(l.text, seenContent === 0, l.dangling);
    if (h) {
      skipped.push({ lineNo: l.lineNo, raw: l.raw, reason: h.kind });
      if (sectionHasRows || sectionHeader.has(section)) newSection();
      if (h.orientation) sectionHeader.set(section, h.orientation);
      if (h.columns) sectionColumns.set(section, h.columns);
      continue;
    }
    seenContent++;
    l.section = section;
    sectionHasRows = true;
    content.push(l);
  }
  const nonBlank = content.filter((l) => !l.blank);

  // Ana ayraç
  const forced = normalizeSeparator(opts.separator);
  let primary: SeparatorId | null = null;
  const coverage = new Map<SeparatorId, number>();
  for (const id of ORDER) coverage.set(id, nonBlank.reduce((n, l) => n + (hasSep(id, l.text) ? 1 : 0), 0));
  if (forced !== 'auto') primary = forced;
  else {
    const margin = Math.max(1, Math.round(nonBlank.length * 0.1));
    for (const id of ORDER) {
      const cv = coverage.get(id) ?? 0;
      if (!cv) continue;
      if (!primary || cv > (coverage.get(primary) ?? 0) + margin) primary = id;
    }
  }

  // Biçim: satır başına çift mi, dönüşümlü satırlar mı?
  let mode: ParseMode;
  if (opts.mode === 'pairs-per-line' || opts.mode === 'alternating-lines') mode = opts.mode;
  else mode = sectionColumns.size ? 'pairs-per-line' : detectMode(content, nonBlank, score);

  const cands = mode === 'alternating-lines' ? buildAlternating(content, score) : buildPairs(content, primary, forced === 'auto', score, skipped, sectionColumns);
  for (const c of cands) evaluate(c, score);

  const rows = decide(cands, sectionHeader);
  skipped.sort((a, b) => a.lineNo - b.lineNo);
  const marked = markDuplicates(rows, opts.existing);
  const conf = marked.filter((r) => r.status !== 'error' && !r.flags.lowConf);
  const trLeftN = conf.filter((r) => r.swapped).length;
  const orientation = !conf.length ? 'en-left' : trLeftN / conf.length >= 0.9 ? 'tr-left' : trLeftN / conf.length <= 0.1 ? 'en-left' : 'mixed';
  return {
    rows: marked,
    separator: mode === 'alternating-lines' ? null : primary,
    mode,
    stats: computeStats(marked),
    skipped,
    orientation,
  };
}

function buildPairs(
  content: Line[],
  primary: SeparatorId | null,
  allowFallback: boolean,
  score: (t: string) => LangScore,
  skipped: SkippedLine[],
  sectionColumns: Map<number, NonNullable<HeaderInfo['columns']>> = new Map(),
): Cand[] {
  const out: Cand[] = [];
  let prevLineNo = -10;
  for (const l of content) {
    if (l.blank) continue;
    const prev = out[out.length - 1];
    // "e.g. She gave up smoking." → önceki satırın örneği
    const ex = EXAMPLE_LINE_RE.exec(l.text);
    if (ex && prev && wordCount(ex[1]) >= 3) {
      attachExample(prev, cleanPart(ex[1]), score);
      prevLineNo = l.lineNo;
      continue;
    }
    // Ayracı olmayan tek başına İngilizce cümle → önceki satırın örneği
    if (prev && !prev.missing && l.lineNo - prevLineNo <= 2 && isSentenceLike(l.text) && wordCount(l.text) >= 4 && /[.!?…]["'”’)]?$/.test(l.text)) {
      const sc = score(l.text);
      const splitsWell = primary && STRONG.includes(primary) && hasSep(primary, l.text);
      if (sc.tr < 1.5 && sc.score < 0 && !splitsWell) {
        attachExample(prev, cleanPart(l.text), score);
        prevLineNo = l.lineNo;
        continue;
      }
    }
    // Sütun başlıklı dosya (ör. uygulamanın CSV dışa aktarımı): sütunları başlığa göre eşle
    const cols = sectionColumns.get(l.section);
    if (cols) {
      const c = columnCand(l, cols, score);
      if (c) {
        out.push(c);
        prevLineNo = l.lineNo;
        continue;
      }
    }
    // "Excel'den kopyaladıklarım:" — iki noktayla biten ara başlık (liste iki noktayla ayrılmamışsa)
    if (l.dangling === ':' && primary !== 'colon' && !ORDER.some((id) => hasSep(id, l.text))) {
      skipped.push({ lineNo: l.lineNo, raw: l.raw, reason: 'title' });
      continue;
    }
    out.push(buildPairCand(l, primary, allowFallback, score));
    prevLineNo = l.lineNo;
  }
  return out;
}

function columnCand(l: Line, cols: NonNullable<HeaderInfo['columns']>, score: (t: string) => LangScore): Cand | null {
  const text = l.dangling ? l.text + l.dangling : l.text;
  const r = splitRegex(SEP_RE[cols.sep as Exclude<SeparatorId, 'hyphen'>], text);
  if (r.parts.length < 2) return null;
  const c = emptyCand(l);
  const f = { en: '', tr: '', example: '', note: '' };
  r.parts.forEach((p, i) => {
    const k = cols.kinds[i];
    if (k && k !== 'skip') f[k] = f[k] ? `${f[k]} ${cleanPart(p)}` : cleanPart(p);
  });
  c.sep = cols.sep;
  c.fixed = { en: f.en, tr: f.tr };
  c.pieces = [{ text: f.en, delim: '' }, { text: f.tr, delim: '' }].filter((p) => p.text);
  if (f.example) c.example = f.example;
  if (f.note) c.note = f.note;
  if (!f.en || !f.tr) c.missing = 'single';
  void score;
  return c;
}

function attachExample(c: Cand, text: string, score: (t: string) => LangScore): void {
  if (score(text).score >= LANG_THRESHOLD) c.note = c.note ? `${c.note} ${text}` : text;
  else if (!c.example) c.example = text;
  else c.note = c.note ? `${c.note} ${text}` : text;
}

function detectMode(content: Line[], nonBlank: Line[], score: (t: string) => LangScore): ParseMode {
  const n = nonBlank.length;
  if (n < 2) return 'pairs-per-line';
  const strong = nonBlank.filter((l) => STRONG.some((id) => hasSep(id, l.text))).length;
  if (strong / n >= 0.5) return 'pairs-per-line';
  // Zayıf ayraçla (virgül, boşluk, bitişik tire) satır içinde dil karşıtlığı var mı?
  let pairGood = 0;
  const splitsWell = new Set<Line>();
  for (const l of nonBlank) {
    let ok = false;
    for (const id of WEAK) {
      if (!hasSep(id, l.text)) continue;
      const sp = splitWith(id, l.text, score);
      if (sp && contrastOk(sp, score)) {
        ok = true;
        break;
      }
    }
    if (!ok && boundarySplit(l.text, score)) ok = true;
    if (ok) {
      pairGood++;
      splitsWell.add(l);
    }
  }
  const { groups: pairs } = makePairs(content);
  let altGood = 0;
  for (const p of pairs) {
    if (p.length < 2 || splitsWell.has(p[0]) || splitsWell.has(p[1])) continue;
    const a = score(p[0].text).score;
    const b = score(p[1].text).score;
    if (Math.abs(a - b) >= 2 && !(Math.abs(a) >= SAME_LANG && Math.abs(b) >= SAME_LANG && Math.sign(a) === Math.sign(b))) altGood++;
  }
  const altQ = (altGood * 2) / n;
  const pairQ = pairGood / n;
  if (altQ >= 0.4 && altQ > pairQ + 0.1) return 'alternating-lines';
  // Hiçbir satırda ayraç yoksa dönüşümlü olmaktan başka anlamlı yorum yok
  const noSep = nonBlank.filter((l) => !ORDER.some((id) => hasSep(id, l.text))).length;
  if (pairQ < 0.15 && noSep / n >= 0.8) return 'alternating-lines';
  return 'pairs-per-line';
}

/** Dönüşümlü satırları gruplar: boş satırla ayrılmış bloklar varsa onları, yoksa ardışık ikilileri kullanır. */
function makePairs(content: Line[]): { groups: Line[][]; byBlocks: boolean } {
  const blocks: Line[][] = [];
  let cur: Line[] = [];
  for (const l of content) {
    if (l.blank) {
      if (cur.length) blocks.push(cur);
      cur = [];
    } else cur.push(l);
  }
  if (cur.length) blocks.push(cur);
  const goodBlocks = blocks.filter((b) => b.length === 2 || b.length === 3).length;
  if (blocks.length >= 2 && goodBlocks / blocks.length >= 0.6) {
    const groups: Line[][] = [];
    for (const b of blocks) {
      if (b.length <= 3) groups.push(b);
      else for (let i = 0; i < b.length; i += 2) groups.push(b.slice(i, i + 2));
    }
    return { groups, byBlocks: true };
  }
  const flat = content.filter((l) => !l.blank);
  const groups: Line[][] = [];
  for (let i = 0; i < flat.length; i += 2) groups.push(flat.slice(i, i + 2));
  return { groups, byBlocks: false };
}

function isExampleSentence(text: string, score: (t: string) => LangScore): boolean {
  if (!isSentenceLike(text) || !/[.!?…]["'”’)]?$/.test(text)) return false;
  const sc = score(text);
  return sc.tr < 1.5 && sc.score < 0;
}

function buildAlternating(content: Line[], score: (t: string) => LangScore): Cand[] {
  // Örnek satırlarını ("e.g. …") ayır, önceki çifte eklenecek
  const exampleOf = new Map<Line, string>();
  const filtered: Line[] = [];
  for (const l of content) {
    const ex = !l.blank ? EXAMPLE_LINE_RE.exec(l.text) : null;
    if (ex && wordCount(ex[1]) >= 3) {
      const prev = [...filtered].reverse().find((x) => !x.blank);
      if (prev) exampleOf.set(prev, cleanPart(ex[1]));
      continue;
    }
    filtered.push(l);
  }
  const { groups, byBlocks } = makePairs(filtered);
  const realigned: Line[][] = [];
  if (byBlocks) realigned.push(...groups);
  else {
    // Ardışık eşleştirme + kayma düzeltmesi
    const flat = filtered.filter((l) => !l.blank);
    let i = 0;
    while (i < flat.length) {
      const prev = realigned[realigned.length - 1];
      // Çiftten sonra gelen İngilizce cümle → örnek
      if (prev && prev.length === 2 && isExampleSentence(flat[i].text, score)) {
        prev.push(flat[i]);
        i += 1;
        continue;
      }
      if (i + 1 >= flat.length) {
        realigned.push([flat[i]]);
        break;
      }
      const a = score(flat[i].text).score;
      const b = score(flat[i + 1].text).score;
      const same = Math.abs(a) >= SAME_LANG && Math.abs(b) >= SAME_LANG && Math.sign(a) === Math.sign(b);
      if (same && i + 2 < flat.length) {
        const c = score(flat[i + 2].text).score;
        if (Math.abs(b - c) >= 2 && Math.sign(b) !== Math.sign(c)) {
          // flat[i] eşsiz kaldı (ör. eksik çeviri)
          realigned.push([flat[i]]);
          i += 1;
          continue;
        }
      }
      realigned.push([flat[i], flat[i + 1]]);
      i += 2;
    }
  }

  const out: Cand[] = [];
  for (const g of realigned) {
    const c = emptyCand(g[0]);
    c.raw = g.map((l) => l.raw).join('\n');
    c.pieces = g.slice(0, 2).map((l, i) => ({ text: cleanPart(l.text), delim: i ? '\n' : '' }));
    for (const extra of g.slice(2)) attachExample(c, cleanPart(extra.text), score);
    for (const l of g) {
      const ex = exampleOf.get(l);
      if (ex) attachExample(c, ex, score);
    }
    if (g.length < 2) c.missing = 'single';
    out.push(c);
  }
  return out;
}

// ---------------------------------------------------------------- Karar

function decide(cands: Cand[], sectionHeader: Map<number, 'en-left' | 'tr-left'>): ParsedRow[] {
  // Yön önseli: önce bölüm başlığı, sonra bölümün kendi çoğunluğu, en son tüm liste
  type Tally = { en: number; tr: number };
  const global: Tally = { en: 0, tr: 0 };
  const bySection = new Map<number, Tally>();
  let sameEN = 0;
  let valid = 0;
  for (const c of cands) {
    if (c.missing) continue;
    valid++;
    const same = sameLangOf(c);
    if (same === 'en') sameEN++;
    if (same || c.boundary) continue;
    const t = bySection.get(c.section) ?? { en: 0, tr: 0 };
    bySection.set(c.section, t);
    if (c.evidence >= T_CONF) {
      t.tr++;
      global.tr++;
    } else if (c.evidence <= -T_CONF) {
      t.en++;
      global.en++;
    }
  }
  const fromTally = (t: Tally | undefined, min: number) => {
    const n = t ? t.en + t.tr : 0;
    if (!t || !n) return { prior: null, strong: false } as const;
    const prior: 'en-left' | 'tr-left' = t.en >= t.tr ? 'en-left' : 'tr-left';
    return { prior, strong: n >= min && Math.max(t.en, t.tr) / n >= 0.9 };
  };
  const globalPrior = fromTally(global, 3);
  const priorFor = (sec: number): { prior: 'en-left' | 'tr-left' | null; strong: boolean } => {
    const h = sectionHeader.get(sec);
    if (h) return { prior: h, strong: true };
    const local = fromTally(bySection.get(sec), 3);
    if (local.strong) return local;
    return globalPrior;
  };
  const enEnList = valid >= 4 && sameEN / valid >= 0.5;

  return cands.map((c) => {
    const flags: RowFlags = {};
    let dir: 'en-left' | 'tr-left' = 'en-left';
    if (c.missing) {
      if (c.fixed) {
        flags.missing = c.fixed.en ? 'tr' : c.fixed.tr ? 'en' : 'side';
        return finalizeRow(makeRow(c, c.fixed, false, 'low', flags));
      }
      // Tek taraf: diline göre yerleştir, eksik tarafı bildir
      const only = c.pieces[0]?.text ?? '';
      const s = c.sL.score;
      const isTr = s >= LANG_THRESHOLD;
      flags.missing = isTr ? 'en' : s <= -LANG_THRESHOLD ? 'tr' : 'side';
      return finalizeRow(makeRow(c, isTr ? { en: '', tr: only } : { en: only, tr: '' }, false, 'low', flags));
    }
    if (c.fixed) {
      if (c.fixed.en.length > 150 || c.fixed.tr.length > 150) flags.long = true;
      return finalizeRow(makeRow(c, c.fixed, false, 'high', flags));
    }
    const same = sameLangOf(c);
    const ev = c.evidence;
    const { prior, strong } = priorFor(c.section);
    let confidence: 'high' | 'low' = 'high';
    if (same) {
      dir = strong && prior ? prior : 'en-left';
      if (!(same === 'en' && enEnList)) {
        flags.sameLang = same;
        confidence = 'low';
      }
    } else if (Math.abs(ev) >= T_CONF && !c.boundary) {
      dir = ev > 0 ? 'tr-left' : 'en-left';
    } else if (strong && prior) {
      dir = prior;
      const contradicts = (prior === 'en-left' ? ev : -ev) >= 1;
      if (contradicts || c.boundary || c.weakSplit) confidence = 'low';
    } else {
      dir = Math.abs(ev) >= 0.5 ? (ev > 0 ? 'tr-left' : 'en-left') : (prior ?? 'en-left');
      confidence = 'low';
    }
    if (c.boundary) {
      flags.boundary = true;
      confidence = 'low';
    }
    if (confidence === 'low') flags.lowConf = true;
    const pair = dir === 'tr-left' ? c.trLeft : c.enLeft;
    const en = c.pos ? `${pair.en} (${c.pos})` : pair.en;
    if (en.length > 150 || pair.tr.length > 150) flags.long = true;
    return finalizeRow(makeRow(c, { en, tr: pair.tr }, dir === 'tr-left', confidence, flags));
  });
}

function sameLangOf(c: Cand): 'tr' | 'en' | undefined {
  if (c.missing) return undefined;
  const a = c.sL.score;
  const b = c.sR.score;
  if (a >= SAME_LANG && b >= SAME_LANG) return 'tr';
  if (a <= -SAME_LANG && b <= -SAME_LANG) return 'en';
  return undefined;
}

function makeRow(c: Cand, pair: { en: string; tr: string }, swapped: boolean, confidence: 'high' | 'low', flags: RowFlags): ParsedRow {
  const row: ParsedRow = {
    id: `r${c.lineNo}`,
    lineNo: c.lineNo,
    raw: c.raw,
    en: pair.en,
    tr: pair.tr,
    swapped,
    confidence,
    status: 'ok',
    issues: [],
    flags,
  };
  if (c.example) row.example = c.example;
  if (c.note) row.note = c.note;
  return row;
}

/** Bayraklardan durum ve açıklamaları yeniden hesaplar. */
export function finalizeRow(row: ParsedRow): ParsedRow {
  const f = row.flags;
  const issues: string[] = [];
  let status: ParsedRow['status'] = 'ok';
  if (!row.en.trim() || !row.tr.trim()) {
    status = 'error';
    if (!row.en.trim() && !row.tr.trim()) issues.push('Satır boş');
    else if (f.missing === 'side') issues.push('Satırda yalnızca bir taraf var — düzenle ya da çıkar');
    else if (!row.tr.trim()) issues.push('Türkçe karşılığı bulunamadı');
    else issues.push('İngilizcesi bulunamadı');
  } else {
    if (f.sameLang === 'tr') issues.push('İki taraf da Türkçe görünüyor');
    else if (f.sameLang === 'en') issues.push('İki taraf da İngilizce görünüyor');
    else if (f.boundary) issues.push('Ayraç yoktu, dil değişiminden bölündü — kontrol et');
    else if (f.lowConf) issues.push('Hangi tarafın İngilizce olduğundan emin değilim');
    if (f.long) issues.push('Çok uzun; iki satır birleşmiş olabilir');
    if (f.sameLang || f.boundary || f.lowConf || f.long) status = 'warning';
  }
  if (row.duplicate === 'list') issues.push(row.duplicateOf ? `Listede tekrar ediyor (satır ${row.duplicateOf})` : 'Listede tekrar ediyor');
  if (row.duplicate === 'deck') issues.push('Bu sette zaten var');
  return { ...row, status, issues, confidence: f.lowConf || f.sameLang || f.boundary ? 'low' : row.confidence };
}

// ---------------------------------------------------------------- Tekrarlar ve yardımcılar

/** Tekrar karşılaştırması için İngilizce anahtar (büyük/küçük harf, baştaki "to", boşluk ve sondaki noktalama yok sayılır). */
export function dupKey(en: string): string {
  return en
    .toLocaleLowerCase('en')
    .replace(/’/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^to\s+(?=\S)/, '')
    .replace(/[.,;:!?]+$/, '')
    .trim();
}

/** Listedeki ve setteki tekrarları işaretler (ilk geçen işaretlenmez). */
export function markDuplicates(rows: ParsedRow[], existing?: { en: string; tr: string }[]): ParsedRow[] {
  const deck = new Set((existing ?? []).map((e) => dupKey(e.en)));
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const k = dupKey(r.en);
    let duplicate: ParsedRow['duplicate'];
    let duplicateOf: number | undefined;
    if (k && r.status !== 'error') {
      if (deck.has(k)) duplicate = 'deck';
      else if (seen.has(k)) {
        duplicate = 'list';
        duplicateOf = seen.get(k);
      } else seen.set(k, r.lineNo);
    }
    if (duplicate === r.duplicate && duplicateOf === r.duplicateOf) return r;
    const next: ParsedRow = { ...r, duplicate, duplicateOf };
    if (!duplicate) {
      delete next.duplicate;
      delete next.duplicateOf;
    }
    return finalizeRow(next);
  });
}

export function computeStats(rows: ParsedRow[]): ParseStats {
  const s: ParseStats = { total: rows.length, ok: 0, warnings: 0, swapped: 0, lowConfidence: 0, errors: 0, duplicates: 0 };
  for (const r of rows) {
    if (r.status === 'ok') s.ok++;
    else if (r.status === 'warning') s.warnings++;
    else s.errors++;
    if (r.swapped && r.status !== 'error') s.swapped++;
    if (r.confidence === 'low' && r.status !== 'error') s.lowConfidence++;
    if (r.duplicate) s.duplicates++;
  }
  return s;
}

/** Bir satırın İngilizce/Türkçe taraflarını değiştirir. confirm: kullanıcı kararı sayılır (belirsizlik uyarısı kalkar). */
export function swapRow(row: ParsedRow, confirm = true): ParsedRow {
  const flags: RowFlags = { ...row.flags };
  if (confirm) {
    delete flags.lowConf;
    delete flags.sameLang;
    delete flags.boundary;
    flags.edited = true;
  }
  if (flags.missing === 'en') flags.missing = 'tr';
  else if (flags.missing === 'tr') flags.missing = 'en';
  return finalizeRow({ ...row, en: row.tr, tr: row.en, swapped: !row.swapped, confidence: confirm ? 'high' : row.confidence, flags });
}

/** Kullanıcı düzenlemesi: uyarılar kalkar, boş taraf varsa hata kalır. */
export function editRow(row: ParsedRow, patch: { en?: string; tr?: string; example?: string }): ParsedRow {
  const next: ParsedRow = {
    ...row,
    en: (patch.en ?? row.en).replace(/\s+/g, ' ').trim(),
    tr: (patch.tr ?? row.tr).replace(/\s+/g, ' ').trim(),
    confidence: 'high',
    flags: { edited: true },
  };
  if (patch.example !== undefined) {
    const ex = patch.example.replace(/\s+/g, ' ').trim();
    if (ex) next.example = ex;
    else delete next.example;
  }
  return finalizeRow(next);
}

/** Hatasız satırları kayıt girdisine çevirir. */
export function rowsToEntries(rows: ParsedRow[]): EntryDraft[] {
  return rows
    .filter((r) => r.status !== 'error' && r.en.trim() && r.tr.trim())
    .map((r) => {
      const e: EntryDraft = { en: r.en.trim(), tr: r.tr.trim() };
      if (r.example) e.example = r.example;
      if (r.note) e.note = r.note;
      return e;
    });
}
