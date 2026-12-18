// Set sayfası: istatistik şeridi, günlük çalışmaya dahil anahtarı, çalışma modları ve kelime listesi.
// 600+ kelimede akıcı kalması için: kartlar set başına tek sorguyla yüklenir, satırlar memo'lu,
// olaylar liste kabında toplanır (delegation), liste parça parça çizilir ve content-visibility kullanılır.
import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, EmptyState, IconButton, Screen, Segmented, Sheet, Toggle } from '../../ui/components';
import { Icon, type IconName } from '../../ui/Icon';
import { useUI } from '../../ui/toast';
import { db } from '../../db/schema';
import { deleteEntry, getEntries, resetEntryProgress, toggleStar, updateDeck } from '../../db/repo';
import { useSettings } from '../../db/hooks';
import { BOX_LABELS, type Box, type Entry } from '../../db/types';
import { speak } from '../../platform/tts';
import { ActionList, BoxBar, BoxLegend } from './LibParts';
import { canGoBack, emptySummary, fold, localToday, num, summarizeCards } from './libUtils';

type StudyDir = 'en-tr' | 'tr-en' | 'mixed';
type SortMode = 'order' | 'az' | 'mistakes';

const DIR_KEY = 'kk.study.dir';
const PAGE = 60;

const MODES: { mode: string; icon: IconName; title: string; desc: string; wide?: boolean }[] = [
  { mode: 'flashcards', icon: 'cards', title: 'Kartlar', desc: 'Çevir, kaydır, ezberle', wide: true },
  { mode: 'learn', icon: 'learn', title: 'Öğren', desc: 'Şıklı, sonra yazarak' },
  { mode: 'write', icon: 'write', title: 'Yaz', desc: 'Cevabı kendin yaz' },
  { mode: 'test', icon: 'test', title: 'Test', desc: 'Kendini sına' },
  { mode: 'match', icon: 'match', title: 'Eşleştir', desc: 'Süreye karşı eşle' },
];

function readDir(): StudyDir {
  try {
    const v = localStorage.getItem(DIR_KEY);
    return v === 'en-tr' || v === 'tr-en' || v === 'mixed' ? v : 'en-tr';
  } catch {
    return 'en-tr';
  }
}

interface CardInfo {
  enTr: Box;
  trEn: Box;
  lapses: number;
}

export default function DeckScreen() {
  const { deckId = '' } = useParams();
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const settings = useSettings();

  const deck = useLiveQuery(async () => (await db.decks.get(deckId)) ?? null, [deckId]);
  const entries = useLiveQuery(() => getEntries(deckId), [deckId]);
  const cards = useLiveQuery(() => db.cards.where('deckId').equals(deckId).toArray(), [deckId]);

  const [dir, setDirState] = useState<StudyDir>(readDir);
  const [starredOnly, setStarredOnly] = useState(false);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortMode>('order');
  const [menuEntry, setMenuEntry] = useState<Entry | null>(null);

  const misses = useLiveQuery(async () => {
    if (sort !== 'mistakes') return null;
    const m = new Map<string, number>();
    await db.reviews.where('deckId').equals(deckId).each((r) => {
      if (r.result === 'wrong') m.set(r.entryId, (m.get(r.entryId) ?? 0) + 1);
    });
    return m;
  }, [deckId, sort]);

  const today = localToday(settings.dayStartHour);
  const summary = useMemo(() => summarizeCards(cards ?? [], today).get(deckId) ?? emptySummary(), [cards, today, deckId]);

  const info = useMemo(() => {
    const m = new Map<string, CardInfo>();
    for (const c of cards ?? []) {
      let i = m.get(c.entryId);
      if (!i) {
        i = { enTr: 'new', trEn: 'new', lapses: 0 };
        m.set(c.entryId, i);
      }
      if (c.dir === 'en-tr') i.enTr = c.box;
      else i.trEn = c.box;
      i.lapses += c.lapses ?? 0;
    }
    return m;
  }, [cards]);

  const missOf = useCallback(
    (id: string) => Math.max(misses?.get(id) ?? 0, info.get(id)?.lapses ?? 0),
    [misses, info],
  );

  // Arama için katlanmış metinler bir kez hesaplanır.
  const folded = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of entries ?? []) m.set(e.id, fold(`${e.en}\u0001${e.tr}\u0001${e.example ?? ''}`));
    return m;
  }, [entries]);

  const shown = useMemo(() => {
    let list = entries ?? [];
    const query = fold(q);
    if (query) list = list.filter((e) => folded.get(e.id)!.includes(query));
    if (sort === 'az') list = [...list].sort((a, b) => a.en.localeCompare(b.en, 'en', { sensitivity: 'base' }));
    else if (sort === 'mistakes') list = [...list].sort((a, b) => missOf(b.id) - missOf(a.id) || a.order - b.order);
    return list;
  }, [entries, folded, q, sort, missOf]);

  const starredCount = useMemo(() => (entries ?? []).filter((e) => e.starred).length, [entries]);
  useEffect(() => {
    if (starredOnly && entries && starredCount === 0) setStarredOnly(false);
  }, [starredOnly, starredCount, entries]);

  const setDir = (d: StudyDir) => {
    setDirState(d);
    try {
      localStorage.setItem(DIR_KEY, d);
    } catch {
      /* yok say */
    }
  };

  const study = (mode: string) => {
    const qs = new URLSearchParams({ dir });
    if (starredOnly) qs.set('starred', '1');
    nav(`/deck/${deckId}/study/${mode}?${qs.toString()}`);
  };

  const onRowAction = useCallback(
    (id: string, act: string) => {
      const e = entries?.find((x) => x.id === id);
      if (!e) return;
      if (act === 'speak') speak(e.en, 'en', settings.speechRate);
      else if (act === 'star') toggleStar(e.id);
      else if (act === 'more') setMenuEntry(e);
      else if (act === 'open') nav(`/deck/${deckId}/entry/${e.id}`);
    },
    [entries, settings.speechRate, nav, deckId],
  );

  const back = canGoBack() ? true : deck?.folderId ? `/folder/${deck.folderId}` : '/decks';

  if (deck === null) {
    return (
      <Screen title="Set" back={canGoBack() ? true : '/decks'}>
        <EmptyState icon="decks" title="Set bulunamadı">
          <p className="muted small">Bu set silinmiş olabilir.</p>
          <Button onClick={() => nav('/decks', { replace: true })}>Setlere dön</Button>
        </EmptyState>
      </Screen>
    );
  }

  const words = entries?.length ?? 0;
  const ready = deck !== undefined && entries !== undefined;

  return (
    <Screen
      title={deck?.name ?? ''}
      back={back}
      bodyClassName="lib-body"
      actions={<IconButton icon="edit" label="Seti düzenle" onClick={() => nav(`/deck/${deckId}/edit`)} data-testid="edit-deck" />}
    >
      {ready && deck && (
        <>
          {deck.description && <p className="muted small lib-desc">{deck.description}</p>}

          {/* İstatistik şeridi */}
          <div className="card lib-stats" data-testid="deck-stats">
            <div className="lib-stats-head">
              <div>
                <div className="lib-stats-big">{num(words)}</div>
                <div className="lib-stats-cap">kelime · {num(words * 2)} kart</div>
              </div>
              <div className="lib-stats-due">
                {summary.due > 0 ? (
                  <>
                    <div className="lib-stats-big due">{num(summary.due)}</div>
                    <div className="lib-stats-cap">tekrar bekliyor</div>
                  </>
                ) : (
                  <div className="lib-stats-cap ok"><Icon name="check" /> Bugün tekrar yok</div>
                )}
              </div>
            </div>
            <BoxBar boxes={summary.boxes} total={summary.active} tall />
            <BoxLegend boxes={summary.boxes} />
            <div className="lib-daily">
              <div className="grow">
                <div className="lib-daily-title">Bugünkü çalışmaya dahil</div>
                <div className="tiny muted">
                  {deck.inDaily ? 'Yeni kartlar ve tekrarlar Bugün ekranına gelir.' : 'Bu setin kartları Bugün ekranına gelmez.'}
                </div>
              </div>
              <Toggle checked={deck.inDaily} onChange={(v) => updateDeck(deck.id, { inDaily: v })} label="Bugünkü çalışmaya dahil" />
            </div>
          </div>

          {/* Çalışma modları */}
          <div className="section-title">Serbest çalışma</div>
          <div className="lib-study-opts">
            <Segmented<StudyDir>
              value={dir}
              onChange={setDir}
              options={[
                { value: 'en-tr', label: 'EN → TR' },
                { value: 'tr-en', label: 'TR → EN' },
                { value: 'mixed', label: 'Karışık' },
              ]}
            />
            <div
              className={`lib-starred ${starredCount === 0 ? 'disabled' : ''}`}
              onClick={(e) => {
                if (!(e.target as Element).closest('.toggle') && starredCount > 0) setStarredOnly(!starredOnly);
              }}
              data-testid="starred-only"
            >
              <Icon name="star" filled={starredOnly} className="lib-starred-icon" />
              <span className="grow">
                Sadece yıldızlılar
                <span className="tiny muted"> {starredCount ? `(${num(starredCount)})` : '· henüz yıldızlı yok'}</span>
              </span>
              <Toggle checked={starredOnly} onChange={(v) => setStarredOnly(starredCount > 0 && v)} label="Sadece yıldızlılar" />
            </div>
          </div>
          <div className="lib-modes">
            {MODES.map((m) => (
              <button
                key={m.mode}
                type="button"
                className={`lib-mode ${m.wide ? 'wide' : ''} lib-m-${m.mode}`}
                onClick={() => study(m.mode)}
                disabled={words === 0}
                data-testid={`mode-${m.mode}`}
              >
                <span className="lib-mode-icon"><Icon name={m.icon} /></span>
                <span className="lib-mode-text">
                  <span className="lib-mode-title">{m.title}</span>
                  <span className="lib-mode-desc">{m.desc}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="tiny faint lib-modes-note">Serbest çalışma kutuları değiştirmez; günlük tekrarlar Bugün ekranında.</p>

          {/* Kelime listesi */}
          <div className="section-title lib-words-title">
            <span>Kelimeler{words ? ` (${num(words)})` : ''}</span>
          </div>
          <div className="lib-add-row">
            <Button variant="secondary" icon="plus" onClick={() => nav(`/deck/${deckId}/entry/new`)} data-testid="add-word">Kelime ekle</Button>
            <Button variant="secondary" icon="import" onClick={() => nav(`/deck/${deckId}/import`)}>Liste ekle</Button>
          </div>

          {words === 0 ? (
            <EmptyState icon="cards" title="Bu sette henüz kelime yok">
              <p className="muted small">Listeyi toplu yapıştırabilir ya da kelimeleri tek tek ekleyebilirsin.</p>
            </EmptyState>
          ) : (
            <>
              <div className="lib-search">
                <Icon name="search" />
                <input
                  className="input"
                  type="search"
                  placeholder="Kelimelerde ara (İngilizce veya Türkçe)"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  aria-label="Kelimelerde ara"
                />
              </div>
              <div className="lib-sort">
                <Segmented<SortMode>
                  value={sort}
                  onChange={setSort}
                  options={[
                    { value: 'order', label: 'Set sırası' },
                    { value: 'az', label: 'A–Z' },
                    { value: 'mistakes', label: 'En çok yanılınan' },
                  ]}
                />
              </div>
              {shown.length === 0 ? (
                <p className="muted center lib-hint">“{q}” için sonuç yok.</p>
              ) : (
                <WordList
                  key={`${sort}|${q}`}
                  entries={shown}
                  info={info}
                  missOf={sort === 'mistakes' ? missOf : undefined}
                  onAction={onRowAction}
                />
              )}
            </>
          )}
        </>
      )}

      <EntryMenu
        entry={menuEntry}
        onClose={() => setMenuEntry(null)}
        onEdit={(e) => nav(`/deck/${deckId}/entry/${e.id}`)}
        onStar={(e) => toggleStar(e.id)}
        onReset={async (e) => {
          const ok = await confirm({
            title: 'İlerleme sıfırlansın mı?',
            message: `“${e.en}” kelimesinin iki kartı da “Yeni” kutusuna döner ve yeniden tanıştırılır.`,
            okText: 'Sıfırla',
            danger: true,
          });
          if (!ok) return;
          await resetEntryProgress(e.id);
          toast('İlerleme sıfırlandı');
        }}
        onDelete={async (e) => {
          const ok = await confirm({
            title: 'Kelime silinsin mi?',
            message: `“${e.en} — ${e.tr}” ve ilerlemesi silinecek.`,
            okText: 'Sil',
            danger: true,
          });
          if (!ok) return;
          await deleteEntry(e.id);
          toast('Kelime silindi');
        }}
      />
    </Screen>
  );
}

// ------------------------------------------------------------------ kelime listesi

function WordList({
  entries, info, missOf, onAction,
}: {
  entries: Entry[];
  info: Map<string, CardInfo>;
  missOf?: (id: string) => number;
  onAction: (id: string, act: string) => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);

  // Parça parça çizim: liste sonuna yaklaşınca sıradaki parçayı ekle.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || limit >= entries.length) return;
    const root = el.closest('.screen-body');
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((x) => x.isIntersecting)) setLimit((l) => Math.min(entries.length, l + PAGE * 2));
      },
      { root, rootMargin: '900px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [limit, entries.length]);

  const rowOf = (t: EventTarget | null) => (t instanceof Element ? (t.closest('[data-id]') as HTMLElement | null) : null);

  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
  };

  const onPointerDown = (ev: RPointerEvent<HTMLDivElement>) => {
    const row = rowOf(ev.target);
    if (!row || (ev.target as Element).closest('button')) return;
    cancelPress();
    const id = row.dataset.id!;
    const p = { timer: 0, x: ev.clientX, y: ev.clientY, fired: false };
    p.timer = window.setTimeout(() => {
      p.fired = true;
      navigator.vibrate?.(15);
      onAction(id, 'more');
    }, 520);
    press.current = p;
  };

  const onPointerMove = (ev: RPointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (p && !p.fired && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 10) cancelPress();
  };

  const onClick = (ev: RMouseEvent<HTMLDivElement>) => {
    const row = rowOf(ev.target);
    if (!row) return;
    if (press.current?.fired) {
      press.current = null;
      return;
    }
    const btn = (ev.target as Element).closest('button[data-act]') as HTMLElement | null;
    onAction(row.dataset.id!, btn?.dataset.act ?? 'open');
  };

  const onContextMenu = (ev: RMouseEvent<HTMLDivElement>) => {
    const row = rowOf(ev.target);
    if (!row) return;
    ev.preventDefault();
    if (press.current?.fired) return; // uzun basma zaten menüyü açtı
    cancelPress();
    onAction(row.dataset.id!, 'more');
  };

  const visible = entries.length > limit ? entries.slice(0, limit) : entries;

  return (
    <div
      className="lib-words"
      data-testid="word-list"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onPointerLeave={cancelPress}
      onContextMenu={onContextMenu}
    >
      {visible.map((e) => {
        const i = info.get(e.id);
        return <WordRow key={e.id} e={e} b1={i?.enTr ?? 'new'} b2={i?.trEn ?? 'new'} miss={missOf ? missOf(e.id) : -1} />;
      })}
      {entries.length > limit && (
        <div ref={sentinel} className="lib-more-rows tiny faint">
          {num(entries.length - limit)} kelime daha…
        </div>
      )}
    </div>
  );
}

const WordRow = memo(
  function WordRow({ e, b1, b2, miss }: { e: Entry; b1: Box; b2: Box; miss: number }) {
    return (
      <div className="lib-word" data-id={e.id} data-testid="word-row">
        <span className="lib-word-boxes" title={`EN→TR: ${BOX_LABELS[b1]} · TR→EN: ${BOX_LABELS[b2]}`}>
          <span className={`box-dot box-${b1}`} />
          <span className={`box-dot box-${b2}`} />
        </span>
        <div className="lib-word-text">
          <div className="lib-word-en">{e.en}</div>
          <div className="lib-word-tr">{e.tr}</div>
        </div>
        {miss > 0 && <span className="lib-word-miss" title="Yanlış sayısı">{miss}×</span>}
        <button type="button" className="icon-btn lib-mini" data-act="speak" aria-label="Seslendir">
          <Icon name="speaker" />
        </button>
        <button
          type="button"
          className={`icon-btn lib-mini lib-star ${e.starred ? 'active' : ''}`}
          data-act="star"
          aria-label={e.starred ? 'Yıldızı kaldır' : 'Yıldızla'}
          aria-pressed={e.starred}
        >
          <Icon name="star" filled={e.starred} />
        </button>
        <button type="button" className="icon-btn lib-mini" data-act="more" aria-label="Diğer seçenekler">
          <Icon name="more" />
        </button>
      </div>
    );
  },
  (a, b) =>
    a.e.id === b.e.id &&
    a.e.en === b.e.en &&
    a.e.tr === b.e.tr &&
    a.e.starred === b.e.starred &&
    a.b1 === b.b1 &&
    a.b2 === b.b2 &&
    a.miss === b.miss,
);

function EntryMenu({
  entry, onClose, onEdit, onStar, onReset, onDelete,
}: {
  entry: Entry | null;
  onClose: () => void;
  onEdit: (e: Entry) => void;
  onStar: (e: Entry) => void;
  onReset: (e: Entry) => void;
  onDelete: (e: Entry) => void;
}) {
  if (!entry) return null;
  const run = (f: (e: Entry) => void) => () => {
    onClose();
    f(entry);
  };
  return (
    <Sheet open onClose={onClose} title={entry.en}>
      <p className="muted small lib-menu-sub">{entry.tr}</p>
      <ActionList
        items={[
          { icon: 'edit', label: 'Düzenle', onClick: run(onEdit) },
          { icon: 'star', label: entry.starred ? 'Yıldızı kaldır' : 'Yıldızla', onClick: run(onStar) },
          { icon: 'refresh', label: 'İlerlemeyi sıfırla', desc: 'İki kart da “Yeni” kutusuna döner', onClick: run(onReset), testId: 'reset-entry' },
          { icon: 'trash', label: 'Sil', danger: true, onClick: run(onDelete), testId: 'delete-entry' },
        ]}
      />
    </Sheet>
  );
}
