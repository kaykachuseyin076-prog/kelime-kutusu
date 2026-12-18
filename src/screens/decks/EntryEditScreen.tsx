// Kelime ekle / düzenle: İngilizce, Türkçe (⇄ yer değiştir), örnek cümle, not; kartların kutu durumu.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, EmptyState, IconButton, Screen } from '../../ui/components';
import { Icon } from '../../ui/Icon';
import { useUI } from '../../ui/toast';
import { db } from '../../db/schema';
import { addEntries, deleteEntry, getEntries, updateEntry } from '../../db/repo';
import { useSettings } from '../../db/hooks';
import { BOX_LABELS, type Card, type Entry } from '../../db/types';
import { speak } from '../../platform/tts';
import { canGoBack, fold, formatDue, localToday, num } from './libUtils';
import '../screens.css';

export default function EntryEditScreen() {
  const { deckId = '', entryId } = useParams();
  const isNew = !entryId;
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const settings = useSettings();

  const deck = useLiveQuery(async () => (await db.decks.get(deckId)) ?? null, [deckId]);
  const deckEntries = useLiveQuery(() => getEntries(deckId), [deckId]);
  const cards = useLiveQuery(async () => (entryId ? db.cards.where('entryId').equals(entryId).toArray() : []), [entryId]);

  const [entry, setEntry] = useState<Entry | null | undefined>(isNew ? null : undefined);
  const [en, setEn] = useState('');
  const [tr, setTr] = useState('');
  const [example, setExample] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [addedCount, setAddedCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const enRef = useRef<HTMLInputElement>(null);
  const trRef = useRef<HTMLInputElement>(null);

  // Düzenlemede kaydı bir kez yükle (canlı izleme formu ezmesin).
  useEffect(() => {
    if (!entryId) return;
    let alive = true;
    db.entries.get(entryId).then((e) => {
      if (!alive) return;
      setEntry(e ?? null);
      if (e) {
        setEn(e.en);
        setTr(e.tr);
        setExample(e.example ?? '');
        setNote(e.note ?? '');
      }
    });
    return () => {
      alive = false;
    };
  }, [entryId]);

  const duplicate = useMemo(() => {
    const k = fold(en);
    if (!k || !deckEntries) return null;
    return deckEntries.find((e) => e.id !== entryId && fold(e.en) === k) ?? null;
  }, [en, deckEntries, entryId]);

  const goBack = () => (canGoBack() ? nav(-1) : nav(`/deck/${deckId}`, { replace: true }));

  if (!isNew && entry === null) {
    return (
      <Screen title="Kelime" back={canGoBack() ? true : `/deck/${deckId}`}>
        <EmptyState icon="cards" title="Kelime bulunamadı">
          <p className="muted small">Bu kelime silinmiş olabilir.</p>
        </EmptyState>
      </Screen>
    );
  }

  const valid = en.trim() !== '' && tr.trim() !== '';

  const save = async (andNew: boolean) => {
    setTried(true);
    if (!valid || saving) {
      if (!en.trim()) enRef.current?.focus();
      else if (!tr.trim()) trRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        await addEntries(deckId, [{ en, tr, example, note }]);
        if (andNew) {
          setEn('');
          setTr('');
          setExample('');
          setNote('');
          setTried(false);
          setAddedCount((n) => n + 1);
          toast(`Eklendi: ${en.trim()}`);
          enRef.current?.focus();
          return;
        }
        toast('Kelime eklendi');
      } else {
        await updateEntry(entryId!, {
          en: en.trim(),
          tr: tr.trim(),
          example: example.trim() || undefined,
          note: note.trim() || undefined,
        });
        toast('Kaydedildi');
      }
      goBack();
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'Kelime silinsin mi?',
      message: `“${en} — ${tr}” ve ilerlemesi silinecek.`,
      okText: 'Sil',
      danger: true,
    });
    if (!ok) return;
    await deleteEntry(entryId!);
    toast('Kelime silindi');
    goBack();
  };

  const swap = () => {
    setEn(tr);
    setTr(en);
  };

  const onEnKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      trRef.current?.focus();
    }
  };
  const onTrKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      save(isNew);
    }
  };

  const title = isNew ? 'Kelime ekle' : 'Kelimeyi düzenle';
  const today = localToday(settings.dayStartHour);

  return (
    <Screen
      title={title}
      back={canGoBack() ? true : `/deck/${deckId}`}
      actions={!isNew ? <IconButton icon="trash" label="Kelimeyi sil" onClick={remove} data-testid="delete-word" /> : undefined}
      footer={
        isNew ? (
          <div className="lib-footer-2">
            <Button variant="secondary" onClick={() => save(false)} disabled={saving} data-testid="save-word">Kaydet</Button>
            <Button onClick={() => save(true)} disabled={saving} data-testid="save-new-word">Kaydet ve yeni ekle</Button>
          </div>
        ) : (
          <Button block onClick={() => save(false)} disabled={saving} data-testid="save-word">Kaydet</Button>
        )
      }
    >
      {deck && <p className="tiny faint lib-entry-deck"><Icon name="cards" /> {deck.name}{isNew && addedCount ? ` · bu oturumda ${num(addedCount)} kelime eklendi` : ''}</p>}

      {(isNew || entry) && (
        <>
          <div className="field">
            <label className="label" htmlFor="entry-en">İngilizce</label>
            <div className="lib-input-row">
              <input
                id="entry-en"
                ref={enRef}
                className={`input ${tried && !en.trim() ? 'lib-invalid' : ''}`}
                value={en}
                onChange={(e) => setEn(e.target.value)}
                onKeyDown={onEnKey}
                placeholder="ör. give up"
                lang="en"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                enterKeyHint="next"
                autoFocus={isNew}
                data-testid="entry-en"
              />
              <IconButton icon="speaker" label="Seslendir" onClick={() => speak(en, 'en', settings.speechRate)} disabled={!en.trim()} />
            </div>
            {duplicate && (
              <div className="lib-warn tiny">
                Bu kelime sette zaten var: “{duplicate.en} — {duplicate.tr}”
              </div>
            )}
          </div>

          <div className="lib-swap-wrap">
            <button type="button" className="lib-swap" onClick={swap} aria-label="İngilizce ve Türkçeyi yer değiştir" data-testid="swap">
              <Icon name="swap" /> Yer değiştir
            </button>
          </div>

          <div className="field">
            <label className="label" htmlFor="entry-tr">Türkçe</label>
            <input
              id="entry-tr"
              ref={trRef}
              className={`input ${tried && !tr.trim() ? 'lib-invalid' : ''}`}
              value={tr}
              onChange={(e) => setTr(e.target.value)}
              onKeyDown={onTrKey}
              placeholder="ör. vazgeçmek, bırakmak"
              lang="tr"
              autoCapitalize="off"
              autoComplete="off"
              enterKeyHint={isNew ? 'send' : 'done'}
              data-testid="entry-tr"
            />
            <div className="tiny faint lib-field-help">Birden çok anlamı virgülle ayırabilirsin.</div>
          </div>

          <div className="field">
            <label className="label" htmlFor="entry-ex">Örnek cümle <span className="faint">(isteğe bağlı)</span></label>
            <textarea
              id="entry-ex"
              className="textarea lib-textarea-sm"
              value={example}
              onChange={(e) => setExample(e.target.value)}
              placeholder="ör. She gave up smoking last year."
              lang="en"
              autoCapitalize="sentences"
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="entry-note">Not <span className="faint">(isteğe bağlı)</span></label>
            <textarea
              id="entry-note"
              className="textarea lib-textarea-sm"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ör. resmi dilde kullanılır"
            />
          </div>

          {tried && !valid && <p className="lib-error small">İngilizce ve Türkçe alanları boş olamaz.</p>}

          {!isNew && cards && cards.length > 0 && (
            <>
              <div className="section-title">Kartların durumu</div>
              <div className="card lib-cardinfo">
                {(['en-tr', 'tr-en'] as const).map((d) => {
                  const c = cards.find((x) => x.dir === d);
                  return c ? <CardStatus key={d} card={c} today={today} /> : null;
                })}
                <p className="tiny faint lib-cardinfo-note">Kutular yalnızca Bugün ekranındaki çalışmalarla değişir.</p>
              </div>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

function CardStatus({ card, today }: { card: Card; today: number }) {
  const dirLabel = card.dir === 'en-tr' ? 'İngilizce → Türkçe' : 'Türkçe → İngilizce';
  let when: string;
  if (card.suspended) when = 'Askıda (ayarlarda bu yön kapalı)';
  else if (card.box === 'new') when = 'Henüz çalışılmadı';
  else if (card.due == null) when = 'Tekrar planlanmadı';
  else when = `Sonraki tekrar: ${formatDue(card.due, today)}`;
  return (
    <div className="lib-cardinfo-row" data-testid={`card-${card.dir}`}>
      <span className={`box-dot box-${card.box}`} />
      <div className="grow">
        <div className="small bold">{dirLabel}</div>
        <div className="tiny muted">{when}</div>
      </div>
      <div className="lib-cardinfo-box">
        <span className="chip">{BOX_LABELS[card.box]}</span>
        {card.reviews > 0 && (
          <span className="tiny faint">{num(card.reviews)} tekrar{card.lapses ? ` · ${num(card.lapses)} hata` : ''}</span>
        )}
      </div>
    </div>
  );
}
