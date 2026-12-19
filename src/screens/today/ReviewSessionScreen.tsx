// "Tekrarlar" günlük oturumu (/review): her vadeli kart bir kez; ilk cevap kutuyu belirler;
// bilinemeyenler sonda doğru bilinene kadar tekrar gelir (kutuyu etkilemez); özet + düzeltme.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, EmptyState, useBackHandler } from '../../ui/components';
import { useUI } from '../../ui/toast';
import { getSettings } from '../../db/repo';
import type { ReviewResult, Settings } from '../../db/types';
import { today as todayOf } from '../../srs/day';
import { selectDueCards } from '../../srs/queue';
import {
  answerReview, createReviewSession, currentReviewCard, dropReviewCards, finalReviewBoxes, reviewProgress, reviewTally,
  setReviewBox, skipReask, suggestedReviewBox, type ReviewState,
} from '../../srs/reviewSession';
import { promoteBox } from '../../srs/scheduler';
import { commitReviewSession } from '../../srs/commit';
import { clearSession, loadSession, saveSession } from '../../srs/sessionStore';
import { questionKindFor } from '../../srs/answerMode';
import { Question } from '../../srs/ui';
import { SessionShell } from './SessionShell';
import { RoundIntro } from './RoundIntro';
import { BoxCounts, SummaryList } from './SummaryList';
import { loadSessionData, type SessionData } from './sessionData';
import './today.css';

type Boot =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error' }
  | { status: 'ready'; settings: Settings; data: SessionData };

export default function ReviewSessionScreen() {
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const [boot, setBoot] = useState<Boot>({ status: 'loading' });
  const [state, setState] = useState<ReviewState | null>(null);
  const [reaskIntroSeen, setReaskIntroSeen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const settings = await getSettings();
      const day = todayOf(settings);
      let st: ReviewState | null = await loadSession('review', day);
      if (!st) {
        const cards = await selectDueCards(settings, day);
        if (!cards.length) {
          if (alive) setBoot({ status: 'empty' });
          return;
        }
        st = createReviewSession(cards, { day });
      }
      const data = await loadSessionData(st.cards);
      if (data.missing.length) st = dropReviewCards(st, data.missing);
      if (!st) {
        await clearSession('review');
        if (alive) setBoot({ status: 'empty' });
        return;
      }
      await saveSession(st);
      if (!alive) return;
      setState(st);
      setBoot({ status: 'ready', settings, data });
    })().catch((e) => {
      console.error('Oturum açılamadı', e);
      if (alive) setBoot({ status: 'error' });
    });
    return () => {
      alive = false;
    };
  }, []);

  const goHome = () => nav('/', { replace: true });

  const update = (next: ReviewState | null) => {
    if (!next) {
      void clearSession('review');
      goHome();
      return;
    }
    setState(next);
    saveSession(next).catch((e) => console.error('Oturum kaydedilemedi', e));
  };

  const close = async () => {
    if (!state || boot.status !== 'ready') return goHome();
    const ok = await confirm({ title: 'Oturumdan çık?', message: 'İlerlemen kaydedilir.', okText: 'Çık', cancelText: 'Devam et' });
    if (ok) goHome();
  };

  // Android geri tuşu: sessizce çıkmak yerine onay sor (kararlı geri çağırım; açık Sheet üstte kalır).
  const closeRef = useRef(close);
  closeRef.current = close;
  const onBack = useCallback(() => void closeRef.current(), []);
  useBackHandler(true, onBack);

  if (boot.status !== 'ready' || !state) {
    return (
      <SessionShell title="Tekrarlar" onClose={goHome} center>
        {boot.status === 'empty' && (
          <EmptyState icon="check" title="Bugün tekrar yok">
            <p className="muted">Vadesi gelen kart kalmadı. Yarın tekrar bak!</p>
            <Button onClick={goHome}>Bugün ekranına dön</Button>
          </EmptyState>
        )}
        {boot.status === 'error' && (
          <EmptyState icon="info" title="Oturum açılamadı">
            <Button onClick={goHome}>Bugün ekranına dön</Button>
          </EmptyState>
        )}
      </SessionShell>
    );
  }

  const { settings, data } = boot;
  const prog = reviewProgress(state);
  const n = state.cards.length;

  // ---------- Özet ----------
  if (state.phase === 'summary') {
    const boxes = finalReviewBoxes(state);
    const tally = reviewTally(state);
    const save = async () => {
      if (saving) return;
      setSaving(true);
      try {
        const res = await commitReviewSession(state, settings);
        toast(`Tekrar kaydedildi · ${res.correct} bildin, ${res.wrong} bilemedin`);
        goHome();
      } catch (e) {
        console.error(e);
        setSaving(false);
        toast('Kaydedilemedi, tekrar dene');
      }
    };
    // Yanlışlar önce
    const items = [...state.cards]
      .sort((a, b) => Number(state.first[a.cardId] === 'correct') - Number(state.first[b.cardId] === 'correct'))
      .map((ref) => ({ ref, result: state.first[ref.cardId], box: boxes[ref.cardId], fromBox: ref.fromBox }));
    return (
      <SessionShell
        title="Tekrar bitti"
        counter={`${n} kart`}
        done={1}
        total={1}
        onClose={close}
        footer={
          <Button block size="lg" icon="check" onClick={save} disabled={saving} data-testid="save-session">
            Kaydet
          </Button>
        }
      >
        <div className="sum-hero">
          <div className="sum-emoji">{tally.wrong === 0 ? '🏆' : '💪'}</div>
          <h2>{tally.wrong === 0 ? 'Hepsini bildin!' : 'Tekrar tamam!'}</h2>
          <p>Bildiğin kartlar bir üst kutuya çıkar, bilemediklerin 1 Gün kutusuna döner. Değiştirmek için kutuya dokun.</p>
        </div>
        <div className="sum-tiles">
          <div className="sum-tile ok">
            <b>{tally.correct}</b>
            <span>Bildim</span>
          </div>
          <div className="sum-tile bad">
            <b>{tally.wrong}</b>
            <span>Bilemedim</span>
          </div>
        </div>
        <BoxCounts counts={tally.byBox} />
        <SummaryList
          items={items}
          entries={data.entries}
          settings={settings}
          onTap={(it) => {
            const suggested = suggestedReviewBox(state, it.ref.cardId);
            const alt = state.first[it.ref.cardId] === 'correct' ? 'day' : promoteBox(it.fromBox ?? 'day');
            update(setReviewBox(state, it.ref.cardId, it.box === suggested ? alt : suggested));
          }}
          onPick={(id, b) => update(setReviewBox(state, id, b))}
        />
        <p className="sum-hint">Diğer kutular için kutuya basılı tut ya da ⋮ düğmesine dokun.</p>
      </SessionShell>
    );
  }

  const ref = currentReviewCard(state);
  const entry = ref ? data.entries.get(ref.entryId) : undefined;
  const showReaskIntro = state.phase === 'reask' && state.index === 0 && state.reaskDone.length === 0 && !reaskIntroSeen;

  let body;
  if (showReaskIntro) {
    body = (
      <RoundIntro
        icon="refresh"
        step="Yanlışları tekrar"
        title={`${state.reaskIds.length} kartı bilemedin`}
        onStart={() => setReaskIntroSeen(true)}
        onSkip={() => update(skipReask(state))}
        skipText="Atla ve özete geç"
      >
        <p>Bunları doğru bilene kadar bir kez daha soralım. Bu tur kutuları değiştirmez — kartlar yarın yine gelecek.</p>
      </RoundIntro>
    );
  } else if (ref && entry) {
    body = (
      <>
        <Question
          key={`${state.phase}-${state.index}-${ref.cardId}`}
          kind={questionKindFor(settings.answerMode, state.phase === 'reask' ? 'reask' : 'review')}
          entry={entry}
          dir={ref.dir}
          pool={data.poolFor(ref.deckId)}
          autoSpeak={settings.autoSpeak}
          speechRate={settings.speechRate}
          onAnswer={(r: ReviewResult) => update(answerReview(state, r))}
        />
        {state.phase === 'reask' && (
          <div className="session-skip">
            <Button variant="ghost" size="sm" onClick={() => update(skipReask(state))}>
              Tekrarı bitir
            </Button>
          </div>
        )}
      </>
    );
  } else {
    body = (
      <div className="center">
        <Button onClick={() => update(dropReviewCards(state, ref ? [ref.cardId] : []))}>Devam</Button>
      </div>
    );
  }

  return (
    <SessionShell title={prog.label} counter={showReaskIntro ? undefined : prog.counter} done={prog.done} total={prog.total} onClose={close} center={showReaskIntro}>
      {body}
    </SessionShell>
  );
}
