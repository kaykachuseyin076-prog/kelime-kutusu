// İçe aktarma ekranı: listeyi yapıştır / dosya seç → canlı önizleme → düzelt → yeni ya da mevcut sete aktar.
// Rotalar: /import (yeni set) ve /deck/:deckId/import (o sete ekle).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Screen, Segmented, Sheet, Toggle } from '../ui/components';
import { Icon } from '../ui/Icon';
import { useUI } from '../ui/toast';
import { useDeck } from '../db/hooks';
import { addEntries, createDeck, getEntries } from '../db/repo';
// Not: repo.ts'de set listeleme yardımcısı yok; yalnızca okuma için doğrudan Dexie kullanılır.
import { db } from '../db/schema';
import {
  computeStats,
  editRow,
  markDuplicates,
  parseList,
  rowsToEntries,
  SEPARATOR_LABELS,
  SEPARATORS,
  swapRow,
  type ParsedRow,
  type ParseMode,
  type SeparatorId,
} from './parse';
import { readTextFile } from './decode';
import { ImportRow, type RowActions } from './ImportRow';
import './import.css';

interface Override {
  removed?: boolean;
  swap?: boolean;
  edit?: { en: string; tr: string; example: string };
}

type Filter = 'all' | 'check' | 'error';

const PAGE = 60;

const EXAMPLE_TEXT = `give up - vazgeçmek
put off = ertelemek
look after: bakmak, ilgilenmek
dört gözle beklemek - look forward to
get over\tatlatmak, üstesinden gelmek
kalem - pencil`;

/** Satır kimliği: kullanıcı metni düzenlese de düzeltmeler kaybolmasın diye ham satır metni kullanılır. */
const keyOf = (r: ParsedRow) => r.raw;

const isCheck = (r: ParsedRow) => r.status === 'warning' || (!!r.duplicate && r.status !== 'error');

export default function ImportScreen() {
  const { deckId } = useParams<{ deckId?: string }>();
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const routeDeck = useDeck(deckId);
  const decks = useLiveQuery(() => db.decks.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const [text, setText] = useState('');
  const [parsedText, setParsedText] = useState('');
  const [csv, setCsv] = useState(false);
  const [separator, setSeparator] = useState<SeparatorId | 'auto'>('auto');
  const [mode, setMode] = useState<'auto' | ParseMode>('auto');
  const [flipAll, setFlipAll] = useState(false);
  const [overrides, setOverrides] = useState<Map<string, Override>>(() => new Map());
  const [filter, setFilter] = useState<Filter>('all');
  const [visible, setVisible] = useState(PAGE);
  const [editing, setEditing] = useState<string | null>(null);
  const [sepSheet, setSepSheet] = useState(false);
  const [target, setTarget] = useState<'new' | 'existing'>('new');
  const [deckName, setDeckName] = useState('');
  const [existingId, setExistingId] = useState('');
  const [skipDup, setSkipDup] = useState(true);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Hedef set (tekrar kontrolü için mevcut kayıtlar)
  const targetDeckId = deckId ?? (target === 'existing' ? existingId : '');
  const existing = useLiveQuery(async () => (targetDeckId ? getEntries(targetDeckId) : []), [targetDeckId]);
  useEffect(() => {
    if (!existingId && decks.length) setExistingId(decks[0].id);
  }, [decks, existingId]);

  // Yazarken kısa gecikmeyle ayrıştır; büyük yapıştırmalar hemen
  useEffect(() => {
    if (text === parsedText) return;
    const t = window.setTimeout(() => setParsedText(text), 220);
    return () => window.clearTimeout(t);
  }, [text, parsedText]);

  const [parseMs, setParseMs] = useState(0);
  const parsed = useMemo(() => {
    const t0 = performance.now();
    const r = parseList(parsedText, { separator, mode, csv, existing: existing ?? [] });
    return { ...r, ms: Math.round(performance.now() - t0) };
  }, [parsedText, separator, mode, csv, existing]);
  useEffect(() => setParseMs(parsed.ms), [parsed]);

  // Kullanıcı düzeltmeleri uygulanmış satırlar
  const rows = useMemo(() => {
    const out: ParsedRow[] = [];
    for (const r of parsed.rows) {
      const o = overrides.get(keyOf(r));
      if (o?.removed) continue;
      let x = flipAll ? swapRow(r, false) : r;
      if (o?.edit) x = editRow(x, o.edit);
      else if (o?.swap) x = swapRow(x);
      out.push(x);
    }
    return overrides.size || flipAll ? markDuplicates(out, existing ?? []) : out;
  }, [parsed, overrides, flipAll, existing]);

  const stats = useMemo(() => computeStats(rows), [rows]);
  const checkCount = useMemo(() => rows.filter(isCheck).length, [rows]);
  const importRows = useMemo(() => rows.filter((r) => r.status !== 'error' && !(skipDup && r.duplicate)), [rows, skipDup]);
  const shown = useMemo(
    () => rows.filter((r) => (filter === 'all' ? true : filter === 'error' ? r.status === 'error' : isCheck(r))),
    [rows, filter],
  );

  useEffect(() => setVisible(PAGE), [filter, parsedText]);

  // Liste sonuna gelince daha fazla satır göster
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) setVisible((v) => v + PAGE * 2);
      },
      { rootMargin: '600px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown.length, visible]);

  const setOverride = useCallback((row: ParsedRow, f: (o: Override) => Override) => {
    setOverrides((m) => {
      const n = new Map(m);
      n.set(keyOf(row), f(n.get(keyOf(row)) ?? {}));
      return n;
    });
  }, []);

  const actions: RowActions = useMemo(
    () => ({
      onSwap: (row) => {
        setOverride(row, (o) => (o.edit ? { ...o, edit: { ...o.edit, en: o.edit.tr, tr: o.edit.en } } : { ...o, swap: !o.swap }));
      },
      onEdit: (row) => setEditing(row.id),
      onRemove: (row) => {
        setOverride(row, (o) => ({ ...o, removed: true }));
        setEditing(null);
      },
      onSave: (row, patch) => {
        // Kullanıcının yazdığı en/tr olduğu gibi geçerli olur ("tümünü ters çevir"den etkilenmez)
        setOverride(row, () => ({ edit: patch }));
        setEditing(null);
      },
      onCancel: () => setEditing(null),
    }),
    [setOverride],
  );

  const onTextChange = (v: string) => {
    const big = Math.abs(v.length - text.length) > 40;
    setText(v);
    if (big) setParsedText(v);
  };

  const clearAll = () => {
    setText('');
    setParsedText('');
    setOverrides(new Map());
    setFlipAll(false);
    setSeparator('auto');
    setMode('auto');
    setCsv(false);
    setEditing(null);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const d = await readTextFile(file);
      setOverrides(new Map());
      setCsv(/\.csv$/i.test(file.name));
      setText(d.text);
      setParsedText(d.text);
      if (!deckName) setDeckName(file.name.replace(/\.(txt|csv|tsv)$/i, ''));
      if (d.encoding === 'windows-1254') toast('Dosya Türkçe Windows kodlamasıyla okundu');
    } catch {
      toast('Dosya okunamadı');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const pasteFromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) onTextChange(t);
      else toast('Pano boş');
    } catch {
      toast('Metin kutusuna uzun basıp “Yapıştır”ı seç');
    }
  };

  const doImport = async () => {
    const entries = rowsToEntries(importRows);
    if (!entries.length || busy) return;
    if (target === 'existing' && !deckId && !existingId) return;
    if (stats.errors > 0) {
      const ok = await confirm({
        title: `${entries.length} kelime aktarılsın mı?`,
        message: `${stats.errors} hatalı satır aktarılmayacak.`,
        okText: 'Aktar',
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      let id = deckId ?? (target === 'existing' ? existingId : '');
      if (!id) id = (await createDeck(deckName.trim() || 'Yeni set')).id;
      await addEntries(id, entries);
      toast(`${entries.length} kelime eklendi`);
      nav(`/deck/${id}`, { replace: true });
    } catch (e) {
      console.error(e);
      toast('İçe aktarılamadı');
      setBusy(false);
    }
  };

  const hasText = parsedText.trim().length > 0;
  const n = importRows.length;
  const alternating = parsed.mode === 'alternating-lines';
  const sepLabel = parsed.separator ? SEPARATOR_LABELS[parsed.separator] : 'yok';
  const destReady = !!deckId || target === 'new' || !!existingId;

  const summary = [
    `${stats.total} satır`,
    `${stats.ok} hazır`,
    stats.swapped ? `${stats.swapped} yer değiştirildi` : '',
    stats.warnings ? `${stats.warnings} kontrol et` : '',
    stats.errors ? `${stats.errors} hatalı` : '',
    stats.duplicates ? `${stats.duplicates} tekrar` : '',
  ].filter(Boolean);

  return (
    <Screen
      title={deckId ? 'Sete kelime ekle' : 'Liste içe aktar'}
      back
      footer={
        hasText ? (
          <Button block size="lg" icon="import" disabled={!n || busy || !destReady} onClick={doImport} data-testid="import-submit">
            {busy ? 'Aktarılıyor…' : n ? `${n} kelimeyi içe aktar` : 'Aktarılacak kelime yok'}
          </Button>
        ) : undefined
      }
    >
      <div className="imp">
        {/* Hedef */}
        <section className="card imp-dest">
          {deckId ? (
            <div className="row">
              <Icon name="decks" className="imp-dest-icon" />
              <div className="grow">
                <div className="tiny faint">Eklenecek set</div>
                <div className="bold">{routeDeck?.name ?? '…'}</div>
              </div>
            </div>
          ) : (
            <>
              {decks.length > 0 && (
                <Segmented
                  value={target}
                  onChange={setTarget}
                  options={[
                    { value: 'new', label: 'Yeni set' },
                    { value: 'existing', label: 'Var olan sete ekle' },
                  ]}
                />
              )}
              {target === 'new' || !decks.length ? (
                <div className="field imp-field">
                  <label className="label" htmlFor="imp-name">Set adı</label>
                  <input id="imp-name" className="input" placeholder="ör. Phrasal Verbs 1" value={deckName} onChange={(e) => setDeckName(e.target.value)} />
                </div>
              ) : (
                <div className="field imp-field">
                  <label className="label" htmlFor="imp-deck">Set</label>
                  <select id="imp-deck" className="select" value={existingId} onChange={(e) => setExistingId(e.target.value)}>
                    {decks.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}
        </section>

        {/* Metin */}
        <section className="imp-input">
          <label className="label" htmlFor="imp-text">Listeni buraya yapıştır</label>
          <textarea
            id="imp-text"
            className="textarea imp-textarea"
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder={'give up - vazgeçmek\nput off = ertelemek\nkalem - pencil'}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
          <p className="tiny muted imp-hint">
            Her satıra bir kelime ve anlamı. Excel/Sheets kopyası, tire, =, :, ; ve virgül tanınır; Türkçesi önde yazılan satırlar kendiliğinden düzeltilir.
          </p>
          <div className="imp-tools">
            <Button variant="secondary" size="sm" icon="folder" onClick={() => fileRef.current?.click()}>Dosya seç</Button>
            <Button variant="secondary" size="sm" icon="cards" onClick={pasteFromClipboard}>Yapıştır</Button>
            {text ? (
              <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>Temizle</Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => onTextChange(EXAMPLE_TEXT)}>Örnek dene</Button>
            )}
            <input ref={fileRef} type="file" hidden accept=".txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        </section>

        {hasText && (
          <>
            {/* Özet ve biçim */}
            <section className="imp-summary" data-parse-ms={parseMs} data-testid="import-summary">
              <div className="imp-summary-line">
                {summary.map((s, i) => (
                  <span key={i}>{s}</span>
                ))}
              </div>
              {parsed.skipped.length > 0 && <div className="tiny faint">{parsed.skipped.length} başlık/not satırı atlandı</div>}
              <div className="imp-chips">
                <button type="button" className={`chip imp-chip${separator !== 'auto' ? ' is-on' : ''}`} onClick={() => setSepSheet(true)} disabled={alternating}>
                  Ayraç: {alternating ? '—' : sepLabel} <span aria-hidden>▾</span>
                </button>
                <button
                  type="button"
                  className={`chip imp-chip${alternating ? ' is-on' : ''}`}
                  aria-pressed={alternating}
                  onClick={() => setMode(alternating ? 'pairs-per-line' : 'alternating-lines')}
                >
                  {alternating && <Icon name="check" />}
                  Satırlar dönüşümlü
                </button>
                <button type="button" className={`chip imp-chip${flipAll ? ' is-on' : ''}`} aria-pressed={flipAll} onClick={() => setFlipAll((v) => !v)}>
                  <Icon name="swap" /> Tümünü ters çevir
                </button>
              </div>
              {stats.duplicates > 0 && (
                <div className="imp-dup row-between">
                  <span className="small">{stats.duplicates} tekrar eden kelimeyi atla</span>
                  <Toggle checked={skipDup} onChange={setSkipDup} label="Tekrar edenleri atla" />
                </div>
              )}
            </section>

            {/* Önizleme */}
            <section className="imp-preview">
              <Segmented
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: `Tümü ${rows.length}` },
                  { value: 'check', label: `Kontrol et ${checkCount}` },
                  { value: 'error', label: `Hatalı ${stats.errors}` },
                ]}
              />
              <div className="imp-head" aria-hidden>
                <span>İngilizce</span>
                <span />
                <span>Türkçe</span>
                <span />
              </div>
              <div className="imp-list" data-testid="import-list">
                {shown.slice(0, visible).map((r) => (
                  <ImportRow key={r.id} row={r} editing={editing === r.id} actions={actions} />
                ))}
                {!shown.length && <div className="imp-empty muted small">{filter === 'all' ? 'Satır bulunamadı.' : 'Bu grupta satır yok.'}</div>}
              </div>
              {shown.length > visible && (
                <div ref={sentinel} className="center">
                  <Button variant="ghost" size="sm" onClick={() => setVisible((v) => v + PAGE * 2)}>
                    Daha fazla göster ({shown.length - visible})
                  </Button>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <Sheet open={sepSheet} onClose={() => setSepSheet(false)} title="Ayraç">
        <div className="imp-sep-list">
          <button
            type="button"
            className={`imp-sep${separator === 'auto' ? ' is-on' : ''}`}
            onClick={() => {
              setSeparator('auto');
              setSepSheet(false);
            }}
          >
            <span className="bold">Otomatik</span>
            <span className="tiny muted">En tutarlı olan seçilir</span>
          </button>
          {SEPARATORS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`imp-sep${separator === s.id ? ' is-on' : ''}`}
              onClick={() => {
                setSeparator(s.id);
                setMode('pairs-per-line');
                setSepSheet(false);
              }}
            >
              <span className="bold">{s.label}</span>
              <code className="tiny muted">{s.sample}</code>
            </button>
          ))}
        </div>
      </Sheet>
    </Screen>
  );
}
