// "Yeni kartlar" günlük oturumu (/learn): Tanışma → Kontrol → Pekiştirme → Ezber turu → Kutulara ayır.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, EmptyState, useBackHandler } from '../../ui/components';
import { useUI } from '../../ui/toast';
import { getSettings } from '../../db/repo';
import type { ReviewResult, Settings } from '../../db/types';
import { today as todayOf } from '../../srs/day';
import { selectNewCards } from '../../srs/queue';
import { toCardRef } from '../../srs/sessionTypes';
import {
  answerLearn, createLearnSession, currentLearnCard, dropLearnCards, finalLearnBoxes, learnBoxCounts, learnProgress,
  learnStage, setLearnBox, skipMemorize, type LearnState,
} from '../../srs/learnSession';
import { commitLearnSession } from '../../srs/commit';
import { clearSession, loadSession, saveSession } from '../../srs/sessionStore';
import { questionKindFor } from '../../srs/answerMode';
import { Question } from '../../srs/ui';
import { SessionShell } from './SessionShell';
import { RoundIntro, RoundPlan } from './RoundIntro';
import { BoxCounts, SummaryList } from './SummaryList';
import { loadSessionData, type SessionData } from './sessionData';
import './today.css';

type Boot =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error' }
  | { status: 'ready'; settings: Settings; data: SessionData };

export default function LearnSessionScreen() {
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const [boot, setBoot] = useState<Boot>({ status: 'loading' });
  const [state, setState] = useState<LearnState | null>(null);
  /** Kapatılmış tur tanıtımının anahtarı */
  const [introSeen, setIntroSeen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const settings = await getSettings();
      const day = todayOf(settings);
      let st: LearnState | null = await loadSession('learn', day);
      if (!st) {
        const cards = await selectNewCards(settings, day);
        if (!cards.length) {
          if (alive) setBoot({ status: 'empty' });
          return;
        }
        st = createLearnSession(cards.map(toCardRef), { day, rounds: settings.learnRounds });
      }
      const data = await loadSessionData(st.cards);
      if (data.missing.length) st = dropLearnCards(st, data.missing);
      if (!st) {
        await clearSession('learn');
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

  const update = (next: LearnState | null) => {
    if (!next) {
      void clearSession('learn');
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
      <SessionShell title="Yeni kartlar" onClose={goHome} center>
        {boot.status === 'empty' && (
          <EmptyState icon="check" title="Bugün için yeni kart yok">
            <p className="muted">Günlük yeni kart hakkını kullandın ya da kalan kartların diğer yönü yarın gelecek.</p>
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
  const prog = learnProgress(state);
  const n = state.cards.length;

  // ---------- Özet: Kutulara ayır ----------
  if (state.phase === 'summary') {
    const boxes = finalLearnBoxes(state);
    const counts = learnBoxCounts(state);
    const save = async () => {
      if (saving) return;
      setSaving(true);
      try {
        const res = await commitLearnSession(state, settings);
        toast(res.saved ? `${res.saved} kart kutulara yerleşti` : 'Kaydedildi');
        goHome();
      } catch (e) {
        console.error(e);
        setSaving(false);
        toast('Kaydedilemedi, tekrar dene');
      }
    };
    return (
      <SessionShell
        title="Kutulara ayır"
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
          <div className="sum-emoji">🎉</div>
          <h2>Harika! {n} kartla tanıştın.</h2>
          <p>Kutular kontrol turundaki cevaplarına göre önerildi. Değiştirmek için kutuya dokun.</p>
        </div>
        <BoxCounts counts={counts} always={['day', 'week']} />
        <SummaryList
          items={state.cards.map((ref) => ({ ref, result: state.check[ref.cardId], box: boxes[ref.cardId] }))}
          entries={data.entries}
          settings={settings}
          onTap={(it) => update(setLearnBox(state, it.ref.cardId, it.box === 'week' ? 'day' : 'week'))}
          onPick={(id, b) => update(setLearnBox(state, id, b))}
        />
        <p className="sum-hint">1 Ay veya Öğrenildi için kutuya basılı tut ya da ⋮ düğmesine dokun.</p>
      </SessionShell>
    );
  }

  const ref = currentLearnCard(state);
  const entry = ref ? data.entries.get(ref.entryId) : undefined;
  const stage = learnStage(state);
  const introKey = `${state.phase}-${state.round}`;
  const atPassStart = state.index === 0 && (state.phase === 'round' || state.memorizeDone.length === 0);
  const showIntro = atPassStart && introSeen !== introKey;
  const dismiss = () => setIntroSeen(introKey);

  let body;
  if (showIntro && state.phase === 'memorize') {
    body = (
      <RoundIntro icon="refresh" step="Ezber turu" title={`${state.memorizeIds.length} kart kaldı`} onStart={dismiss} onSkip={() => update(skipMemorize(state))} skipText="Atla ve kutulara geç">
        <p>Son turda bilemediğin kartlar, her birini bir kez doğru bilene kadar tekrar gelecek. Bu tur kutuları değiştirmez.</p>
      </RoundIntro>
    );
  } else if (showIntro && stage === 'intro') {
    body = (
      <RoundIntro icon="learn" step={`${n} yeni kart · ${state.totalRounds} tur`} title="Yeni kartlarla tanış" onStart={dismiss}>
        <RoundPlan rounds={state.totalRounds} active={1} />
      </RoundIntro>
    );
  } else if (showIntro && stage === 'check') {
    body = (
      <RoundIntro icon="test" step={`Tur 2/${state.totalRounds}`} title="Kontrol turu" onStart={dismiss}>
        <p>Şimdi her kartı soracağım. Bu turdaki cevabın kartın kutusunu belirler: bilirsen <b>1 Hafta</b>, bilemezsen <b>1 Gün</b>.</p>
      </RoundIntro>
    );
  } else if (showIntro && stage === 'reinforce') {
    body = (
      <RoundIntro icon="refresh" step={`Tur ${state.round}/${state.totalRounds}`} title="Pekiştirme turu" onStart={dismiss}>
        <p>Tüm kartları bir kez daha soralım. Bu turdaki sonuçlar kutuları değiştirmez; son turda bilemediklerin ezber turuna kalır.</p>
      </RoundIntro>
    );
  } else if (ref && entry) {
    body = (
      <>
        <Question
          key={`${state.phase}-${state.round}-${state.index}-${ref.cardId}`}
          kind={questionKindFor(settings.answerMode, stage === 'summary' ? 'reinforce' : stage)}
          entry={entry}
          dir={ref.dir}
          pool={data.poolFor(ref.deckId)}
          autoSpeak={settings.autoSpeak}
          speechRate={settings.speechRate}
          onAnswer={(r: ReviewResult) => update(answerLearn(state, r))}
        />
        {state.phase === 'memorize' && (
          <div className="session-skip">
            <Button variant="ghost" size="sm" onClick={() => update(skipMemorize(state))}>
              Ezber turunu bitir
            </Button>
          </div>
        )}
      </>
    );
  } else {
    // Kaydı oturum sırasında silinmiş kart: atla.
    body = (
      <div className="center">
        <Button onClick={() => update(dropLearnCards(state, ref ? [ref.cardId] : []))}>Devam</Button>
      </div>
    );
  }

  return (
    <SessionShell title={prog.label} counter={showIntro ? undefined : prog.counter} done={prog.done} total={prog.total} onClose={close} center={showIntro}>
      {body}
    </SessionShell>
  );
}
