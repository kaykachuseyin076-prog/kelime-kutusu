// Test modu (/deck/:deckId/study/test): ayarlar → tüm soruları cevapla → "Testi bitir" → puan ve yanlışlar.
// Leitner kutularını DEĞİŞTİRMEZ.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, EmptyState, Screen, Segmented, Toggle, useBackHandler } from '../ui/components';
import { Icon, type IconName } from '../ui/Icon';
import { useUI } from '../ui/toast';
import { useDeck } from '../db/hooks';
import { getEntries } from '../db/repo';
import type { Entry } from '../db/types';
import { GameShell, useStudyParams } from './shared';
import { QuestionCard } from './TestQuestions';
import { TestResults } from './TestResults';
import {
  QTYPE_LABEL, QTYPE_ORDER, answeredCount, emptyAnswers, generateTest, gradeTest, itemCount, wrongEntries,
  type Answers, type DirMode, type QType, type Question, type TestConfig,
} from './testGen';

const CFG_KEY = 'kk.test.cfg';

const TYPE_INFO: Record<QType, { icon: IconName; desc: string }> = {
  written: { icon: 'write', desc: 'Cevabı kendin yaz' },
  choice: { icon: 'learn', desc: '4 şıktan doğrusunu seç' },
  tf: { icon: 'check', desc: 'Eşleşme doğru mu, yanlış mı?' },
  match: { icon: 'match', desc: 'Kelimeleri anlamlarıyla eşle' },
};

function readCfg(): { count: number; types: QType[] } {
  try {
    const v = JSON.parse(localStorage.getItem(CFG_KEY) ?? 'null') as { count?: number; types?: QType[] } | null;
    const types = (v?.types ?? []).filter((t) => QTYPE_ORDER.includes(t));
    return { count: typeof v?.count === 'number' ? v.count : 20, types: types.length ? types : [...QTYPE_ORDER] };
  } catch {
    return { count: 20, types: [...QTYPE_ORDER] };
  }
}

const scrollTop = () => {
  // Not: yeni Chrome'da scrollTo Promise döndürür; efekt temizleyicisi sanılmasın diye değer döndürmüyoruz.
  void document.querySelector('.screen-body')?.scrollTo(0, 0);
};

type Phase =
  | { name: 'setup' }
  | { name: 'test'; questions: Question[]; answers: Answers; retake: boolean }
  | { name: 'results'; questions: Question[]; answers: Answers; overrides: Set<string> };

export default function TestMode() {
  const { deckId = '' } = useParams();
  const nav = useNavigate();
  const params = useStudyParams();
  const deck = useDeck(deckId);
  const all = useLiveQuery(() => getEntries(deckId), [deckId]);

  const saved = useMemo(readCfg, []);
  const [dir, setDir] = useState<DirMode>(params.dir ?? 'en-tr');
  const [starred, setStarred] = useState(params.starred);
  const [types, setTypes] = useState<QType[]>(saved.types);
  const [count, setCount] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'setup' });

  const starredCount = useMemo(() => (all ?? []).filter((e) => e.starred).length, [all]);
  const useStarred = starred && starredCount > 0;
  const candidates = useMemo(() => (all ?? []).filter((e) => !useStarred || e.starred), [all, useStarred]);
  const maxCount = candidates.length;
  const value = Math.max(1, Math.min(count ?? saved.count, maxCount));

  const start = (entries: Entry[], n: number, retake = false) => {
    const cfg: TestConfig = { count: n, types, dir };
    if (!retake) {
      try {
        localStorage.setItem(CFG_KEY, JSON.stringify({ count: n, types }));
      } catch {
        /* yok say */
      }
    }
    setPhase({ name: 'test', questions: generateTest(entries, all ?? entries, cfg), answers: emptyAnswers(), retake });
  };

  if (all === undefined || deck === undefined) return <Screen title="Test" back><div /></Screen>;
  if (!deck || all.length === 0) {
    return (
      <Screen title="Test" back>
        <EmptyState icon="test" title={deck ? 'Bu sette henüz kelime yok' : 'Set bulunamadı'}>
          {deck && <Button onClick={() => nav(`/deck/${deckId}/entry/new`)}>Kelime ekle</Button>}
        </EmptyState>
      </Screen>
    );
  }

  if (phase.name === 'test') {
    return (
      <TestRun
        title={phase.retake ? 'Yanlışlar testi' : 'Test'}
        questions={phase.questions}
        answers={phase.answers}
        onChange={(answers) => setPhase({ ...phase, answers })}
        onExit={() => setPhase({ name: 'setup' })}
        onFinish={() => setPhase({ name: 'results', questions: phase.questions, answers: phase.answers, overrides: new Set() })}
      />
    );
  }

  if (phase.name === 'results') {
    const result = gradeTest(phase.questions, phase.answers, phase.overrides);
    return (
      <TestResults
        result={result}
        onOverride={(key, on) => {
          const next = new Set(phase.overrides);
          if (on) next.add(key);
          else next.delete(key);
          setPhase({ ...phase, overrides: next });
        }}
        onRetakeWrong={() => {
          const wrong = wrongEntries(result);
          start(wrong, wrong.length, true);
        }}
        onNewTest={() => setPhase({ name: 'setup' })}
        onClose={() => nav(-1)}
      />
    );
  }

  // ---------------- Ayarlar
  const toggleType = (t: QType, on: boolean) => {
    setTypes((cur) => (on ? QTYPE_ORDER.filter((x) => x === t || cur.includes(x)) : cur.length > 1 ? cur.filter((x) => x !== t) : cur));
  };
  const fill = maxCount > 1 ? ((value - 1) / (maxCount - 1)) * 100 : 100;

  return (
    <Screen
      title="Test"
      back
      bodyClassName="game-body"
      footer={
        <Button block size="lg" icon="play" onClick={() => start(candidates, value)} disabled={!maxCount} data-testid="test-start">
          Testi başlat
        </Button>
      }
    >
      <div className="game-wrap">
        <div className="test-hero">
          <div className="game-hero-icon"><Icon name="test" /></div>
          <div className="grow">
            <h2>Testini ayarla</h2>
            <div className="muted small">{deck.name}</div>
          </div>
        </div>

        <div className="card test-setup">
          <div className="row-between">
            <span className="test-type-title">Soru sayısı</span>
            <span className="test-count" data-testid="test-count">{value}</span>
          </div>
          <input
            type="range"
            className="test-range"
            min={1}
            max={Math.max(1, maxCount)}
            value={value}
            onChange={(e) => setCount(Number(e.target.value))}
            aria-label="Soru sayısı"
            style={{ background: `linear-gradient(to right, var(--primary) ${fill}%, var(--surface-2) ${fill}%)` }}
          />
          <div className="row-between tiny faint">
            <span>1</span>
            <span>{maxCount} kelime</span>
          </div>
        </div>

        <div className="section-title">Soru tipleri</div>
        <div className="card test-types">
          {QTYPE_ORDER.map((t) => {
            const on = types.includes(t);
            return (
              <div key={t} className={`test-type ${on ? 'on' : ''}`} data-testid={`type-${t}`}>
                <span className="test-type-icon"><Icon name={TYPE_INFO[t].icon} /></span>
                <span className="grow">
                  <span className="test-type-title">{QTYPE_LABEL[t]}</span>
                  <span className="test-type-desc">{TYPE_INFO[t].desc}</span>
                </span>
                <Toggle checked={on} onChange={(v) => toggleType(t, v)} label={QTYPE_LABEL[t]} />
              </div>
            );
          })}
        </div>

        <div className="section-title">Sorulacak taraf</div>
        <Segmented<DirMode>
          value={dir}
          onChange={setDir}
          options={[
            { value: 'en-tr', label: 'EN → TR' },
            { value: 'tr-en', label: 'TR → EN' },
            { value: 'mixed', label: 'Karışık' },
          ]}
        />

        <div className="card test-starred">
          <Icon name="star" filled={useStarred} className={`test-star-icon ${useStarred ? 'on' : ''}`} />
          <div className="grow">
            <div className="test-type-title">Sadece yıldızlılar</div>
            <div className="test-type-desc">{starredCount ? `${starredCount} yıldızlı kelime` : 'Bu sette yıldızlı kelime yok'}</div>
          </div>
          <Toggle checked={useStarred} onChange={(v) => setStarred(v && starredCount > 0)} label="Sadece yıldızlılar" />
        </div>
      </div>
    </Screen>
  );
}

// ---------------------------------------------------------------- test çözme

function TestRun({
  title, questions, answers, onChange, onExit, onFinish,
}: {
  title: string;
  questions: Question[];
  answers: Answers;
  onChange: (a: Answers) => void;
  onExit: () => void;
  onFinish: () => void;
}) {
  const { confirm } = useUI();
  const total = itemCount(questions);
  const done = answeredCount(questions, answers);
  const meta = useMemo(() => {
    let n = 0;
    const perKind = new Map<string, number>();
    const rows = questions.map((q, i) => {
      const size = q.kind === 'match' ? q.entries.length : 1;
      perKind.set(q.kind, (perKind.get(q.kind) ?? 0) + size);
      const row = { num: n + 1, head: i === 0 || questions[i - 1].kind !== q.kind };
      n += size;
      return row;
    });
    return { rows, perKind };
  }, [questions]);

  useEffect(scrollTop, [questions]);

  const askExit = useCallback(async () => {
    if (done === 0 || (await confirm({ title: 'Testten çıkılsın mı?', message: 'Cevapların kaydedilmez.', okText: 'Çık', danger: true }))) onExit();
  }, [done, confirm, onExit]);
  useBackHandler(true, askExit);

  const finish = async () => {
    const blank = total - done;
    if (blank > 0) {
      const ok = await confirm({
        title: 'Testi bitir',
        message: `${blank} soru boş. Boş sorular yanlış sayılır.`,
        okText: 'Yine de bitir',
        cancelText: 'Devam et',
      });
      if (!ok) return;
    }
    onFinish();
  };

  // Şıklı / D-Y sorusu ilk kez cevaplanınca sıradaki soruya kaydır.
  const advance = (i: number) => {
    window.setTimeout(() => {
      document.getElementById(`tq-${questions[i + 1]?.id ?? 'finish'}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
  };

  return (
    <GameShell
      title={title}
      onClose={askExit}
      right={<span className="game-chip" data-testid="test-progress">{done}/{total}</span>}
      done={done}
      total={total}
      bodyClassName="game-body"
      footer={
        <Button block size="lg" onClick={finish} data-testid="test-finish" variant={done === total ? 'primary' : 'secondary'}>
          Testi bitir
        </Button>
      }
    >
      <div className="game-wrap test-list">
        {questions.map((q, i) => (
          <div key={q.id}>
            {meta.rows[i].head && (
              <div className="section-title test-section">
                {QTYPE_LABEL[q.kind]} <span className="test-section-n">· {meta.perKind.get(q.kind)} soru</span>
              </div>
            )}
            <QuestionCard q={q} num={meta.rows[i].num} total={total} answers={answers} onChange={onChange} onAnswered={() => advance(i)} />
          </div>
        ))}
        <div id="tq-finish" className="test-end muted small center">
          {done === total ? 'Tüm soruları cevapladın.' : `${total - done} soru boş.`} Hazırsan “Testi bitir”e dokun.
        </div>
      </div>
    </GameShell>
  );
}
