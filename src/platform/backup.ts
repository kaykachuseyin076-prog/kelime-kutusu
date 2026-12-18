// Yedekleme: tüm veriyi sürümlü JSON'a aktarma, JSON'dan geri yükleme (birleştir / tümünü değiştir)
// ve CSV dışa aktarma. APK'da dosya önbelleğe yazılıp Android paylaş menüsü açılır; tarayıcıda indirilir.
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { db } from '../db/schema';
import { cardId, makeSortKey } from '../db/repo';
import {
  BOX_ORDER,
  DEFAULT_SETTINGS,
  type Box,
  type Card,
  type Deck,
  type Direction,
  type Entry,
  type Folder,
  type MetaRow,
  type ReviewLog,
  type Settings,
} from '../db/types';
import { isNative } from './native';

export const BACKUP_APP = 'kelime-kutusu';
export const BACKUP_VERSION = 1;
/** db.meta anahtarı: son başarılı JSON yedeğin zamanı (ms) */
export const LAST_BACKUP_KEY = 'lastBackupAt';

export type BackupReview = Omit<ReviewLog, 'id'>;

export interface BackupData {
  folders: Folder[];
  decks: Deck[];
  entries: Entry[];
  cards: Card[];
  reviews: BackupReview[];
  settings: Settings | null;
  meta: MetaRow[];
}

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  /** ISO tarih */
  exportedAt: string;
  data: BackupData;
}

export interface ParsedBackup {
  file: BackupFile;
  /** Geçersiz olduğu için atlanan kayıt sayısı */
  skipped: number;
}

export type RestoreMode = 'merge' | 'replace';

export interface RestoreSummary {
  mode: RestoreMode;
  folders: number;
  decksAdded: number;
  decksKept: number;
  entriesAdded: number;
  entriesUpdated: number;
  entriesUnchanged: number;
  cardsWritten: number;
  reviewsAdded: number;
  settingsRestored: boolean;
  skipped: number;
}

/** Kullanıcıya gösterilecek (Türkçe) yedek hatası. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

// ---------------------------------------------------------------- dışa aktarma

/** Veritabanının tamamını yedek nesnesine çevirir. */
export async function buildBackup(now: Date = new Date()): Promise<BackupFile> {
  return db.transaction('r', [db.folders, db.decks, db.entries, db.cards, db.reviews, db.settings, db.meta], async () => {
    const [folders, decks, entries, cards, reviews, settings, meta] = await Promise.all([
      db.folders.toArray(),
      db.decks.toArray(),
      db.entries.toArray(),
      db.cards.toArray(),
      db.reviews.toArray(),
      db.settings.get('app'),
      db.meta.toArray(),
    ]);
    return {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: now.toISOString(),
      data: {
        folders,
        decks,
        entries,
        cards,
        reviews: reviews.map(({ id: _id, ...r }) => r),
        settings: settings ?? null,
        meta: meta.filter((m) => m.key !== LAST_BACKUP_KEY),
      },
    };
  });
}

export function serializeBackup(b: BackupFile): string {
  return JSON.stringify(b);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function dateStamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function backupFileName(d: Date = new Date()): string {
  return `kelime-kutusu-yedek-${dateStamp(d)}.json`;
}

/** Ad, dosya adında kullanılabilir hâle getirilir ("Örnek: Phrasal Verbs" → "Ornek-Phrasal-Verbs"). */
export function safeFileName(s: string): string {
  const out = s
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return out || 'set';
}

export type SaveResult = 'shared' | 'downloaded' | 'cancelled';

/**
 * Metin dosyasını kaydeder. APK: önbelleğe yazar ve paylaş menüsünü açar (Drive, Dosyalar, WhatsApp…).
 * Tarayıcı: dosyayı indirir.
 */
export async function saveTextFile(name: string, content: string, mime: string, title: string): Promise<SaveResult> {
  if (isNative()) {
    const { uri } = await Filesystem.writeFile({ path: name, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try {
      await Share.share({ title, files: [uri], dialogTitle: title });
      return 'shared';
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/cancel/i.test(msg)) return 'cancelled';
      throw e;
    }
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'downloaded';
}

export interface ExportResult {
  result: SaveResult;
  decks: number;
  entries: number;
}

/** Tam yedeği oluşturur, kaydeder/paylaşır ve başarılıysa son yedek tarihini işaretler. */
export async function exportBackup(): Promise<ExportResult> {
  const now = new Date();
  const b = await buildBackup(now);
  const result = await saveTextFile(backupFileName(now), serializeBackup(b), 'application/json', 'Kelime Kutusu yedeği');
  if (result !== 'cancelled') await db.meta.put({ key: LAST_BACKUP_KEY, value: now.getTime() });
  return { result, decks: b.data.decks.length, entries: b.data.entries.length };
}

export async function getLastBackupAt(): Promise<number | null> {
  const row = await db.meta.get(LAST_BACKUP_KEY);
  return typeof row?.value === 'number' ? row.value : null;
}

// ---------------------------------------------------------------- CSV

function csvField(v: string | undefined): string {
  const s = v ?? '';
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface CsvRow {
  deck?: string;
  en: string;
  tr: string;
  example?: string;
  note?: string;
}

/** UTF-8 BOM'lu CSV (Excel/E-Tablolar Türkçe harfleri doğru açsın diye). */
export function rowsToCsv(rows: CsvRow[], withDeck: boolean): string {
  const head = withDeck ? ['Set', 'İngilizce', 'Türkçe', 'Örnek cümle', 'Not'] : ['İngilizce', 'Türkçe', 'Örnek cümle', 'Not'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const cols = [r.en, r.tr, r.example, r.note];
    if (withDeck) cols.unshift(r.deck);
    lines.push(cols.map(csvField).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** Bir setin veya (deckId verilmezse) tüm setlerin CSV metni. */
export async function buildCsv(deckId?: string): Promise<{ csv: string; rows: number; name: string }> {
  const decks = deckId ? [await db.decks.get(deckId)].filter((d): d is Deck => !!d) : await db.decks.orderBy('createdAt').toArray();
  const rows: CsvRow[] = [];
  for (const d of decks) {
    const entries = await db.entries.where('[deckId+order]').between([d.id, -Infinity], [d.id, Infinity]).toArray();
    for (const e of entries) rows.push({ deck: d.name, en: e.en, tr: e.tr, example: e.example, note: e.note });
  }
  const stamp = dateStamp(new Date());
  const name = deckId && decks[0] ? `${safeFileName(decks[0].name)}-${stamp}.csv` : `kelime-kutusu-tum-setler-${stamp}.csv`;
  return { csv: rowsToCsv(rows, !deckId), rows: rows.length, name };
}

export async function exportCsv(deckId?: string): Promise<{ result: SaveResult; rows: number }> {
  const { csv, rows, name } = await buildCsv(deckId);
  const result = await saveTextFile(name, csv, 'text/csv', deckId ? 'Set (CSV)' : 'Tüm setler (CSV)');
  return { result, rows };
}

// ---------------------------------------------------------------- içe aktarma: doğrulama

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const nonEmpty = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
const numOr = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isBox = (v: unknown): v is Box => typeof v === 'string' && (BOX_ORDER as string[]).includes(v);
const isDir = (v: unknown): v is Direction => v === 'en-tr' || v === 'tr-en';
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function cleanSettings(v: unknown): Settings | null {
  if (!isObj(v)) return null;
  const out: Settings = { ...DEFAULT_SETTINGS, intervals: { ...DEFAULT_SETTINGS.intervals } };
  const target = out as unknown as Obj;
  for (const [k, def] of Object.entries(DEFAULT_SETTINGS)) {
    if (k === 'key' || k === 'intervals') continue;
    const val = v[k];
    if (val === undefined) continue;
    const nullable = k === 'maxReviewsPerDay' || k === 'learnedRecheckDays';
    if (typeof val === typeof def || (nullable && (val === null || typeof val === 'number'))) target[k] = val;
  }
  if (isObj(v.intervals)) {
    for (const k of ['day', 'week', 'month'] as const) {
      const n = v.intervals[k];
      if (typeof n === 'number' && n > 0) out.intervals[k] = n;
    }
  }
  return out;
}

/**
 * Yedek dosyasının metnini okur ve doğrular. Biçim tamamen yanlışsa BackupError atar;
 * tek tek bozuk kayıtları atlar (skipped).
 */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new BackupError('Dosya okunamadı: geçerli bir yedek (JSON) dosyası değil.');
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP) throw new BackupError('Bu dosya bir Kelime Kutusu yedeği değil.');
  if (typeof raw.version !== 'number') throw new BackupError('Yedek dosyasının sürüm bilgisi eksik.');
  if (raw.version > BACKUP_VERSION) {
    throw new BackupError('Bu yedek uygulamanın daha yeni bir sürümüyle alınmış. Uygulamayı güncelleyip tekrar dene.');
  }
  const data = raw.data;
  if (!isObj(data) || !Array.isArray(data.decks) || !Array.isArray(data.entries)) {
    throw new BackupError('Yedek dosyası eksik veya bozuk (setler/kelimeler bulunamadı).');
  }

  let skipped = 0;
  const now = Date.now();

  const folders: Folder[] = [];
  const folderIds = new Set<string>();
  for (const f of arr(data.folders)) {
    const id = isObj(f) ? nonEmpty(f.id) : undefined;
    const name = isObj(f) ? str(f.name) : undefined;
    if (!isObj(f) || !id || name === undefined || folderIds.has(id)) {
      skipped++;
      continue;
    }
    folderIds.add(id);
    folders.push({ id, name, createdAt: numOr(f.createdAt, now) });
  }

  const decks: Deck[] = [];
  const deckById = new Map<string, Deck>();
  for (const d of data.decks) {
    const id = isObj(d) ? nonEmpty(d.id) : undefined;
    const name = isObj(d) ? str(d.name) : undefined;
    if (!isObj(d) || !id || name === undefined || deckById.has(id)) {
      skipped++;
      continue;
    }
    const createdAt = numOr(d.createdAt, now);
    const deck: Deck = {
      id,
      name: name.trim() || 'Adsız set',
      description: str(d.description) || undefined,
      folderId: str(d.folderId) ?? null,
      inDaily: typeof d.inDaily === 'boolean' ? d.inDaily : true,
      createdAt,
      updatedAt: numOr(d.updatedAt, createdAt),
    };
    deckById.set(id, deck);
    decks.push(deck);
  }

  const entries: Entry[] = [];
  const entryById = new Map<string, Entry>();
  data.entries.forEach((e, i) => {
    const id = isObj(e) ? nonEmpty(e.id) : undefined;
    const deckId = isObj(e) ? str(e.deckId) : undefined;
    const en = isObj(e) ? nonEmpty(e.en) : undefined;
    const tr = isObj(e) ? nonEmpty(e.tr) : undefined;
    if (!isObj(e) || !id || !deckId || !deckById.has(deckId) || !en || !tr || entryById.has(id)) {
      skipped++;
      return;
    }
    const createdAt = numOr(e.createdAt, now);
    const entry: Entry = {
      id,
      deckId,
      en,
      tr,
      example: nonEmpty(e.example),
      note: nonEmpty(e.note),
      starred: e.starred === true,
      order: numOr(e.order, i),
      createdAt,
      updatedAt: numOr(e.updatedAt, createdAt),
    };
    entryById.set(id, entry);
    entries.push(entry);
  });

  const cards: Card[] = [];
  const cardIds = new Set<string>();
  for (const c of arr(data.cards)) {
    const entry = isObj(c) ? entryById.get(str(c.entryId) ?? '') : undefined;
    if (!isObj(c) || !entry || !isDir(c.dir) || !isBox(c.box)) {
      skipped++;
      continue;
    }
    const id = cardId(entry.id, c.dir);
    if (cardIds.has(id)) {
      skipped++;
      continue;
    }
    cardIds.add(id);
    const deck = deckById.get(entry.deckId)!;
    const box = c.box;
    cards.push({
      id,
      entryId: entry.id,
      deckId: entry.deckId,
      dir: c.dir,
      box,
      due: box === 'new' ? null : numOrNull(c.due),
      introducedDay: numOrNull(c.introducedDay),
      lastReviewedDay: numOrNull(c.lastReviewedDay),
      reviews: numOr(c.reviews, 0),
      lapses: numOr(c.lapses, 0),
      suspended: c.suspended === true,
      sortKey: numOr(c.sortKey, makeSortKey(deck.createdAt, entry.order, c.dir)),
    });
  }

  const reviews: BackupReview[] = [];
  for (const r of arr(data.reviews)) {
    if (
      !isObj(r) ||
      !nonEmpty(r.cardId) ||
      !nonEmpty(r.entryId) ||
      !nonEmpty(r.deckId) ||
      typeof r.ts !== 'number' ||
      typeof r.day !== 'number' ||
      (r.kind !== 'learn' && r.kind !== 'review') ||
      (r.result !== 'correct' && r.result !== 'wrong') ||
      !isBox(r.fromBox) ||
      !isBox(r.toBox)
    ) {
      skipped++;
      continue;
    }
    reviews.push({
      cardId: r.cardId as string,
      entryId: r.entryId as string,
      deckId: r.deckId as string,
      ts: r.ts,
      day: r.day,
      kind: r.kind,
      result: r.result,
      fromBox: r.fromBox,
      toBox: r.toBox,
    });
  }

  const meta: MetaRow[] = [];
  for (const m of arr(data.meta)) {
    const key = isObj(m) ? nonEmpty(m.key) : undefined;
    if (!isObj(m) || !key) {
      skipped++;
      continue;
    }
    if (key !== LAST_BACKUP_KEY) meta.push({ key, value: m.value });
  }

  return {
    file: {
      app: BACKUP_APP,
      version: raw.version,
      exportedAt: str(raw.exportedAt) ?? '',
      data: { folders, decks, entries, cards, reviews, settings: cleanSettings(data.settings), meta },
    },
    skipped,
  };
}

// ---------------------------------------------------------------- içe aktarma: geri yükleme

function dirActive(dir: Direction, s: Settings): boolean {
  return s.directions === 'both' || s.directions === dir;
}

function freshCard(entry: Entry, deck: Deck, dir: Direction): Card {
  return {
    id: cardId(entry.id, dir),
    entryId: entry.id,
    deckId: entry.deckId,
    dir,
    box: 'new',
    due: null,
    introducedDay: null,
    lastReviewedDay: null,
    reviews: 0,
    lapses: 0,
    suspended: false,
    sortKey: makeSortKey(deck.createdAt, entry.order, dir),
  };
}

/** Yedekteki her kaydın iki yön kartı olduğundan emin olur; eksik olanları "yeni" olarak üretir. */
function completeCards(data: BackupData): Card[] {
  const byId = new Map(data.cards.map((c) => [c.id, c]));
  const deckById = new Map(data.decks.map((d) => [d.id, d]));
  const out = [...data.cards];
  for (const e of data.entries) {
    for (const dir of ['en-tr', 'tr-en'] as const) {
      if (!byId.has(cardId(e.id, dir))) out.push(freshCard(e, deckById.get(e.deckId)!, dir));
    }
  }
  return out;
}

/** İlerleme karşılaştırması: daha yakın zamanda çalışılan (eşitse daha çok tekrarlanan) kart kazanır. */
function cardProgress(c: Card): [number, number] {
  return [c.lastReviewedDay ?? -1, c.reviews ?? 0];
}

function backupWins(local: Card, incoming: Card): boolean {
  const [a1, a2] = cardProgress(local);
  const [b1, b2] = cardProgress(incoming);
  return b1 > a1 || (b1 === a1 && b2 > a2);
}

const reviewKey = (r: BackupReview) => `${r.cardId}|${r.ts}|${r.result}`;

/**
 * Yedeği geri yükler; hepsi tek bir Dexie işleminde (yarıda kalırsa hiçbir şey değişmez).
 * - merge: mevcut veriler korunur; yedekteki olmayan klasör/setler eklenir; kelimeler id ile
 *   eklenir/güncellenir (daha yeni olan kazanır); kart ilerlemesi daha ileride olan kazanır;
 *   cevap kayıtları mükerrer olmadan eklenir; ayarlar değişmez.
 * - replace: her şey silinir, yedek aynen yüklenir (ayarlar dahil).
 */
export async function restoreBackup(parsed: ParsedBackup, mode: RestoreMode): Promise<RestoreSummary> {
  const { data } = parsed.file;
  const tables = [db.folders, db.decks, db.entries, db.cards, db.reviews, db.settings, db.sessions, db.meta];
  return db.transaction('rw', tables, async () => {
    const summary: RestoreSummary = {
      mode,
      folders: 0,
      decksAdded: 0,
      decksKept: 0,
      entriesAdded: 0,
      entriesUpdated: 0,
      entriesUnchanged: 0,
      cardsWritten: 0,
      reviewsAdded: 0,
      settingsRestored: false,
      skipped: parsed.skipped,
    };
    const allCards = completeCards(data);

    if (mode === 'replace') {
      await Promise.all([
        db.folders.clear(),
        db.decks.clear(),
        db.entries.clear(),
        db.cards.clear(),
        db.reviews.clear(),
        db.sessions.clear(),
        db.meta.where('key').notEqual(LAST_BACKUP_KEY).delete(),
      ]);
      let settings = (await db.settings.get('app')) ?? DEFAULT_SETTINGS;
      if (data.settings) {
        settings = { ...data.settings, key: 'app' };
        await db.settings.put(settings);
        summary.settingsRestored = true;
      }
      const folderIds = new Set(data.folders.map((f) => f.id));
      await db.folders.bulkAdd(data.folders);
      await db.decks.bulkAdd(data.decks.map((d) => (d.folderId && !folderIds.has(d.folderId) ? { ...d, folderId: null } : d)));
      await db.entries.bulkAdd(data.entries);
      await db.cards.bulkAdd(allCards.map((c) => ({ ...c, suspended: !dirActive(c.dir, settings) })));
      await db.reviews.bulkAdd(data.reviews.map((r) => ({ ...r })));
      if (data.meta.length) await db.meta.bulkPut(data.meta);
      summary.folders = data.folders.length;
      summary.decksAdded = data.decks.length;
      summary.entriesAdded = data.entries.length;
      summary.cardsWritten = allCards.length;
      summary.reviewsAdded = data.reviews.length;
      return summary;
    }

    // ----- merge
    const settings: Settings = { ...DEFAULT_SETTINGS, ...((await db.settings.get('app')) ?? {}) };

    const localFolderIds = new Set((await db.folders.toCollection().primaryKeys()) as string[]);
    const newFolders = data.folders.filter((f) => !localFolderIds.has(f.id));
    await db.folders.bulkAdd(newFolders);
    summary.folders = newFolders.length;
    const knownFolders = new Set([...localFolderIds, ...newFolders.map((f) => f.id)]);

    const localDeckIds = new Set((await db.decks.toCollection().primaryKeys()) as string[]);
    const newDecks = data.decks
      .filter((d) => !localDeckIds.has(d.id))
      .map((d) => (d.folderId && !knownFolders.has(d.folderId) ? { ...d, folderId: null } : d));
    await db.decks.bulkAdd(newDecks);
    summary.decksAdded = newDecks.length;
    summary.decksKept = data.decks.length - newDecks.length;

    const localEntries = new Map((await db.entries.toArray()).map((e) => [e.id, e]));
    const entryPuts: Entry[] = [];
    for (const e of data.entries) {
      const local = localEntries.get(e.id);
      if (!local) {
        entryPuts.push(e);
        summary.entriesAdded++;
      } else if (e.updatedAt > local.updatedAt) {
        entryPuts.push({ ...e, deckId: local.deckId });
        summary.entriesUpdated++;
      } else {
        summary.entriesUnchanged++;
      }
    }
    await db.entries.bulkPut(entryPuts);

    const localCards = new Map((await db.cards.where('entryId').anyOf(data.entries.map((e) => e.id)).toArray()).map((c) => [c.id, c]));
    const cardPuts: Card[] = [];
    for (const c of allCards) {
      const local = localCards.get(c.id);
      const deckId = localEntries.get(c.entryId)?.deckId ?? c.deckId;
      if (!local || backupWins(local, c)) cardPuts.push({ ...c, deckId, suspended: !dirActive(c.dir, settings) });
    }
    await db.cards.bulkPut(cardPuts);
    summary.cardsWritten = cardPuts.length;

    const seen = new Set((await db.reviews.toArray()).map(reviewKey));
    const newReviews: BackupReview[] = [];
    for (const r of data.reviews) {
      const k = reviewKey(r);
      if (seen.has(k)) continue;
      seen.add(k);
      newReviews.push({ ...r });
    }
    await db.reviews.bulkAdd(newReviews);
    summary.reviewsAdded = newReviews.length;

    const localMeta = new Set((await db.meta.toCollection().primaryKeys()) as string[]);
    await db.meta.bulkAdd(data.meta.filter((m) => !localMeta.has(m.key)));
    return summary;
  });
}

/** Yedek dosyasının içeriğinin kısa özeti (onay ekranı için). */
export function describeBackup(f: BackupFile): { folders: number; decks: number; entries: number; reviews: number; exportedAt: Date | null } {
  const t = f.exportedAt ? new Date(f.exportedAt) : null;
  return {
    folders: f.data.folders.length,
    decks: f.data.decks.length,
    entries: f.data.entries.length,
    reviews: f.data.reviews.length,
    exportedAt: t && !Number.isNaN(t.getTime()) ? t : null,
  };
}
