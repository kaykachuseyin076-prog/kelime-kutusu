// Eşleştir (/deck/:deckId/study/match): 6 çift = 12 kutucuk; dokun → eşini dokun. Yanlış eşleşme +1 sn.
// Set başına en iyi süre db.meta 'match-best:<deckId>'. Leitner kutularını değiştirmez.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Button, EmptyState, Screen } from '../ui/components';
import { Icon } from '../ui/Icon';
import { useDeck } from '../db/hooks';
import { getEntries } from '../db/repo';
import { isNative } from '../platform/native';
import { FitText, GameShell, useStudyParams } from './shared';
import { formatTenths, getBest, isPair, makeTiles, MATCH_PAIRS, PENALTY_MS, recordTime, type MatchBest, type Tile } from './matchGame';

type Phase = 'intro' | 'play' | 'done';
type TileState = 'idle' | 'selected' | 'wrong' | 'matched' | 'gone';

function buzz() {
  if (isNative()) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

export default function MatchMode() {
  const { deckId = '' } = useParams();
  const nav = useNavigate();
  const { starred } = useStudyParams();
  const deck = useDeck(deckId);
  const all = useLiveQuery(() => getEntries(deckId), [deckId]);
  const best = useLiveQuery(() => getBest(deckId), [deckId]);

  const pool = useMemo(() => {
    const s = (all ?? []).filter((e) => e.starred);
    return starred && s.length >= 2 ? s : (all ?? []);
  }, [all, starred]);

  const [phase, setPhase] = useState<Phase>('intro');
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [states, setStates] = useState<Record<string, TileState>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [penaltyFlash, setPenaltyFlash] = useState(0);
  const startRef = useRef(0);
  const [result, setResult] = useState<{ ms: number; isBest: boolean; prev: MatchBest | null } | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));

  const pairs = tiles.length / 2;

  const startGame = () => {
    const t = makeTiles(pool, MATCH_PAIRS);
    setTiles(t);
    setStates(Object.fromEntries(t.map((x) => [x.id, 'idle' as TileState])));
    setSelected(null);
    setMistakes(0);
    setResult(null);
    startRef.current = performance.now();
    setPhase('play');
  };

  const finish = useCallback(
    async (penalties: number, n: number) => {
      const ms = Math.round(performance.now() - startRef.current) + penalties * PENALTY_MS;
      setResult({ ms, isBest: false, prev: null });
      setPhase('done');
      const r = await recordTime(deckId, ms, n);
      setResult({ ms, ...r });
    },
    [deckId],
  );

  const tap = useCallback(
    (id: string) => {
      if (phase !== 'play') return;
      const st = states[id];
      if (st === 'matched' || st === 'gone') return;
      if (!selected || selected === id) {
        setSelected(selected === id ? null : id);
        setStates((s) => ({ ...s, [id]: selected === id ? 'idle' : 'selected', ...(selected && selected !== id ? { [selected]: 'idle' } : {}) }));
        return;
      }
      const a = tiles.find((t) => t.id === selected)!;
      const b = tiles.find((t) => t.id === id)!;
      if (a.side === b.side) {
        // Aynı taraftan başka bir kutucuk: seçimi değiştir.
        setSelected(id);
        setStates((s) => ({ ...s, [a.id]: 'idle', [id]: 'selected' }));
        return;
      }
      setSelected(null);
      if (isPair(a, b)) {
        const next = { ...states, [a.id]: 'matched' as TileState, [b.id]: 'matched' as TileState };
        setStates(next);
        later(() => setStates((s) => ({ ...s, [a.id]: 'gone', [b.id]: 'gone' })), 320);
        const left = Object.values(next).filter((v) => v !== 'matched' && v !== 'gone').length;
        if (left === 0) later(() => void finish(mistakes, tiles.length / 2), 340);
      } else {
        buzz();
        setMistakes((m) => m + 1);
        setPenaltyFlash((n) => n + 1);
        setStates((s) => ({ ...s, [a.id]: 'wrong', [b.id]: 'wrong' }));
        later(() => setStates((s) => ({ ...s, [a.id]: s[a.id] === 'wrong' ? 'idle' : s[a.id], [b.id]: s[b.id] === 'wrong' ? 'idle' : s[b.id] })), 450);
      }
    },
    [phase, states, selected, tiles, mistakes, finish],
  );

  if (all === undefined || deck === undefined) return <Screen title="Eşleştir" back><div /></Screen>;
  if (!deck || all.length < 2) {
    return (
      <Screen title="Eşleştir" back>
        <EmptyState icon="match" title={deck ? 'Eşleştirmek için en az 2 kelime gerekli' : 'Set bulunamadı'}>
          {deck && <Button onClick={() => nav(`/deck/${deckId}/entry/new`)}>Kelime ekle</Button>}
        </EmptyState>
      </Screen>
    );
  }

  if (phase === 'intro') {
    const n = Math.min(MATCH_PAIRS, pool.length);
    return (
      <Screen title="Eşleştir" back bodyClassName="game-body">
        <div className="game-wrap match-intro">
          <div className="game-hero-icon big"><Icon name="match" /></div>
          <h2>Eşleştir</h2>
          <p className="muted">
            {n} kelimeyi anlamlarıyla olabildiğince hızlı eşleştir. Bir kutucuğa, sonra eşine dokun.
            Yanlış eşleşme <b>+1 saniye</b> ceza.
          </p>
          {starred && pool !== all && <div className="chip"><Icon name="star" filled /> Sadece yıldızlılar</div>}
          {best && (
            <div className="match-best">
              <Icon name="trophy" /> En iyi süren: <b>{formatTenths(best.ms)} sn</b>
            </div>
          )}
          <Button size="lg" block icon="play" onClick={startGame} data-testid="match-start">
            Başla
          </Button>
        </div>
      </Screen>
    );
  }

  if (phase === 'done' && result) {
    const prevSame = result.prev && result.prev.pairs === pairs ? result.prev : null;
    return (
      <Screen title="Eşleştir" back bodyClassName="game-body">
        <div className="game-wrap match-intro" data-testid="match-done">
          <div className={`game-hero-icon big ${result.isBest ? 'gold' : ''}`}><Icon name="trophy" /></div>
          <h2>{result.isBest ? (prevSame ? 'Yeni rekor! 🎉' : 'Tebrikler! 🎉') : 'Tamamlandı!'}</h2>
          <div className="match-time" data-testid="match-time">
            {formatTenths(result.ms)} <span>sn</span>
          </div>
          <p className="muted small">
            {pairs} çift · {mistakes ? `${mistakes} hata (+${mistakes} sn ceza)` : 'hatasız'}
          </p>
          {result.isBest && prevSame && <div className="match-best">Önceki rekorun: <b>{formatTenths(prevSame.ms)} sn</b></div>}
          {!result.isBest && best && (
            <div className="match-best">
              <Icon name="trophy" /> En iyi süren: <b>{formatTenths(best.ms)} sn</b>
            </div>
          )}
          <Button size="lg" block icon="refresh" onClick={startGame} data-testid="match-again">
            Yeniden oyna
          </Button>
          <Button block variant="secondary" onClick={() => nav(-1)}>
            Sete dön
          </Button>
        </div>
      </Screen>
    );
  }

  const left = Object.values(states).filter((s) => s !== 'matched' && s !== 'gone').length / 2;
  return (
    <GameShell
      title="Eşleştir"
      onClose={() => nav(-1)}
      right={<MatchTimer start={startRef.current} penalty={mistakes * PENALTY_MS} flash={penaltyFlash} />}
      done={pairs - left}
      total={pairs}
      bodyClassName="match-body"
    >
      <div className={`match-grid cols-${tiles.length > 8 ? 3 : 2}`} data-testid="match-grid">
        {tiles.map((t) => (
          <MatchTile key={t.id} tile={t} state={states[t.id] ?? 'idle'} onTap={tap} />
        ))}
      </div>
    </GameShell>
  );
}

const MatchTile = memo(function MatchTile({ tile, state, onTap }: { tile: Tile; state: TileState; onTap: (id: string) => void }) {
  return (
    <button
      type="button"
      className={`match-tile ${state}`}
      onPointerDown={(e) => {
        e.preventDefault();
        onTap(tile.id);
      }}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onTap(tile.id)}
      disabled={state === 'gone'}
      data-testid="match-tile"
      data-id={tile.id}
      lang={tile.side}
      aria-pressed={state === 'selected'}
    >
      <FitText text={tile.text} />
    </button>
  );
});

function MatchTimer({ start, penalty, flash }: { start: number; penalty: number; flash: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="game-chip match-timer" data-testid="match-timer">
      {formatTenths(now - start + penalty)}
      {flash > 0 && (
        <span key={flash} className="match-penalty">
          +1 sn
        </span>
      )}
    </span>
  );
}
