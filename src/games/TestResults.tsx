// Test sonucu: puan halkası, doğru/yanlış sayıları, soru soru sonuçlar, "Doğru say", tekrar seçenekleri.
import { useState } from 'react';
import { Button, Screen, Segmented } from '../ui/components';
import { Icon } from '../ui/Icon';
import { LANG_LABEL } from '../study/cardFaces';
import { QTYPE_LABEL, scoreMessage, type GradedItem, type TestResult } from './testGen';
import './games.css';

export function ScoreRing({ pct }: { pct: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const tone = pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'low';
  return (
    <div className={`score-ring ${tone}`} role="img" aria-label={`Puan yüzde ${pct}`}>
      <svg viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={r} className="score-track" />
        <circle cx="60" cy="60" r={r} className="score-arc" strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 60 60)" />
      </svg>
      <div className="score-num" data-testid="test-score">
        %{pct}
      </div>
    </div>
  );
}

export function TestResults({
  result, onOverride, onRetakeWrong, onNewTest, onClose,
}: {
  result: TestResult;
  onOverride: (key: string, on: boolean) => void;
  onRetakeWrong: () => void;
  onNewTest: () => void;
  onClose: () => void;
}) {
  const wrong = result.total - result.correct;
  const [filter, setFilter] = useState<'wrong' | 'all'>(wrong > 0 ? 'wrong' : 'all');
  const shown = filter === 'wrong' ? result.items.filter((i) => !i.counted || i.overridden) : result.items;

  return (
    <Screen title="Test sonucu" back bodyClassName="game-body">
      <div className="game-wrap">
        <div className="card res-hero">
          <ScoreRing pct={result.pct} />
          <div className="res-msg">{scoreMessage(result.pct)}</div>
          <div className="muted small">
            {result.total} sorudan {result.correct} doğru
          </div>
          <div className="res-tiles">
            <div className="res-tile ok">
              <b>{result.correct}</b>
              <span>Doğru</span>
            </div>
            <div className="res-tile bad">
              <b>{wrong}</b>
              <span>Yanlış / boş</span>
            </div>
          </div>
          <div className="res-actions">
            {wrong > 0 && (
              <Button block icon="refresh" onClick={onRetakeWrong} data-testid="retake-wrong">
                Yanlışları tekrar test et
              </Button>
            )}
            <Button block variant={wrong > 0 ? 'secondary' : 'primary'} icon="test" onClick={onNewTest} data-testid="new-test">
              Yeni test
            </Button>
            <Button block variant="ghost" onClick={onClose}>
              Sete dön
            </Button>
          </div>
        </div>

        <div className="res-filter">
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'wrong', label: `Yanlışlar (${wrong})` },
              { value: 'all', label: `Tümü (${result.total})` },
            ]}
          />
        </div>
        {shown.length === 0 && <p className="muted center small">Yanlışın yok, tebrikler! 🎉</p>}
        <div className="res-list">
          {shown.map((it) => (
            <ResultItem key={it.key} it={it} onOverride={onOverride} />
          ))}
        </div>
      </div>
    </Screen>
  );
}

function ResultItem({ it, onOverride }: { it: GradedItem; onOverride: (key: string, on: boolean) => void }) {
  const ok = it.counted;
  const badge = it.overridden ? 'Doğru sayıldı' : it.verdict === 'blank' ? 'Boş' : it.verdict === 'almost' ? 'Neredeyse' : ok ? 'Doğru' : 'Yanlış';
  return (
    <div className={`card res-item ${ok ? 'ok' : 'bad'}`} data-testid="result-item" data-ok={ok ? '1' : '0'}>
      <div className="res-item-head">
        <span className={`res-mark ${ok ? 'ok' : 'bad'}`}>
          <Icon name={ok ? 'check' : 'x'} />
        </span>
        <span className="tq-num">{it.num}.</span>
        <span className="tq-kind">{QTYPE_LABEL[it.kind]}</span>
        <span className={`res-badge ${it.verdict === 'almost' && !it.overridden ? 'almost' : ok ? 'ok' : 'bad'}`}>{badge}</span>
      </div>
      <div className="tq-lang">{LANG_LABEL[it.promptLang]}</div>
      <div className="res-prompt">
        {it.prompt}
        {it.kind === 'tf' && <span className="res-tf"> = {it.tfShown}</span>}
      </div>
      {it.kind === 'tf' ? (
        <>
          <div className="res-line">
            Senin cevabın: {it.given ? <b className={ok ? 'res-ok' : 'res-bad'}>{it.given}</b> : <i className="faint">boş</i>}
          </div>
          {!ok && (
            <div className="res-line">
              Doğrusu: <b className="res-ok">{it.tfIsTrue ? 'Doğru' : 'Yanlış'}</b>
              {!it.tfIsTrue && (
                <>
                  {' '}· anlamı: <b>{it.expected}</b>
                </>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {(!ok || it.overridden || it.kind === 'written') && (
            <div className="res-line">
              Senin cevabın:{' '}
              {it.given ? <b className={ok ? 'res-ok' : 'res-bad res-strike'}>{it.given}</b> : <i className="faint">boş</i>}
            </div>
          )}
          {(!ok || it.overridden || (it.kind === 'written' && it.given !== it.expected)) && (
            <div className="res-line">
              Doğru cevap: <b className="res-ok">{it.expected}</b>
            </div>
          )}
          {ok && !it.overridden && it.kind !== 'written' && (
            <div className="res-line">
              <b className="res-ok">{it.expected}</b>
            </div>
          )}
        </>
      )}
      {it.note && <div className="res-note">{it.note}</div>}
      {it.kind === 'written' && it.verdict !== 'correct' && it.verdict !== 'blank' && (
        <div className="res-override">
          {it.overridden ? (
            <button type="button" className="res-link" onClick={() => onOverride(it.key, false)}>
              Geri al
            </button>
          ) : it.verdict === 'almost' ? (
            <Button size="sm" variant="success" icon="check" onClick={() => onOverride(it.key, true)} data-testid="override">
              Doğru say
            </Button>
          ) : (
            <button type="button" className="res-link" onClick={() => onOverride(it.key, true)}>
              Aslında doğruydu — doğru say
            </button>
          )}
        </div>
      )}
    </div>
  );
}
