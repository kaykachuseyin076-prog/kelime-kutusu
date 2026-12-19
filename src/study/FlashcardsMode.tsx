// Kartlar (Quizlet tarzı): dokun = çevir, sağa kaydır = Biliyorum, sola = Bilmiyorum, geri al, karıştır.
// Leitner kutularını DEĞİŞTİRMEZ. Klavye: Boşluk/↑/↓ çevir, → biliyorum, ← bilmiyorum, Backspace/Z geri al.
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Button, IconButton, ProgressBar, Screen } from '../ui/components';
import { FlipCard } from '../ui/FlipCard';
import { Icon } from '../ui/Icon';
import { toggleStar } from '../db/repo';
import { useSettings } from '../db/hooks';
import type { Direction, Entry } from '../db/types';
import { speak } from '../platform/tts';
import { EntryExtras, Term } from '../srs/ui';
import { facesFor, LANG_LABEL } from './cardFaces';
import { backTarget, pickDir, ResultHero, shuffled, StudyGate, useLeave, useStudyData, type DirParam, type StudyData } from './studyShared';

const SHUFFLE_KEY = 'kk.study.fc.shuffle';

interface FCard {
  entry: Entry;
  dir: Direction;
}

interface Round {
  n: number;
  cards: FCard[];
  pos: number;
  know: string[];
  dont: string[];
  history: boolean[];
}

function readShuffle(): boolean {
  try {
    return localStorage.getItem(SHUFFLE_KEY) === '1';
  } catch {
    return false;
  }
}

function makeRound(entries: Entry[], dirParam: DirParam, shuffle: boolean, n: number): Round {
  const list = shuffle ? shuffled(entries) : [...entries].sort((a, b) => a.order - b.order);
  return { n, cards: list.map((entry) => ({ entry, dir: pickDir(dirParam) })), pos: 0, know: [], dont: [], history: [] };
}

export default function FlashcardsMode() {
  const data = useStudyData();
  return <StudyGate title="Kartlar" data={data}>{(items) => <Flashcards items={items} data={data} />}</StudyGate>;
}

function Flashcards({ items, data }: { items: Entry[]; data: StudyData }) {
  const settings = useSettings();
  const leave = useLeave(data.deckId);
  const [shuffle, setShuffle] = useState(readShuffle);
  const [round, setRound] = useState<Round>(() => makeRound(items, data.dirParam, shuffle, 1));
  const [flipped, setFlipped] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const drag = useRef<{ x0: number; y0: number; dx: number; moved: boolean; id: number } | null>(null);
  const suppressClick = useRef(false);

  const done = round.pos >= round.cards.length;
  const card = done ? null : round.cards[round.pos];
  const next = round.cards[round.pos + 1];
  const entry = card ? data.live(card.entry) : null;
  const faces = card && entry ? facesFor(entry, card.dir) : null;

  // Otomatik seslendirme: İngilizce yüz göründüğünde bir kez.
  const spokenKey = useRef('');
  const enVisible = !!faces && ((faces.frontLang === 'en' && !flipped) || (faces.backLang === 'en' && flipped));
  useEffect(() => {
    if (!settings.autoSpeak || !card || !enVisible) return;
    const key = `${round.n}:${round.pos}`;
    if (spokenKey.current !== key) {
      spokenKey.current = key;
      void speak(card.entry.en, 'en', settings.speechRate);
    }
  }, [settings.autoSpeak, settings.speechRate, card, enVisible, round.n, round.pos]);

  const commit = useCallback((know: boolean) => {
    setRound((r) => {
      const c = r.cards[r.pos];
      if (!c) return r;
      return {
        ...r,
        pos: r.pos + 1,
        know: know ? [...r.know, c.entry.id] : r.know,
        dont: know ? r.dont : [...r.dont, c.entry.id],
        history: [...r.history, know],
      };
    });
    setFlipped(false);
    busy.current = false;
  }, []);

  const fling = useCallback(
    (know: boolean) => {
      if (busy.current || done) return;
      busy.current = true;
      navigator.vibrate?.(8);
      const el = cardRef.current;
      if (!el) return commit(know);
      const w = el.offsetWidth || 360;
      el.style.transition = 'transform .24s ease-in, opacity .24s ease-in';
      el.style.transform = `translateX(${know ? w * 1.3 : -w * 1.3}px) rotate(${know ? 18 : -18}deg)`;
      el.style.opacity = '0.2';
      el.style.setProperty('--know', know ? '1' : '0');
      el.style.setProperty('--dont', know ? '0' : '1');
      window.setTimeout(() => commit(know), 220);
    },
    [commit, done],
  );

  const undo = useCallback(() => {
    if (busy.current) return;
    setRound((r) => {
      if (!r.history.length) return r;
      const know = r.history[r.history.length - 1];
      return {
        ...r,
        pos: r.pos - 1,
        know: know ? r.know.slice(0, -1) : r.know,
        dont: know ? r.dont : r.dont.slice(0, -1),
        history: r.history.slice(0, -1),
      };
    });
    setFlipped(false);
  }, []);

  const flip = useCallback(() => {
    if (!done && !busy.current) setFlipped((f) => !f);
  }, [done]);

  const toggleShuffle = () => {
    const v = !shuffle;
    setShuffle(v);
    try {
      localStorage.setItem(SHUFFLE_KEY, v ? '1' : '0');
    } catch {
      /* yok say */
    }
    // Kalan kartları yeniden sırala (gösterilen kart yerinde kalır).
    setRound((r) => {
      const head = r.cards.slice(0, r.pos + 1);
      const rest = r.cards.slice(r.pos + 1);
      const reordered = v ? shuffled(rest) : [...rest].sort((a, b) => a.entry.order - b.entry.order);
      return { ...r, cards: [...head, ...reordered] };
    });
  };

  const restart = (only?: string[]) => {
    const list = only ? items.filter((e) => only.includes(e.id)) : items;
    setRound((r) => makeRound(list, data.dirParam, shuffle, r.n + 1));
    setFlipped(false);
  };

  // Klavye (masaüstü testi)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if ((t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) || e.repeat || document.querySelector('.overlay')) return;
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        flip();
      } else if (e.key === 'ArrowRight') fling(true);
      else if (e.key === 'ArrowLeft') fling(false);
      else if (e.key === 'Backspace' || e.key.toLowerCase() === 'z') undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flip, fling, undo]);

  // Kaydırma: kart parmağı izler, yöne göre yeşil/kırmızı renklenir ve eğilir.
  const setDrag = (el: HTMLDivElement, dx: number) => {
    const w = el.offsetWidth || 360;
    el.style.transform = `translateX(${dx}px) rotate(${dx * 0.05}deg)`;
    const k = Math.max(-1, Math.min(1, dx / (w * 0.35)));
    el.style.setProperty('--know', String(Math.max(0, k)));
    el.style.setProperty('--dont', String(Math.max(0, -k)));
  };
  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (busy.current || (e.target as Element).closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag.current = { x0: e.clientX, y0: e.clientY, dx: 0, moved: false, id: e.pointerId };
  };
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = cardRef.current;
    if (!d || !el || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.moved) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      d.moved = true;
      el.style.transition = 'none';
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* yok say */
      }
    }
    d.dx = dx;
    setDrag(el, dx);
  };
  const onPointerEnd = () => {
    const d = drag.current;
    const el = cardRef.current;
    drag.current = null;
    if (!d || !d.moved || !el) return;
    suppressClick.current = true;
    window.setTimeout(() => (suppressClick.current = false), 60);
    const w = el.offsetWidth || 360;
    if (Math.abs(d.dx) > Math.min(110, w * 0.28)) fling(d.dx > 0);
    else {
      el.style.transition = 'transform .25s cubic-bezier(.2,.8,.3,1.2)';
      setDrag(el, 0);
    }
  };

  const cardHeight = Math.max(250, Math.min(520, window.innerHeight - 330));
  const total = round.cards.length;
  const star = entry?.starred ?? false;

  const header = (
    <IconButton
      icon="shuffle"
      label={shuffle ? 'Karıştırma açık' : 'Karıştır'}
      className={shuffle ? 'st-on' : ''}
      aria-pressed={shuffle}
      onClick={toggleShuffle}
      data-testid="fc-shuffle"
    />
  );

  if (done) {
    const k = round.know.length;
    const dk = round.dont.length;
    return (
      <Screen title="Kartlar" back={backTarget(data.deckId)} actions={header}>
        <div className="st-summary" data-testid="fc-summary">
          <ResultHero
            title={dk === 0 ? 'Hepsini biliyorsun!' : k === 0 ? 'Tur bitti, pes etme!' : 'Güzel tur!'}
            subtitle={dk === 0 ? 'Bu turdaki bütün kartları bildin.' : `${dk} kartı bir kez daha çalışmak iyi olur.`}
            value={k}
            max={total}
          />
          <div className="st-stat-row">
            <div className="st-stat ok"><b>{k}</b><span>Biliyorum</span></div>
            <div className="st-stat bad"><b>{dk}</b><span>Bilmiyorum</span></div>
          </div>
          <div className="st-summary-actions">
            {dk > 0 && (
              <Button block size="lg" onClick={() => restart(round.dont)} data-testid="fc-continue">
                Bilmediklerimle devam et ({dk})
              </Button>
            )}
            <Button block size="lg" variant={dk > 0 ? 'secondary' : 'primary'} icon="refresh" onClick={() => restart()} data-testid="fc-restart">
              Baştan başla
            </Button>
            <Button block variant="ghost" onClick={leave}>Bitir</Button>
            <button type="button" className="st-link" onClick={undo}>Son kartı geri al</button>
          </div>
        </div>
      </Screen>
    );
  }

  return (
    <Screen
      title="Kartlar"
      back={backTarget(data.deckId)}
      actions={header}
      bodyClassName="fc-body"
      footer={
        <div className="fc-controls">
          <button type="button" className="fc-btn dont" onClick={() => fling(false)} data-testid="fc-dont">
            <Icon name="x" />
            <span>Bilmiyorum</span>
          </button>
          <button type="button" className="fc-undo" onClick={undo} disabled={!round.history.length} aria-label="Geri al" title="Geri al" data-testid="fc-undo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" />
            </svg>
          </button>
          <button type="button" className="fc-btn know" onClick={() => fling(true)} data-testid="fc-know">
            <Icon name="check" />
            <span>Biliyorum</span>
          </button>
        </div>
      }
    >
      <div className="fc-top">
        <span className="fc-pill dont" title="Bilmiyorum">{round.dont.length}</span>
        <span className="fc-pos" data-testid="fc-pos">{round.pos + 1} / {total}</span>
        <span className="fc-pill know" title="Biliyorum">{round.know.length}</span>
      </div>
      <ProgressBar value={round.pos} max={total} />
      <div className="fc-stage" style={{ minHeight: cardHeight + 16 }}>
        {next && (
          <div className="fc-peek" style={{ height: cardHeight }} aria-hidden="true">
            <Term text={facesFor(data.live(next.entry), next.dir).front} />
          </div>
        )}
        {card && entry && faces && (
          <div
            key={`${round.n}-${round.pos}`}
            ref={cardRef}
            className="fc-card"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onClickCapture={(e) => {
              if (suppressClick.current) {
                e.stopPropagation();
                e.preventDefault();
              }
            }}
            data-testid="fc-card"
          >
            <FlipCard
              flipped={flipped}
              onFlip={flip}
              minHeight={cardHeight}
              frontLabel={LANG_LABEL[faces.frontLang]}
              backLabel={LANG_LABEL[faces.backLang]}
              hint={round.n === 1 && round.pos === 0 && !flipped ? 'Çevirmek için dokun · kaydırarak cevapla' : null}
              actions={
                <>
                  <IconButton icon="speaker" label="Sesli oku" className="fc-act" onClick={() => void speak(entry.en, 'en', settings.speechRate)} />
                  <IconButton
                    icon="star"
                    label={star ? 'Yıldızı kaldır' : 'Yıldızla'}
                    className={`fc-act ${star ? 'fc-star-on' : ''}`}
                    filled={star}
                    aria-pressed={star}
                    onClick={() => void toggleStar(entry.id)}
                    data-testid="fc-star"
                  />
                </>
              }
              front={<Term text={faces.front} />}
              back={
                <>
                  <Term text={faces.back} />
                  <EntryExtras entry={entry} />
                </>
              }
            />
            <div className="fc-tint know" aria-hidden="true"><span>BİLİYORUM</span></div>
            <div className="fc-tint dont" aria-hidden="true"><span>BİLMİYORUM</span></div>
          </div>
        )}
      </div>
    </Screen>
  );
}
