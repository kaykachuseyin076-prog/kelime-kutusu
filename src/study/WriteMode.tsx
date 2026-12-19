// Yaz: yalnızca yazarak cevap. Her cevaptan sonra doğru cevap + örnek cümle; "Doğru say" ile düzeltme.
// Sonda doğru/yanlış özeti ve "Yanlışları tekrar et". Kutuları değiştirmez.
import { useState } from 'react';
import { Button, ProgressBar, Screen } from '../ui/components';
import type { Direction, Entry, ReviewResult } from '../db/types';
import { TypeQuestion } from '../srs/ui';
import { facesFor } from './cardFaces';
import { backTarget, pickDir, ResultHero, shuffled, StudyGate, useLeave, useStudyData, WordLine, type DirParam, type StudyData } from './studyShared';

interface WRound {
  n: number;
  list: { entry: Entry; dir: Direction }[];
  results: ReviewResult[];
}

function makeRound(entries: Entry[], dirParam: DirParam, n: number): WRound {
  return { n, list: shuffled(entries).map((entry) => ({ entry, dir: pickDir(dirParam) })), results: [] };
}

export default function WriteMode() {
  const data = useStudyData();
  return <StudyGate title="Yaz" data={data}>{(items) => <Write items={items} data={data} />}</StudyGate>;
}

function Write({ items, data }: { items: Entry[]; data: StudyData }) {
  const leave = useLeave(data.deckId);
  const [r, setR] = useState<WRound>(() => makeRound(items, data.dirParam, 1));
  const pos = r.results.length;
  const total = r.list.length;
  const right = r.results.filter((x) => x === 'correct').length;
  const wrong = pos - right;

  const onAnswer = (res: ReviewResult) => setR((cur) => (cur.results.length === pos ? { ...cur, results: [...cur.results, res] } : cur));

  if (pos >= total) {
    const wrongOnes = r.list.filter((_, i) => r.results[i] === 'wrong');
    const pct = Math.round((right / total) * 100);
    return (
      <Screen title="Yaz" back={backTarget(data.deckId)}>
        <div className="st-summary" data-testid="wr-summary">
          <ResultHero
            title={wrong === 0 ? 'Kusursuz!' : pct >= 70 ? 'Çok iyi!' : 'Devam, gelişiyorsun!'}
            subtitle={`${total} kelimeden ${right} doğru, ${wrong} yanlış.`}
            value={right}
            max={total}
          />
          {wrongOnes.length > 0 && (
            <>
              <div className="section-title">Yanlışların</div>
              <div className="st-words" data-testid="wr-wrong-list">
                {wrongOnes.map(({ entry, dir }) => {
                  const e = data.live(entry);
                  const f = facesFor(e, dir);
                  return (
                    <div key={e.id} className="st-word bad">
                      <div className="st-word-en">{f.front}</div>
                      <div className="st-word-tr">{f.back}</div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {wrongOnes.length === 0 && (
            <div className="st-words">
              {r.list.slice(0, 6).map(({ entry }) => <WordLine key={entry.id} entry={data.live(entry)} tone="ok" />)}
            </div>
          )}
          <div className="st-summary-actions">
            {wrongOnes.length > 0 && (
              <Button block size="lg" onClick={() => setR(makeRound(wrongOnes.map((w) => w.entry), data.dirParam, r.n + 1))} data-testid="wr-retry">
                Yanlışları tekrar et ({wrongOnes.length})
              </Button>
            )}
            <Button block size="lg" variant={wrongOnes.length ? 'secondary' : 'primary'} icon="refresh" onClick={() => setR(makeRound(items, data.dirParam, r.n + 1))}>
              Baştan başla
            </Button>
            <Button block variant="ghost" onClick={leave}>Bitir</Button>
          </div>
        </div>
      </Screen>
    );
  }

  const q = r.list[pos];
  return (
    <Screen title="Yaz" back={backTarget(data.deckId)} bodyClassName="st-qbody">
      <div className="fc-top">
        <span className="fc-pill dont" title="Yanlış">{wrong}</span>
        <span className="fc-pos" data-testid="wr-pos">{pos + 1} / {total}</span>
        <span className="fc-pill know" title="Doğru">{right}</span>
      </div>
      <ProgressBar value={pos} max={total} />
      <div key={`${r.n}-${pos}`} className="st-q">
        <TypeQuestion entry={data.live(q.entry)} dir={q.dir} onAnswer={onAnswer} />
      </div>
    </Screen>
  );
}
