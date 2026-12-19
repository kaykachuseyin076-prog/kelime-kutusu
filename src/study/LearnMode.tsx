// Öğren (Quizlet Learn gibi): 7'li gruplar; her kelime önce çoktan seçmeli, doğru bilinince yazarak sorulur.
// Yanlışlar birkaç soru sonra yeniden gelir. Yazarak doğru bilinen kelime "öğrenildi" sayılır. Kutuları değiştirmez.
import { useEffect, useRef, useState } from 'react';
import { Button, Screen } from '../ui/components';
import { Icon } from '../ui/Icon';
import type { Direction, Entry, ReviewResult } from '../db/types';
import { ChoiceQuestion, TypeQuestion } from '../srs/ui';
import { backTarget, pickDir, ResultHero, shuffled, StudyGate, useLeave, useStudyData, WordLine, type DirParam, type StudyData } from './studyShared';

const GROUP = 7;
const REASK_GAP = 2;

type Stage = 'choice' | 'write' | 'done';
interface Q {
  id: string;
  kind: 'choice' | 'write';
}
interface LearnState {
  entries: Record<string, Entry>;
  dirs: Record<string, Direction>;
  stage: Record<string, Stage>;
  misses: Record<string, number>;
  groups: string[][];
  gi: number;
  queue: Q[];
  qn: number;
  phase: 'q' | 'checkpoint' | 'done';
}

const PRAISE = ['Harika!', 'Süper!', 'Aynen böyle!', 'Çok iyi!', 'Mükemmel!', 'Bravo!'];
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

function initState(items: Entry[], dirParam: DirParam): LearnState {
  const order = shuffled(items);
  const entries: Record<string, Entry> = {};
  const dirs: Record<string, Direction> = {};
  const stage: Record<string, Stage> = {};
  for (const e of order) {
    entries[e.id] = e;
    dirs[e.id] = pickDir(dirParam);
    stage[e.id] = 'choice';
  }
  const groups: string[][] = [];
  for (let i = 0; i < order.length; i += GROUP) groups.push(order.slice(i, i + GROUP).map((e) => e.id));
  return { entries, dirs, stage, misses: {}, groups, gi: 0, queue: groups[0].map((id) => ({ id, kind: 'choice' })), qn: 0, phase: 'q' };
}

export default function LearnMode() {
  const data = useStudyData();
  return <StudyGate title="Öğren" data={data}>{(items) => <Learn items={items} data={data} />}</StudyGate>;
}

function Learn({ items, data }: { items: Entry[]; data: StudyData }) {
  const leave = useLeave(data.deckId);
  const [s, setS] = useState<LearnState>(() => initState(items, data.dirParam));
  const [cheer, setCheer] = useState<{ text: string; tone: 'ok' | 'bad'; key: number } | null>(null);
  const cheerTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(cheerTimer.current), []);

  const total = items.length;
  const ids = Object.keys(s.stage);
  const mastered = ids.filter((id) => s.stage[id] === 'done').length;
  const familiar = ids.filter((id) => s.stage[id] === 'write').length;
  const q = s.phase === 'q' ? s.queue[0] : undefined;
  const pool = data.all ?? items;

  const showCheer = (text: string, tone: 'ok' | 'bad') => {
    setCheer({ text, tone, key: Date.now() });
    window.clearTimeout(cheerTimer.current);
    cheerTimer.current = window.setTimeout(() => setCheer(null), 1800);
  };

  const onAnswer = (r: ReviewResult) => {
    if (!q) return;
    const ok = r === 'correct';
    if (q.kind === 'choice') showCheer(ok ? `${pick(PRAISE)} Şimdi yaz.` : 'Sorun değil, tekrar gelecek.', ok ? 'ok' : 'bad');
    else showCheer(ok ? `${pick(PRAISE)} Öğrenildi.` : 'Az kaldı, tekrar gelecek.', ok ? 'ok' : 'bad');
    setS((st) => {
      const cur = st.queue[0];
      if (!cur || cur.id !== q.id || cur.kind !== q.kind) return st;
      const rest = st.queue.slice(1);
      const stage = { ...st.stage };
      const misses = { ...st.misses };
      let queue = rest;
      if (ok) {
        if (cur.kind === 'choice') {
          stage[cur.id] = 'write';
          queue = [...rest, { id: cur.id, kind: 'write' }];
        } else stage[cur.id] = 'done';
      } else {
        misses[cur.id] = (misses[cur.id] ?? 0) + 1;
        const at = Math.min(rest.length, REASK_GAP);
        queue = [...rest.slice(0, at), cur, ...rest.slice(at)];
      }
      const phase = queue.length ? 'q' : st.gi + 1 < st.groups.length ? 'checkpoint' : 'done';
      return { ...st, stage, misses, queue, qn: st.qn + 1, phase };
    });
  };

  const nextGroup = () =>
    setS((st) => {
      const gi = st.gi + 1;
      return { ...st, gi, queue: st.groups[gi].map((id) => ({ id, kind: 'choice' as const })), phase: 'q', qn: st.qn + 1 };
    });

  const restart = () => {
    setCheer(null);
    setS(initState(items, data.dirParam));
  };

  const progress = (
    <div className="ln-progress">
      <div className="ln-bar" role="progressbar" aria-valuenow={mastered} aria-valuemax={total}>
        <div className="ln-bar-done" style={{ width: `${(mastered / total) * 100}%` }} />
        <div className="ln-bar-fam" style={{ width: `${(familiar / total) * 100}%` }} />
      </div>
      <div className="ln-legend">
        <span><i className="ln-dot done" />Öğrenildi <b data-testid="ln-mastered">{mastered}</b></span>
        <span><i className="ln-dot fam" />Tanıdık <b>{familiar}</b></span>
        <span className="faint">{total} kelime</span>
      </div>
    </div>
  );

  if (s.phase === 'done') {
    const hard = ids.filter((id) => (s.misses[id] ?? 0) > 0).sort((a, b) => (s.misses[b] ?? 0) - (s.misses[a] ?? 0));
    return (
      <Screen title="Öğren" back={backTarget(data.deckId)}>
        <div className="st-summary" data-testid="ln-done">
          <ResultHero title="Tebrikler!" subtitle={`${total} kelimenin hepsini yazarak doğru bildin.`} value={mastered} max={total} />
          {hard.length > 0 && (
            <>
              <div className="section-title">En çok zorlandıkların</div>
              <div className="st-words">
                {hard.slice(0, 10).map((id) => (
                  <WordLine key={id} entry={data.live(s.entries[id])} extra={<span className="st-miss">{s.misses[id]}×</span>} />
                ))}
              </div>
            </>
          )}
          <div className="st-summary-actions">
            <Button block size="lg" icon="refresh" onClick={restart} data-testid="ln-restart">Tekrar çalış</Button>
            <Button block variant="ghost" onClick={leave}>Bitir</Button>
          </div>
        </div>
      </Screen>
    );
  }

  if (s.phase === 'checkpoint') {
    const group = s.groups[s.gi];
    return (
      <Screen title="Öğren" back={backTarget(data.deckId)}>
        <div className="st-summary" data-testid="ln-checkpoint">
          <div className="st-hero">
            <div className="st-badge"><Icon name="trophy" /></div>
            <h2>Harika gidiyorsun!</h2>
            <p className="muted">{group.length} kelimelik grubu bitirdin. Toplam {mastered} / {total} kelime öğrenildi.</p>
          </div>
          {progress}
          <div className="st-words">
            {group.map((id) => <WordLine key={id} entry={data.live(s.entries[id])} tone="ok" />)}
          </div>
          <div className="st-summary-actions">
            <Button block size="lg" onClick={nextGroup} data-testid="ln-next-group">
              Devam et ({s.gi + 2}. grup)
            </Button>
            <Button block variant="ghost" onClick={leave}>Şimdilik bitir</Button>
          </div>
        </div>
      </Screen>
    );
  }

  const entry = q ? data.live(s.entries[q.id]) : null;
  return (
    <Screen title="Öğren" back={backTarget(data.deckId)} bodyClassName="st-qbody">
      {progress}
      <div className="st-qmeta">
        <span className={`st-chip ${q?.kind === 'write' ? 'write' : ''}`}>
          <Icon name={q?.kind === 'write' ? 'write' : 'learn'} />
          {q?.kind === 'write' ? 'Yazarak cevapla' : 'Çoktan seçmeli'}
        </span>
        {cheer ? (
          <span key={cheer.key} className={`st-cheer ${cheer.tone}`} role="status">{cheer.text}</span>
        ) : (
          s.groups.length > 1 && <span className="faint small">Grup {s.gi + 1} / {s.groups.length}</span>
        )}
      </div>
      {q && entry && (
        <div key={s.qn} className="st-q">
          {q.kind === 'choice' ? (
            <ChoiceQuestion entry={entry} dir={s.dirs[q.id]} pool={pool} onAnswer={onAnswer} />
          ) : (
            <TypeQuestion entry={entry} dir={s.dirs[q.id]} onAnswer={onAnswer} />
          )}
        </div>
      )}
    </Screen>
  );
}
