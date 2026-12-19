// Bugün paneli (/): seri, bugünkü tekrarlar ve yeni kartlar, kutu dağılımı; ilk açılışta karşılama.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Screen } from '../../ui/components';
import { Icon } from '../../ui/Icon';
import { useUI } from '../../ui/toast';
import { db } from '../../db/schema';
import { getSettings } from '../../db/repo';
import { useSettings } from '../../db/hooks';
import { BOX_LABELS, BOX_ORDER, type Box } from '../../db/types';
import { addSampleDeck } from '../../data/sample';
import { formatDayLong, greeting, relativeDayLabel, today as todayOf } from '../../srs/day';
import { getStreak, getTodayOverview, type TodayOverview } from '../../srs/stats';
import { clearSession, peekSession } from '../../srs/sessionStore';
import { learnProgress } from '../../srs/learnSession';
import { reviewProgress } from '../../srs/reviewSession';
import type { SessionProgress } from '../../srs/sessionTypes';
import { useCurrentDay } from '../../srs/ui';
import './today.css';

interface SavedInfo {
  count: number;
  progress: SessionProgress;
  atSummary: boolean;
}

interface TodayData {
  day: number;
  /** Yeni kart oturumunun tur sayısı */
  rounds: number;
  deckCount: number;
  overview?: TodayOverview;
  boxes?: Record<Box, number>;
  streak: number;
  learn: SavedInfo | null;
  review: SavedInfo | null;
}

async function loadToday(): Promise<TodayData> {
  const s = await getSettings();
  const day = todayOf(s);
  const deckCount = await db.decks.count();
  const streak = await getStreak(day);
  const ls = await peekSession('learn', day);
  const rs = await peekSession('review', day);
  const learn = ls ? { count: ls.cards.length, progress: learnProgress(ls), atSummary: ls.phase === 'summary' } : null;
  const review = rs ? { count: rs.cards.length, progress: reviewProgress(rs), atSummary: rs.phase === 'summary' } : null;
  const rounds = Math.max(2, Math.round(s.learnRounds));
  if (!deckCount) return { day, rounds, deckCount, streak, learn, review };
  const overview = await getTodayOverview(s, day);
  return { day, rounds, deckCount, overview, boxes: overview.boxCounts, streak, learn, review };
}

export default function TodayScreen() {
  const settings = useSettings();
  const tick = useCurrentDay(settings.dayStartHour);
  const data = useLiveQuery(loadToday, [tick]);

  return (
    <Screen
      title="Bugün"
      withNav
      actions={
        data && data.deckCount > 0 ? (
          <span className={`today-streak ${data.streak > 0 ? 'on' : ''}`} title="Günlük seri" data-testid="streak">
            <Icon name="flame" filled={data.streak > 0} />
            {data.streak}
          </span>
        ) : undefined
      }
    >
      {!data ? null : data.deckCount === 0 ? <Welcome /> : <TodayBody data={data} />}
    </Screen>
  );
}

function TodayBody({ data }: { data: TodayData }) {
  const nav = useNavigate();
  const { confirm } = useUI();
  const o = data.overview!;
  const reviewCount = data.review ? data.review.count : o.dueCount;
  const newCount = data.learn ? data.learn.count : o.newAvailable;
  const reviewsLeft = reviewCount > 0;
  const newLeft = newCount > 0;
  const total = reviewCount + newCount;

  const restart = async (kind: 'learn' | 'review') => {
    const ok = await confirm({
      title: 'Baştan başlansın mı?',
      message: 'Yarıda kalan oturumdaki cevapların silinir; kartlar yeniden seçilir.',
      okText: 'Baştan başla',
      danger: true,
    });
    if (!ok) return;
    await clearSession(kind);
    nav(kind === 'learn' ? '/learn' : '/review');
  };

  let sub: string;
  if (o.dailyCardCount === 0) sub = 'Günlük çalışmaya dahil kart yok.';
  else if (total > 0) sub = `Bugün ${total} kart seni bekliyor.`;
  else if (o.answersToday > 0) sub = `Bugün ${o.answersToday} kart çalıştın. Harika iş!`;
  else sub = 'Bugünlük yapılacak bir şey kalmadı.';

  return (
    <>
      <div className="today-hero">
        <div className="today-date">{formatDayLong(data.day)}</div>
        <div className="today-greet">{greeting()}!</div>
        <div className="today-sub">{sub}</div>
      </div>

      {o.dailyCardCount === 0 ? (
        <div className="done-card">
          <div className="done-emoji">📚</div>
          <h2>Günlük çalışma boş</h2>
          <p>Setlerin günlük çalışmaya dahil değil ya da henüz kart yok. Bir liste yapıştır veya set ayarlarından “Günlük çalışmaya dahil”i aç.</p>
          <div className="task-actions" style={{ marginTop: 14 }}>
            <Button variant="secondary" icon="decks" onClick={() => nav('/decks')}>Setler</Button>
            <Button icon="import" onClick={() => nav('/import')}>Liste yapıştır</Button>
          </div>
        </div>
      ) : !reviewsLeft && !newLeft ? (
        <DoneCard data={data} />
      ) : (
        <>
          {reviewsLeft ? (
            <div className="task task-review" data-testid="task-review">
              <div className="task-top">
                <div className="task-icon"><Icon name="refresh" /></div>
                <div className="grow">
                  <div className="task-title">Tekrarlar</div>
                  <div className="task-count">{reviewCount} kart</div>
                  <div className="task-meta">
                    {data.review ? (data.review.atSummary ? 'Kaydetmeyi bekliyor' : resumeMeta(data.review)) : reviewMeta(o)}
                  </div>
                </div>
                {newLeft && <span className="task-badge">Önce bunu</span>}
              </div>
              <div className="task-actions">
                <Button size="lg" icon="play" onClick={() => nav('/review')} data-testid="start-review">
                  {data.review ? 'Devam et' : 'Tekrara başla'}
                </Button>
                {data.review && (
                  <Button size="lg" variant="ghost" onClick={() => restart('review')}>Baştan</Button>
                )}
              </div>
            </div>
          ) : (
            <DoneRow text={o.reviewedToday > 0 ? 'Tekrarlar bugünlük bitti' : 'Bugün tekrar yok'} />
          )}

          {newLeft ? (
            <div className="task task-new" data-testid="task-new">
              <div className="task-top">
                <div className="task-icon"><Icon name="learn" /></div>
                <div className="grow">
                  <div className="task-title">Yeni kartlar</div>
                  <div className="task-count">{newCount} kart</div>
                  <div className="task-meta">
                    {data.learn
                      ? data.learn.atSummary
                        ? 'Kutulara ayırmayı bekliyor'
                        : resumeMeta(data.learn)
                      : `Bugün ${o.newDoneToday}/${o.newLimit} tanıştın · ${data.rounds} tur`}
                  </div>
                </div>
              </div>
              <div className="task-actions">
                <Button size="lg" variant={reviewsLeft ? 'secondary' : 'primary'} icon="play" onClick={() => nav('/learn')} data-testid="start-learn">
                  {data.learn ? 'Devam et' : 'Öğrenmeye başla'}
                </Button>
                {data.learn && (
                  <Button size="lg" variant="ghost" onClick={() => restart('learn')}>Baştan</Button>
                )}
              </div>
            </div>
          ) : (
            <DoneRow text={newDoneText(o)} />
          )}
        </>
      )}

      <div className="section-title">Kutular</div>
      <BoxDistribution boxes={data.boxes!} />
    </>
  );
}

function resumeMeta(s: SavedInfo): string {
  return `Kaldığın yer: ${s.progress.label} · ${s.progress.counter}`;
}

function reviewMeta(o: TodayOverview): string {
  const parts = ['En eski önce'];
  if (o.buriedCount > 0) parts.push(`${o.buriedCount} kardeş kart yarına`);
  if (o.cappedCount > 0) parts.push(`${o.cappedCount} kart sınır nedeniyle yarına`);
  return parts.join(' · ');
}

function newDoneText(o: TodayOverview): string {
  if (o.newRemainingTotal === 0) return 'Tüm yeni kartlarla tanıştın';
  if (o.newDoneToday >= o.newLimit) return `Bugünkü ${o.newLimit} yeni kart tamam`;
  return 'Kalan yeni kartlar yarın gelecek';
}

function DoneRow({ text }: { text: string }) {
  return (
    <div className="task is-done">
      <div className="task-icon"><Icon name="check" /></div>
      <div className="task-done-text">{text}</div>
    </div>
  );
}

function DoneCard({ data }: { data: TodayData }) {
  const nav = useNavigate();
  const o = data.overview!;
  const studied = o.answersToday > 0;
  let newLine: string | null = null;
  if (o.newRemainingTotal === 0) newLine = 'Tüm yeni kartlarla tanıştın. Yeni kelimeler eklemeye ne dersin?';
  else if (o.newDoneToday >= o.newLimit) newLine = `Yarın ${Math.min(o.newLimit, o.newRemainingTotal)} yeni kart daha seni bekliyor.`;
  else newLine = 'Kalan yeni kartlar yarın gelecek — bir kelimenin iki yönü aynı gün sorulmaz.';
  return (
    <div className="done-card" data-testid="done-card">
      <div className="done-emoji">{studied ? '🎉' : '☕'}</div>
      <h2>{studied ? 'Bugün tamamlandı!' : 'Bugün için kart yok'}</h2>
      <p>{newLine}</p>
      {o.nextDue && (
        <div className="done-next">
          <Icon name="calendar" />
          Sıradaki tekrar: {relativeDayLabel(o.nextDue.day, data.day)} · {o.nextDue.count} kart
        </div>
      )}
      {o.newRemainingTotal === 0 && (
        <Button block icon="import" onClick={() => nav('/import')}>Liste yapıştır</Button>
      )}
    </div>
  );
}

function BoxDistribution({ boxes }: { boxes: Record<Box, number> }) {
  const total = BOX_ORDER.reduce((n, b) => n + (boxes[b] ?? 0), 0);
  const max = Math.max(1, ...BOX_ORDER.map((b) => boxes[b] ?? 0));
  const learnedPct = total ? Math.round(((boxes.learned ?? 0) / total) * 100) : 0;
  return (
    <div className="card today-boxes" data-testid="box-distribution">
      {BOX_ORDER.map((b) => (
        <div className="tb-row" key={b}>
          <span className="tb-label">
            <span className={`box-dot box-${b}`} />
            {BOX_LABELS[b]}
          </span>
          <div className="tb-bar">
            <div className={`box-${b}`} style={{ width: `${((boxes[b] ?? 0) / max) * 100}%` }} />
          </div>
          <span className="tb-count">{boxes[b] ?? 0}</span>
        </div>
      ))}
      <div className="tb-total">
        <span>Toplam {total} kart</span>
        <span>%{learnedPct} öğrenildi</span>
      </div>
    </div>
  );
}

function Welcome() {
  const nav = useNavigate();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const addSample = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await addSampleDeck();
      toast('Örnek set eklendi · 20 kelime');
    } catch (e) {
      console.error(e);
      toast('Örnek set eklenemedi');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="welcome" data-testid="welcome">
      <div className="welcome-icon"><Icon name="box" /></div>
      <h2>Kelime Kutusu’na hoş geldin!</h2>
      <p>İngilizce kelime ve kalıp listeni yapıştır; İngilizce ve Türkçe tarafları uygulama kendisi ayırır. Her gün birkaç yeni kart öğren, kutu sistemiyle unutmadan tekrar et.</p>
      <div className="welcome-actions">
        <Button size="lg" block icon="import" onClick={() => nav('/import')}>Liste yapıştır</Button>
        <Button size="lg" block variant="secondary" icon="plus" onClick={addSample} disabled={busy}>Örnek set ekle</Button>
      </div>
      <div className="section-title">Nasıl çalışır?</div>
      <div className="card welcome-steps">
        <div className="welcome-step">
          <span className="welcome-step-num">1</span>
          <div><b>Her gün yeni kartlar</b><span>Varsayılan günde 20 kart: tanış, kontrol et, pekiştir.</span></div>
        </div>
        <div className="welcome-step">
          <span className="welcome-step-num">2</span>
          <div><b>Kutulara ayır</b><span>Bildiklerin 1 Hafta, bilemediklerin 1 Gün kutusuna.</span></div>
        </div>
        <div className="welcome-step">
          <span className="welcome-step-num">3</span>
          <div><b>Zamanı gelince tekrar</b><span>1 Gün → 1 Hafta → 1 Ay → Öğrenildi. Bilemezsen 1 Gün’e döner.</span></div>
        </div>
      </div>
    </div>
  );
}
